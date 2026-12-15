import { describe, expect, it } from "vitest"
import { dimensoesJpeg, infoJpeg } from "./export/jpg"
import { criarPdfDeJpegs, tamanhosDasPaginas } from "./export/pdf"
import { crc32, criarZip } from "./export/zip"

const encoder = new TextEncoder()
const decoder = new TextDecoder("latin1")

/** Builds a valid JPEG envelope with an optional APP0 segment before the SOF. */
function jpegFalso(width: number, height: number, componentes = 3, comApp = false): Uint8Array {
  const partes: number[] = [0xff, 0xd8]
  if (comApp) {
    partes.push(0xff, 0xe0, 0x00, 0x10)
    for (let i = 0; i < 14; i++) partes.push(0x41)
  }
  const sofLen = 8 + 3 * componentes
  partes.push(0xff, 0xc0, (sofLen >> 8) & 0xff, sofLen & 0xff, 0x08)
  partes.push((height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, componentes)
  for (let i = 0; i < 3 * componentes; i++) partes.push(i)
  partes.push(0xff, 0xd9)
  return new Uint8Array(partes)
}

function contem(haystack: Uint8Array, agulha: Uint8Array): boolean {
  if (agulha.length === 0) return true
  outer: for (let i = 0; i + agulha.length <= haystack.length; i++) {
    for (let j = 0; j < agulha.length; j++) if (haystack[i + j] !== agulha[j]) continue outer
    return true
  }
  return false
}

function texto(bytes: Uint8Array): string {
  return decoder.decode(bytes)
}

describe("infoJpeg", () => {
  it("lê dimensões, componentes e bits do SOF", () => {
    expect(infoJpeg(jpegFalso(1080, 1350))).toEqual({ width: 1080, height: 1350, componentes: 3, bits: 8 })
    expect(infoJpeg(jpegFalso(1920, 1080, 1, true))).toEqual({ width: 1920, height: 1080, componentes: 1, bits: 8 })
    expect(dimensoesJpeg(jpegFalso(1125, 600))).toEqual({ width: 1125, height: 600 })
  })

  it("rejeita bytes que não são JPEG ou estão truncados", () => {
    expect(infoJpeg(new Uint8Array([]))).toBeNull()
    expect(infoJpeg(encoder.encode("nao e jpeg"))).toBeNull()
    expect(infoJpeg(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull()
    expect(infoJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00]))).toBeNull()
    expect(infoJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull()
  })
})

describe("criarZip", () => {
  it("calcula o CRC-32 conhecido", () => {
    expect(crc32(encoder.encode("123456789"))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array([]))).toBe(0)
  })

  it("monta um ZIP store com cabeçalhos locais, diretório central e EOCD", () => {
    const a = encoder.encode("conteudo um")
    const b = new Uint8Array([1, 2, 3, 4, 5])
    const zip = criarZip([
      { nome: "slides/slide-1.txt", dados: a },
      { nome: "capa.jpg", dados: b },
    ])
    const txt = texto(zip)
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    expect(zip[2]).toBe(0x03)
    expect(zip[3]).toBe(0x04)
    expect(txt).toContain("slides/slide-1.txt")
    expect(txt).toContain("capa.jpg")
    expect(contem(zip, a)).toBe(true)
    expect(contem(zip, b)).toBe(true)

    // EOCD: 22 bytes no fim, duas entradas, diretório central íntegro.
    const fim = zip.length - 22
    expect(texto(zip.subarray(fim, fim + 4))).toBe("PK\u0005\u0006")
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    expect(view.getUint16(fim + 10, true)).toBe(2)
    const tamanhoCentral = view.getUint32(fim + 12, true)
    const inicioCentral = view.getUint32(fim + 16, true)
    expect(texto(zip.subarray(inicioCentral, inicioCentral + 4))).toBe("PK\u0001\u0002")
    expect(inicioCentral + tamanhoCentral).toBe(fim)
    // CRC e tamanho da primeira entrada no cabeçalho local.
    expect(view.getUint32(14, true)).toBe(crc32(a))
    expect(view.getUint32(18, true)).toBe(a.length)
    expect(view.getUint16(26, true)).toBe(encoder.encode("slides/slide-1.txt").length)
  })

  it("recusa nomes vazios, repetidos, absolutos ou com travessia", () => {
    const dados = new Uint8Array([1])
    expect(() => criarZip([])).toThrow()
    expect(() => criarZip([{ nome: "", dados }])).toThrow()
    expect(() => criarZip([{ nome: "/etc/x", dados }])).toThrow()
    expect(() => criarZip([{ nome: "../x", dados }])).toThrow()
    expect(() => criarZip([{ nome: "a\\b", dados }])).not.toThrow()
    expect(() => criarZip([{ nome: "a/b", dados }, { nome: "a/b", dados }])).toThrow()
  })
})

