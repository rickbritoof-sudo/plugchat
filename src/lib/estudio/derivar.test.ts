import { describe, expect, it } from "vitest"
import { CAMPOS_DERIVAVEIS, derivarMarca, fundirMarca } from "./derivar"

const BRIEF = `# Padaria do Bairro

Sobre
Pão de fermentação natural, assado de madrugada, todos os dias, num forno a lenha de 1962. A massa descansa 18 horas antes de virar pão.

Setor: padaria de bairro

Produtos
pão de fermentação natural, bolo de fubá, broa de milho, café coado

Público
Quem mora num raio de 1 km e passa a pé de manhã, entre 6h e 8h.

Dores
Não sabe se o pão já saiu do forno.

Diferenciais
Só assamos o que sai no dia; nada é congelado.

Tom de voz
Direta e calorosa, como o vizinho que conhece o bairro.

Palavras que usa
fresco, forno, madrugada, bairro

Palavras que evita
artesanal premium, gourmet

Endereço
Rua das Palmeiras, 245, Vila Mariana, São Paulo
Avenida Paulista, 1000, Bela Vista, São Paulo

Diretrizes de design
Nunca mostrar preço na arte
Logo só no canto inferior direito
`

const corpus = (texto: string, nome = "briefing.md") => [{ id: "ref-1", nome, texto }]

