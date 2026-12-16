import { describe, expect, it } from "vitest"
import {
  CAMPANHA, CAMPANHA_PECAS, FIO_MAX, FORMATOS, SLIDE_DIRECTION_MAX, SLIDE_IMAGE_MAX, aceitaVariosSlides, componivel, contratoMarca, formatoPorId, geraImagem, lerCopy, lerFio, marcaView, pedidoArte,
  pedidoCena, pedidoCopy, pedidoFio, publicavel, umaPeca, zonaDa,
  type BrandKitRow, type Marca,
} from "./brand-contract"

const linha: BrandKitRow = {
  id: "00000000-0000-0000-0000-000000000001",
  name: "Padaria do Bairro",
  description: "pão de fermentação natural, feito de madrugada",
  website: "https://padaria.exemplo.br",
  instagram_handle: "padariadobairro",
  language: "pt",
  objective: "engage",
  unique_value: "só assamos o que sai no dia",
  products: "pão, bolo de fubá, café",
  ideal_customer: "quem mora num raio de 1 km e passa a pé de manhã",
  pain_points: "não sabe se o pão já saiu",
  desires: "pão quente sem esperar",
  objections: "acha longe",
  personality: "vizinho que conhece o bairro",
  tone: "direta e calorosa",
  formality: 2,
  words_use: "fresco, hoje, forno, bairro",
  words_avoid: "artesanal premium, gourmet",
  colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
  visual_style: "fotografia editorial",
  visual_description: "luz lateral de janela, vapor visível, farinha no mármore",
  reference_images: [],
  safe_zones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
  design_directives: ["nunca mostrar preço na arte", "logo só no canto inferior direito"],
  sector: "padaria",
  logo_id: null,
  locations: [{ label: "Matriz", address: "Rua das Palmeiras, 245, Vila Mariana" }],
}

const marca = (extra: Partial<BrandKitRow> = {}): Marca => marcaView({ ...linha, ...extra })
const f = FORMATOS["feed-4x5"]

