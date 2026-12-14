import { deflateSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { extrairTexto, formatoDe, hashSha256, normalizar } from "./ingestao"

const utf8 = (s: string) => new Uint8Array(Buffer.from(s, "utf8"))

/** A PDF whose content stream is real: one Flate stream, two text operators. */
function pdfExemplo(): Uint8Array {
  const conteudo =
    "BT /F1 12 Tf 72 720 Td (Padaria do Bairro) Tj 0 -16 Td (Pao de fermentacao natural, feito de madrugada) Tj ET"
  const fluxo = deflateSync(Buffer.from(conteudo, "latin1"))
  const cabecalho = Buffer.from(
    "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n" +
      "2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\n",
    "latin1",
  )
  const objeto = Buffer.concat([
    Buffer.from(`3 0 obj << /Length ${fluxo.length} /Filter /FlateDecode >>\nstream\n`, "latin1"),
    fluxo,
    Buffer.from("\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF", "latin1"),
  ])
  return new Uint8Array(Buffer.concat([cabecalho, objeto]))
}

/** A minimal .docx: two stored entries, the central directory, the end record. */
function docxExemplo(xml: string): Uint8Array {
  const arquivos: { nome: string; dados: Buffer }[] = [
    { nome: "[Content_Types].xml", dados: Buffer.from("<Types/>", "utf8") },
    {
      nome: "word/document.xml",
      dados: Buffer.from(
        `<w:document><w:body><w:p><w:r><w:t>${xml}</w:t></w:r></w:p></w:body></w:document>`,
        "utf8",
      ),
    },
  ]
  const locais: Buffer[] = []
  const centrais: Buffer[] = []
  let offset = 0
  for (const a of arquivos) {
    const nome = Buffer.from(a.nome, "utf8")
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt32LE(0, 14)
    local.writeUInt32LE(a.dados.length, 18)
    local.writeUInt32LE(a.dados.length, 22)
    local.writeUInt16LE(nome.length, 26)
    locais.push(local, nome, a.dados)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10) // stored
    central.writeUInt32LE(a.dados.length, 20)
    central.writeUInt32LE(a.dados.length, 24)
    central.writeUInt16LE(nome.length, 28)
    central.writeUInt32LE(offset, 42)
    centrais.push(central, nome)

    offset += 30 + nome.length + a.dados.length
  }
  const cd = Buffer.concat(centrais)
  const fim = Buffer.alloc(22)
  fim.writeUInt32LE(0x06054b50, 0)
  fim.writeUInt16LE(arquivos.length, 8)
  fim.writeUInt16LE(arquivos.length, 10)
  fim.writeUInt32LE(cd.length, 12)
  fim.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...locais, cd, fim]))
}

describe("formatoDe", () => {
  it("a extensão vence o palpite do navegador", () => {
    expect(formatoDe("briefing.md", "application/octet-stream")).toBe("md")
    expect(formatoDe("Plano.PDF", null)).toBe("pdf")
    expect(formatoDe("contrato.docx", "text/plain")).toBe("docx")
  })

  it("cai no mime quando não há extensão conhecida", () => {
    expect(formatoDe("arquivo", "application/pdf")).toBe("pdf")
    expect(formatoDe("arquivo", "text/markdown; charset=utf-8")).toBe("md")
    expect(formatoDe("planilha.xlsx", "application/vnd.ms-excel")).toBeNull()
  })
})

describe("texto simples", () => {
  it("lê markdown e mantém a estrutura", () => {
    const r = extrairTexto("briefing.md", null, utf8("# Padaria do Bairro\n\n- pao de fermentacao\n- bolo de fuba\n"))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.formato).toBe("md")
    expect(r.texto).toContain("# Padaria")
    expect(r.texto).toContain("- bolo")
  })

  it("respeita o BOM e o UTF-16LE do Word", () => {
    const comBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("Pão quente saindo do forno às seis da manhã")])
    const semBom = extrairTexto("a.txt", null, comBom)
    expect(semBom.ok && semBom.texto.startsWith("Pão")).toBe(true)

    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Padaria do Bairro, pao quente de verdade.", "utf16le")])
    const r = extrairTexto("b.txt", null, new Uint8Array(utf16))
    expect(r.ok && r.texto.includes("Padaria do Bairro")).toBe(true)
  })

  it("recusa arquivo vazio e formato sem leitor", () => {
    expect(extrairTexto("a.txt", null, new Uint8Array())).toEqual({ ok: false, motivo: "vazio" })
    expect(extrairTexto("a.xlsx", null, utf8("x"))).toMatchObject({ ok: false, motivo: "unsupported" })
  })

  it("um texto curto demais não vira corpus", () => {
    expect(extrairTexto("a.txt", null, utf8("página 1"))).toMatchObject({ ok: false, motivo: "vazio" })
  })
})

describe("html", () => {
  it("tira marcação, resolve entidade e quebra bloco", () => {
    const html = "<style>p{color:red}</style><h1>Padaria do Bairro</h1><p>P&atilde;o &amp; caf&eacute; da madrugada</p><ul><li>bolo de fub&aacute;</li><li>broa</li></ul>"
    const r = extrairTexto("site.html", null, utf8(html))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.texto).not.toContain("<h1>")
    expect(r.texto).not.toContain("color:red")
    expect(r.texto).toContain("Pão & café")
    expect(r.texto).toContain("- bolo de fubá")
  })
})

describe("pdf", () => {
  it("infla o stream e lê Tj com deslocamento de linha", () => {
    const r = extrairTexto("briefing.pdf", "application/pdf", pdfExemplo())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.formato).toBe("pdf")
    expect(r.texto).toContain("Padaria do Bairro")
    expect(r.texto).toContain("Pao de fermentacao natural")
    // O Td virou quebra de linha: as duas frases não grudam.
    expect(r.texto.split("\n").filter(Boolean).length).toBeGreaterThanOrEqual(2)
  })

  it("um PDF sem texto (digitalizado) falha em vez de mentir", () => {
    const r = extrairTexto("scan.pdf", "application/pdf", new Uint8Array(Buffer.from("%PDF-1.4\n%%EOF")))
    expect(r).toMatchObject({ ok: false, motivo: "ilegivel" })
  })
})

describe("docx", () => {
  it("lê word/document.xml e transforma parágrafo em linha", () => {
    const r = extrairTexto("briefing.docx", null, docxExemplo("Padaria do Bairro vende pão de fermentação natural."))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.formato).toBe("docx")
    expect(r.texto).toContain("Padaria do Bairro vende pão")
  })

  it("docx sem document.xml falha", () => {
    const r = extrairTexto("vazio.docx", null, new Uint8Array(Buffer.from("PK\u0003\u0004nada")))
    expect(r).toMatchObject({ ok: false, motivo: "ilegivel" })
  })
})

describe("rtf", () => {
  it("descarta grupo de controle e decodifica acento", () => {
    const rtf = "{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\f0 Padaria do Bairro\\par P\\'e3o quente de verdade.}"
    const r = extrairTexto("briefing.rtf", null, utf8(rtf))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.texto).toContain("Padaria do Bairro")
    expect(r.texto).toContain("Pão quente")
  })
})

describe("normalizar", () => {
  it("mata controle, apara linha e limita linha em branco", () => {
    expect(normalizar("a\u0000b\r\n\n\n\nc  d   \n")).toBe("a b\n\nc d")
  })

  it("o hash é o mesmo para os mesmos bytes", () => {
    expect(hashSha256(utf8("marca"))).toBe(hashSha256(utf8("marca")))
    expect(hashSha256(utf8("marca"))).toHaveLength(64)
  })
})