describe("derivarMarca", () => {
  const d = derivarMarca(corpus(BRIEF), { nome: "Padaria do Bairro" })

  it("lê as seções que o briefing nomeou", () => {
    expect(d.campos.description).toContain("fermentação natural")
    expect(d.campos.products).toContain("bolo de fubá")
    expect(d.campos.idealCustomer).toContain("raio de 1 km")
    expect(d.campos.painPoints).toContain("pão já saiu")
    expect(d.campos.uniqueValue).toContain("nada é congelado")
    expect(d.campos.tone).toContain("Direta e calorosa")
    expect(d.campos.wordsUse).toContain("fresco")
    expect(d.campos.wordsAvoid).toContain("gourmet")
  })

  it("reconhece o setor e deixa a paleta e o estilo do setor", () => {
    expect(d.campos.sector).toBe("padaria")
    expect(d.origem.colors?.fonte).toBe("setor")
    expect(d.campos.colors).toEqual({ primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" })
    expect(d.origem.visualStyle?.fonte).toBe("setor")
  })

  it("toda seção lida aponta para o arquivo de onde veio", () => {
    for (const campo of ["description", "products", "tone", "wordsUse"] as const) {
      expect(d.origem[campo]).toMatchObject({ fonte: "arquivo", ref: "ref-1", nota: "briefing.md" })
    }
  })

  it("junta as diretrizes uma por linha, até oito", () => {
    expect(d.campos.designDirectives).toBe("Nunca mostrar preço na arte\nLogo só no canto inferior direito")
  })

  it("reconhece endereço com logradouro e número", () => {
    const locais = d.campos.locations
    expect(Array.isArray(locais)).toBe(true)
    if (!Array.isArray(locais)) return
    expect(locais.map((l) => l.address).join(" ")).toContain("Rua das Palmeiras")
    expect(locais.map((l) => l.address).join(" ")).toContain("Avenida Paulista")
  })

  it("lê o nome da unidade quando o briefing o escreve ao lado", () => {
    const d = derivarMarca(corpus(
      "# Padaria do Bairro\n\n## Endereços\nMatriz — Rua das Palmeiras, 123 - Centro, São Paulo - SP\n" +
      "Quiosque do mercado | Avenida Paulista, 900 - Bela Vista, São Paulo - SP\n" +
      "Rua Solta, 77 - Vila Pão, São Paulo - SP\n",
    ), { nome: "Padaria do Bairro" })
    const locais = d.campos.locations
    if (!Array.isArray(locais)) throw new Error("sem endereços")
    expect(locais[0].label).toBe("Matriz")
    expect(locais[1].label).toBe("Quiosque do mercado")
    // Blank, not invented: the brief never named this one and "Unidade 3" would be a guess.
    expect(locais[2].label).toBe("")
  })

  it("o logo vence o setor na paleta", () => {
    const comLogo = derivarMarca(corpus(BRIEF), {
      nome: "Padaria do Bairro",
      coresDoLogo: { primary: "#111111", secondary: "#222222", accent: "#333333" },
    })
    expect(comLogo.campos.colors).toEqual({ primary: "#111111", secondary: "#222222", accent: "#333333" })
    expect(comLogo.origem.colors?.fonte).toBe("logo")
  })

  it("não inventa campo que o texto não sustenta", () => {
    const magro = derivarMarca(corpus("Somos uma empresa que faz coisas para outras empresas."), { nome: "ACME" })
    expect(magro.campos.objections).toBeUndefined()
    expect(magro.campos.painPoints).toBeUndefined()
    expect(Object.keys(magro.campos).every((k) => CAMPOS_DERIVAVEIS.includes(k as never))).toBe(true)
  })

  it("sem arquivo, sem palpite", () => {
    const vazio = derivarMarca([], { nome: "Padaria do Bairro" })
    expect(vazio.campos).toEqual({})
    expect(vazio.leitura.arquivos).toBe(0)
  })

  it("conta o que leu", () => {
    expect(d.leitura.arquivos).toBe(1)
    expect(d.leitura.caracteres).toBeGreaterThan(300)
    expect(d.leitura.trechos).toBeGreaterThan(4)
  })

  it("oferece o título do documento como nome quando o dono ainda não digitou", () => {
    const semNome = derivarMarca(corpus(BRIEF), { nome: "" })
    expect(semNome.nomeSugerido).toBe("Padaria do Bairro")
    expect(d.nomeSugerido).toBeNull()
  })

  it("não confunde 'Briefing' com o nome da marca", () => {
    const generico = derivarMarca(corpus("# Briefing\n\nSobre\nUma marca de teste."), { nome: "" })
    expect(generico.nomeSugerido).toBeNull()
  })
})

describe("formalidade e tom", () => {
  it("texto cheio de 'você' e exclamação soa informal", () => {
    const texto = "Oi! Você vai amar! Aqui a gente faz tudo pra você! Bora? " .repeat(8)
    const d = derivarMarca(corpus(texto), { nome: "Loja" })
    expect(d.campos.formality as number).toBeLessThanOrEqual(2)
    expect(String(d.campos.tone)).toMatch(/calorosa|descontraída|próxima/)
  })

  it("texto de escritório soa formal", () => {
    const texto = ("Prezado cliente, informamos que solicitamos a documentação ao contratante. "
      + "Atenciosamente, o escritório responsável pelo atendimento jurídico. ").repeat(6)
    const d = derivarMarca(corpus(texto), { nome: "Silva e Souza" })
    expect(d.campos.formality as number).toBeGreaterThanOrEqual(4)
    expect(String(d.campos.tone)).toMatch(/sóbria|profissional/)
  })
})

describe("fundirMarca", () => {
  const d = derivarMarca(corpus(BRIEF), { nome: "Padaria do Bairro" })

  it("preenche o vazio e preserva o que o dono escreveu", () => {
    const r = fundirMarca({ description: "Texto meu.", sector: null, tone: "" }, d, ["description"])
    expect(r.campos.description).toBeUndefined()
    expect(r.origem.description).toEqual({ fonte: "manual" })
    expect(r.campos.tone).toContain("Direta")
    expect(r.preenchidos).toContain("tone")
    expect(r.preenchidos).not.toContain("description")
  })

  it("não sobrescreve valor já existente, mesmo sem marcar como manual", () => {
    const r = fundirMarca({ products: "só pão" }, d)
    expect(r.campos.products).toBe("só pão")
    expect(r.preenchidos).not.toContain("products")
  })

  it("lista vazia conta como vazio", () => {
    const r = fundirMarca({ locations: [] }, d)
    expect(r.preenchidos).toContain("locations")
  })
})