describe("marcaView", () => {
  it("aplica os padrões quando a coluna vem vazia ou inválida", () => {
    const m = marca({ colors: "{}", design_directives: null, formality: 99, objective: "outra coisa" })
    expect(m.colors).toEqual({ primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" })
    expect(m.design_directives).toEqual([])
    expect(m.formality).toBe(5)
    expect(m.objective).toBe("engage")
  })

  it("lê o jsonb tanto como objeto quanto como texto", () => {
    const objeto = marca()
    const texto = marca({
      colors: '{"primary":"#111111","secondary":"#222222","accent":"#333333"}',
      safe_zones: '{"feed":{"top":10,"bottom":20,"left":5,"right":5}}',
    })
    expect(objeto.colors.primary).toBe("#2B1B12")
    expect(texto.colors).toEqual({ primary: "#111111", secondary: "#222222", accent: "#333333" })
    expect(texto.safe_zones.feed).toEqual({ top: 10, bottom: 20, left: 5, right: 5 })
  })

  it("recusa cor que não é hex e diretriz que não é texto", () => {
    const m = marca({ colors: { primary: "url(javascript:1)", secondary: "#FFF", accent: null } })
    expect(m.colors.primary).toBe("#0B1020")
    expect(m.colors.secondary).toBe("#3D5BF5")
    expect(m.design_directives.length).toBe(2)
  })

  it("não deixa a marca carregar mais de oito diretrizes", () => {
    const m = marca({ design_directives: Array.from({ length: 20 }, (_, i) => `regra ${i}`) })
    expect(m.design_directives).toHaveLength(8)
  })
})

describe("formatos", () => {
  // The same comparison the upload guard makes (`post-upload-inspect.ts`). A feed format
  // that fails it would be refused by our own panel before reaching Meta. Print pieces skip
  // the guard, so they must be marked `impresso` instead of slipping through it.
  it("todo formato de feed cabe na proporção que o publicador aceita", () => {
    for (const formato of Object.values(FORMATOS)) {
      // Stories are drawn at 9:16 and never reach the feed publisher; print has its own sheet.
      if (formato.destino === "impresso" || formato.destino === "story") continue
      const ratio = formato.width / formato.height
      expect(ratio < 0.8 || ratio > 1.91, `${formato.id} fora da faixa: ${ratio}`).toBe(false)
    }
  })

  it("stories são 9:16 e ficam fora do publicador de feed", () => {
    for (const id of ["stories-unico", "stories-carrossel"]) {
      const f = FORMATOS[id]
      expect(f.width).toBe(1080)
      expect(f.height).toBe(1920)
      expect(f.ratio).toBe("9:16")
      expect(f.zone).toBe("story")
      expect(f.destino).toBe("story")
      expect(publicavel(f)).toBe(false)
      expect(componivel(f)).toBe(false)
    }
    expect(zonaDa(marca({ safe_zones: {} }), FORMATOS["stories-unico"])).toEqual({ top: 14, bottom: 20, left: 6, right: 6 })
  })

  it("landscape e banner WhatsApp são peças largas de um slide", () => {
    expect(FORMATOS["post-landscape"]).toMatchObject({ width: 1200, height: 675, ratio: "16:9", destino: "feed" })
    expect(FORMATOS["whatsapp-banner"]).toMatchObject({ width: 1125, height: 600, ratio: "1.91:1", destino: "feed" })
    expect(umaPeca(FORMATOS["post-landscape"])).toBe(true)
    expect(umaPeca(FORMATOS["whatsapp-banner"])).toBe(true)
    expect(umaPeca(FORMATOS["feed-4x5"])).toBe(false)
    expect(umaPeca(FORMATOS["stories-unico"])).toBe(true)
    expect(umaPeca(FORMATOS["stories-carrossel"])).toBe(false)
    expect(aceitaVariosSlides(FORMATOS["stories-carrossel"])).toBe(true)
    expect(aceitaVariosSlides(FORMATOS["text-fio"])).toBe(true)
    expect(aceitaVariosSlides(FORMATOS["foto-4x5"])).toBe(false)
  })

  it("impresso é maior que qualquer feed e nunca publica", () => {
    const impressos = Object.values(FORMATOS).filter((f) => f.destino === "impresso")
    expect(impressos.map((f) => f.id).sort()).toEqual(["print-a3", "print-a4p", "print-a5"])
    for (const f of impressos) {
      expect(publicavel(f)).toBe(false)
      expect(Math.max(f.width, f.height)).toBeGreaterThan(1350)
      // 300 dpi: the short side of each sheet in millimetres.
      expect(Math.round((Math.min(f.width, f.height) / 300) * 25.4)).toBeGreaterThan(100)
    }
    // 3 feed shapes + landscape + WhatsApp banner; stories have their own destination.
    expect(Object.values(FORMATOS).filter(publicavel)).toHaveLength(5)
  })

  it("o 4:5 encosta no limite de baixo sem cair fora", () => {
    const r = FORMATOS["feed-4x5"].width / FORMATOS["feed-4x5"].height
    expect(r).toBe(0.8)
    expect(r < 0.8).toBe(false)
  })

  it("não aceita formato inventado", () => {
    expect(formatoPorId("feed-4x5")).toBe(FORMATOS["feed-4x5"])
    expect(formatoPorId("stories-unico")).toBe(FORMATOS["stories-unico"])
    expect(formatoPorId("story-9x16")).toBeNull()
    expect(formatoPorId("toString")).toBeNull()
  })
})

describe("zonaDa", () => {
  it("usa a zona da marca quando existe", () => {
    expect(zonaDa(marca(), f)).toEqual({ top: 8, bottom: 26, left: 6, right: 6 })
  })

  it("cai no padrão do formato quando a marca não definiu", () => {
    expect(zonaDa(marca({ safe_zones: {} }), f)).toEqual({ top: 6, bottom: 12, left: 6, right: 6 })
  })

  it("não deixa a zona comer a peça inteira", () => {
    const z = zonaDa(marca({ safe_zones: { feed: { top: 90, bottom: -4, left: 1.6, right: 33 } } }), f)
    expect(z).toEqual({ top: 35, bottom: 0, left: 2, right: 33 })
  })
})

describe("contratoMarca", () => {
  it("é estável: a mesma marca gera o mesmo texto", () => {
    expect(contratoMarca(marca(), f)).toBe(contratoMarca(marca(), f))
  })

  it("carrega o que muda o resultado e omite o que está vazio", () => {
    const texto = contratoMarca(marca(), f)
    expect(texto).toContain("Marca: Padaria do Bairro")
    expect(texto).toContain("Voz: direta e calorosa, formalidade 2 de 5")
    expect(texto).toContain("Formato: 1080×1350 (4:5)")
    expect(texto).toContain("Idioma da peça: pt")
    expect(texto).toContain("Zona segura: topo 8% · base 26% · laterais 6%")
    expect(texto).not.toContain("undefined")
    expect(texto).not.toContain("null")

    const vazia = contratoMarca(marca({ sector: null, unique_value: null, pain_points: null, objections: null }), f)
    expect(vazia).not.toContain("Setor:")
    expect(vazia).not.toContain("Diferencial:")
  })

  it("numera o slide quando a peça é carrossel", () => {
    expect(contratoMarca(marca(), f, { slide: 2, total: 3 })).toContain("Slide 2 de 3")
    expect(contratoMarca(marca(), f)).not.toContain("Slide ")
  })

  it("manda o modelo não desenhar texto", () => {
    expect(contratoMarca(marca(), f)).toContain("Sem texto renderizado na imagem")
    expect(pedidoArte(marca(), f, "pão sobre mármore", 1, 1)).toContain("sem letras")
  })
})

describe("pedidos", () => {
  it("o de copy pede JSON estrito e respeita os limites do publicador", () => {
    const p = pedidoCopy(marca(), f, "sexta, pão quente às 6h", 1)
    expect(p).toContain("JSON estrito")
    expect(p).toContain("legenda com no máximo 2000")
    expect(p).toContain("no máximo 8 hashtags")
    expect(p).toContain("Pauta: sexta, pão quente às 6h")
  })

  it("o de copy pede imagem e direção por slide com os tetos do contrato", () => {
    const p = pedidoCopy(marca(), f, "sexta, pão quente às 6h", 3)
    expect(p).toContain('"image":"o que a foto deste slide mostra"')
    expect(p).toContain('"direction":"enquadramento, luz e ângulo da foto"')
    expect(p).toContain(`image com no máximo ${SLIDE_IMAGE_MAX} caracteres`)
    expect(p).toContain(`direction com no máximo ${SLIDE_DIRECTION_MAX}`)
    expect(p).toContain("sem logotipo")
  })
})

describe("lerCopy", () => {
  const json = {
    headline: "Sexta começa com pão quente",
    slides: [{ headline: "Do forno às 6h", body: "Fermentação natural.", cta: "Passe por aqui" }],
    caption: "Nesta sexta o pão sai às 6h.",
    hashtags: ["#PadariaDoBairro", "PaoQuente", "#pao quente", "#a"],
  }

  it("lê o JSON mesmo dentro de cerca e de conversa", () => {
    const texto = `Claro! Aqui está:\n\`\`\`json\n${JSON.stringify(json)}\n\`\`\`\nBom post!`
    const c = lerCopy(texto, 1)
    expect(c?.headline).toBe("Sexta começa com pão quente")
    expect(c?.slides[0].cta).toBe("Passe por aqui")
  })

  it("conserta hashtag sem cerquilha e descarta o que não é hashtag", () => {
    const c = lerCopy(JSON.stringify(json), 1)
    // "#pao quente" has a space: Instagram would split it into two words, so it is dropped
    // rather than published as a broken tag. "#a" is under the two-character floor.
    expect(c?.hashtags).toEqual(["#PadariaDoBairro", "#PaoQuente"])
  })

  it("devolve null, não exceção, quando a resposta não serve", () => {
    expect(lerCopy("desculpe, não posso ajudar", 1)).toBeNull()
    expect(lerCopy("{ quebrado", 1)).toBeNull()
    expect(lerCopy(JSON.stringify({ headline: "", slides: [], caption: "", hashtags: [] }), 1)).toBeNull()
    expect(lerCopy(JSON.stringify({ headline: "x", slides: [], caption: "y" }), 1)).toBeNull()
  })

  it("corta o excesso de slides e de caracteres", () => {
    const muitos = {
      headline: "a".repeat(200),
      slides: Array.from({ length: 12 }, (_, i) => ({ headline: `slide ${i}`, body: "b".repeat(900) })),
      caption: "c".repeat(4000),
      hashtags: Array.from({ length: 20 }, (_, i) => `#tag${i}`),
    }
    const c = lerCopy(JSON.stringify(muitos), 3)
    expect(c?.headline).toHaveLength(80)
    expect(c?.caption).toHaveLength(2200)
    expect(c?.slides).toHaveLength(3)
    expect(c?.slides[0].body).toHaveLength(300)
    expect(c?.hashtags).toHaveLength(8)
  })

  it("lê a imagem e a direção de cada slide", () => {
    const comBrief = {
      ...json,
      slides: [
        { ...json.slides[0], image: "pão de fermentação natural sobre a mesa", direction: "luz lateral de janela, close de 45°" },
        { headline: "Café coado", body: "Do lado do forno." },
      ],
    }
    const c = lerCopy(JSON.stringify(comBrief), 2)
    expect(c?.slides[0].image).toBe("pão de fermentação natural sobre a mesa")
    expect(c?.slides[0].direction).toBe("luz lateral de janela, close de 45°")
    // A slide that did not bring the brief keeps the field absent, never an empty string.
    expect(c?.slides[1]).not.toHaveProperty("image")
    expect(c?.slides[1]).not.toHaveProperty("direction")
  })

  it("corta a imagem e a direção no teto e descarta o que não é texto", () => {
    const exagerado = {
      ...json,
      slides: [{
        ...json.slides[0],
        image: "i".repeat(SLIDE_IMAGE_MAX + 200),
        direction: "d".repeat(SLIDE_DIRECTION_MAX + 200),
      }],
    }
    const c = lerCopy(JSON.stringify(exagerado), 1)
    expect(c?.slides[0].image).toHaveLength(SLIDE_IMAGE_MAX)
    expect(c?.slides[0].direction).toHaveLength(SLIDE_DIRECTION_MAX)

    const lixo = {
      ...json,
      slides: [{ ...json.slides[0], image: { url: "x" }, direction: 42 }],
    }
    const d = lerCopy(JSON.stringify(lixo), 1)
    expect(d?.slides[0]).not.toHaveProperty("image")
    expect(d?.slides[0]).not.toHaveProperty("direction")
  })
})

describe("fio", () => {
  it("não é imagem: o compositor nunca é chamado", () => {
    expect(geraImagem(FORMATOS["text-fio"])).toBe(false)
    expect(publicavel(FORMATOS["text-fio"])).toBe(false)
  })

  it("o pedido de fio traz a marca, a pauta e o teto de 280", () => {
    const p = pedidoFio(marca(), "5 erros do café amargo", 5)
    expect(p).toContain("Marca: Padaria do Bairro")
    expect(p).toContain("Pauta: 5 erros do café amargo")
    expect(p).toContain("Partes: 5.")
    expect(p).toContain("280 caracteres")
    expect(p).toContain('{"partes"')
    // A thread has no canvas, so the prompt must not talk about safe zone or format.
    expect(p).not.toContain("Zona segura")
    expect(p).not.toContain("Formato:")
  })

  it("lê as partes do JSON, mesmo dentro de cerca", () => {
    const texto = "```json\n" + JSON.stringify({ partes: ["gancho", "resposta"] }) + "\n```"
    const c = lerFio(texto, 5)
    expect(c?.slides.map((s) => s.headline)).toEqual(["gancho", "resposta"])
    expect(c?.caption).toBe("")
  })

  it("aceita a chave slides, que um modelo reutiliza", () => {
    const c = lerFio(JSON.stringify({ slides: [{ headline: "um" }, { texto: "dois" }] }), 5)
    expect(c?.slides.map((s) => s.headline)).toEqual(["um", "dois"])
  })

  it("corta o que passa de 280 na última palavra inteira", () => {
    const longa = Array.from({ length: 80 }, (_, i) => `palavra${i}`).join(" ")
    const c = lerFio(JSON.stringify({ partes: [longa] }), 3)
    const parte = c!.slides[0].headline
    expect(parte.length).toBeLessThanOrEqual(FIO_MAX)
    expect(parte.endsWith("…")).toBe(true)
    expect(parte).toContain(" ")
  })

  it("não inventa partes além do pedido e devolve null quando não há texto", () => {
    const c = lerFio(JSON.stringify({ partes: ["a", "b", "c", "d", "e"] }), 2)
    expect(c?.slides).toHaveLength(2)
    expect(lerFio("desculpe, não posso ajudar", 3)).toBeNull()
    expect(lerFio(JSON.stringify({ partes: [] }), 3)).toBeNull()
    expect(lerFio(JSON.stringify({ partes: ["", "  "] }), 3)).toBeNull()
  })
})

describe("fotos", () => {
  it("não é peça: não publica e não compõe", () => {
    const f = FORMATOS["foto-4x5"]
    expect(f.destino).toBe("foto")
    expect(publicavel(f)).toBe(false)
    expect(componivel(f)).toBe(false)
    // It does ask the image door — the photo is the whole product.
    expect(geraImagem(f)).toBe(true)
  })

  it("o pedido de cena reconstrói o assunto antes de descrever o lugar", () => {
    const p = pedidoCena(marca(), "turquoise octopus teapot, glossy glaze", "mesa de madeira", 0)
    expect(p).toContain("Marca: Padaria do Bairro")
    expect(p).toContain("Assunto: exatamente este produto — turquoise octopus teapot, glossy glaze")
    expect(p).toContain("Cena: mesa de madeira")
    expect(p).toContain("Sem texto")
    // The subject must come before the scene, or the model invents a new object.
    expect(p.indexOf("Assunto:")).toBeLessThan(p.indexOf("Cena:"))
    // A photo has no headline, so no safe zone and no format.
    expect(p).not.toContain("Zona segura")
    expect(p).not.toContain("Formato:")
  })

  it("o pedido de arte leva a direção do slide quando existe", () => {
    const sem = pedidoArte(marca(), f, "pão quente", 1, 3)
    expect(sem).toContain("Cena: pão quente")
    expect(sem).not.toContain("Direção da foto:")

    const com = pedidoArte(marca(), f, "pão quente", 2, 3, "luz lateral de janela, close de 45°")
    expect(com).toContain("Cena: pão quente")
    expect(com).toContain("Direção da foto: luz lateral de janela, close de 45°")
    // A blank direction is the same as none: no empty label in the prompt.
    expect(pedidoArte(marca(), f, "pão quente", 2, 3, "   ")).not.toContain("Direção da foto:")
  })

  it("cada variação pede um enquadramento diferente", () => {
    const a = pedidoCena(marca(), "xícara branca", "jardim", 0)
    const b = pedidoCena(marca(), "xícara branca", "jardim", 1)
    const c = pedidoCena(marca(), "xícara branca", "jardim", 2)
    expect(new Set([a, b, c]).size).toBe(3)
    // Junk index falls back to a valid framing instead of leaving a hole.
    expect(pedidoCena(marca(), "xícara branca", "jardim", 99)).toBe(c)
    expect(pedidoCena(marca(), "xícara branca", "jardim", -3)).toBe(a)
  })
})

describe("campanha", () => {
  it("são três formatos de feed que o Instagram aceita", () => {
    expect(CAMPANHA).toHaveLength(3)
    expect(new Set(CAMPANHA).size).toBe(3)
    for (const id of CAMPANHA) {
      const f = FORMATOS[id]
      expect(f, id).toBeDefined()
      expect(f.destino).toBe("feed")
      expect(publicavel(f)).toBe(true)
      expect(f.ratio === "1.91:1" ? f.id : id).toBe(f.id)
    }
    // The wide shape goes last: it is the one that drops to a single slide.
    expect(CAMPANHA[CAMPANHA.length - 1]).toBe("feed-191x100")
    expect(CAMPANHA_PECAS).toBe(CAMPANHA.length)
  })
})