describe("criarPdfDeJpegs", () => {
  const j1 = jpegFalso(1080, 1350)
  const j2 = jpegFalso(1080, 1920)

  it("gera PDF 1.4 com uma página por slide e MediaBox em pontos", () => {
    const pdf = criarPdfDeJpegs([{ jpeg: j1 }, { jpeg: j2 }])
    const txt = texto(pdf)
    expect(txt.startsWith("%PDF-1.4\n")).toBe(true)
    expect(txt).toContain("/Type /Catalog /Pages 2 0 R")
    expect(txt).toContain("/Kids [3 0 R 6 0 R] /Count 2")
    expect(txt).toContain("/MediaBox [0 0 810 1012.5]")
    expect(txt).toContain("/MediaBox [0 0 810 1440]")
    expect(txt).toContain("/ColorSpace /DeviceRGB")
    expect(txt).toContain("/Filter /DCTDecode")
    expect(txt).toContain("/Width 1080 /Height 1350")
    expect(txt).toContain("/Width 1080 /Height 1920")
    expect(txt.endsWith("%%EOF\n")).toBe(true)
    expect(contem(pdf, j1)).toBe(true)
    expect(contem(pdf, j2)).toBe(true)
    expect(tamanhosDasPaginas([{ jpeg: j1 }])).toEqual([{ larguraPt: 810, alturaPt: 1012.5 }])
  })

  it("startxref aponta para a tabela xref com offsets corretos", () => {
    const pdf = criarPdfDeJpegs([{ jpeg: j1 }, { jpeg: j2 }])
    const txt = texto(pdf)
    const m = /startxref\n(\d+)\n%%EOF\n$/.exec(txt)
    expect(m).not.toBeNull()
    const inicio = Number(m![1])
    expect(txt.slice(inicio, inicio + 4)).toBe("xref")
    const linhas = txt.slice(inicio).split("\n")
    // xref / 0 9 / entrada livre / 8 entradas de objeto
    expect(linhas[1]).toBe("0 9")
    expect(linhas[2]).toBe("0000000000 65535 f ")
    for (let i = 1; i <= 8; i++) {
      const offset = Number(linhas[2 + i].slice(0, 10))
      expect(txt.slice(offset, offset + `${i} 0 obj`.length)).toBe(`${i} 0 obj`)
      expect(linhas[2 + i].endsWith("00000 n ")).toBe(true)
    }
    expect(txt).toContain("/Size 9 /Root 1 0 R")
  })

  it("aceita grayscale e respeita o dpi configurado", () => {
    const cinza = jpegFalso(600, 400, 1)
    const pdf = criarPdfDeJpegs([{ jpeg: cinza }], { dpi: 144 })
    const txt = texto(pdf)
    expect(txt).toContain("/ColorSpace /DeviceGray")
    expect(txt).toContain("/MediaBox [0 0 300 200]")
  })

  it("recusa PDF sem slides ou com JPEG inválido", () => {
    expect(() => criarPdfDeJpegs([])).toThrow()
    expect(() => criarPdfDeJpegs([{ jpeg: encoder.encode("nao") }])).toThrow()
  })
})
