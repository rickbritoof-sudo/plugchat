import { describe, expect, it } from "vitest"
import { FORMATOS, formatoPorId, type Marca } from "@/lib/brand-contract"
import {
  DISPONIBILIDADE_PADRAO, IDEIAS_MURAL, LIMITE_IDEIA, catalogoParaPrompt, contratoDaMarca, lerEdicao, lerIdeias, lerLegenda, lerPerguntas, lerPlano,
  lerRefino, lerRevisao, lerSugestoes, marcaComEstilo, pedidoChat, pedidoFotoIdeia, pedidoIdeias, pedidoPlano, pedidoRevisao, pedidoSugestoes, templateDisponivel,
  templatesDisponiveis, templatesPorKindDisponiveis, type Disponibilidade, type PlanoPost,
} from "./index"
import { templatePorId } from "@/lib/estudio/doc/templates"

const marcaCheia = (): Marca => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Padaria do Bairro",
  description: "Pão de fermentação natural assado de madrugada.",
  website: "https://padariadobairro.exemplo",
  instagram_handle: "padariadobairro",
  language: "pt",
  objective: "sell",
  unique_value: "Forno a lenha aceso às 3h da manhã.",
  products: "Pães artesanais, café coado, bolos de vitrine",
  ideal_customer: "Moradores do bairro que trabalham cedo",
  pain_points: "Pão industrial sem graça",
  desires: "Começar o dia com pão quente",
  objections: "Acham que é caro",
  personality: "Calorosa, direta, de bairro",
  tone: "próxima e bem-humorada",
  formality: 2,
  words_use: "quentinho, forno, vizinhança",
  words_avoid: "promoção imperdível, só hoje",
  colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
  visual_style: "fotografia natural",
  visual_description: "Luz da manhã, madeira, farinha no ar",
  safe_zones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
  design_directives: ["Nunca usar fonte serifada", "Foto sempre com luz natural"],
  sector: "Padaria",
  logo_id: null,
  locations: [{ label: "Matriz", address: "Rua das Flores, 12" }],
})

const marcaVazia = (): Marca => ({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Marca Nova",
  description: null, website: null, instagram_handle: null, language: "pt", objective: "engage",
  unique_value: null, products: null, ideal_customer: null, pain_points: null, desires: null,
  objections: null, personality: null, tone: null, formality: 3, words_use: null, words_avoid: null,
  colors: { primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" },
  visual_style: null, visual_description: null, safe_zones: {}, design_directives: [],
  sector: null, logo_id: null, locations: [],
})

const feed = () => formatoPorId("feed-4x5")!

const planoJson = (slides: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    concept: "Pão quente na sexta",
    caption: "Na sexta o pão sai às 6h. Traga o café.",
    hashtags: ["#PadariaDoBairro", "PaoQuente"],
    slides,
    ...extra,
  })

const capa = (over: Record<string, unknown> = {}) => ({
  number: 1,
  template: "capa-lista",
  fundo: "claro",
  campos: { rotulo: "Padaria", titulo: "Pão quente às 6h", itens: ["Fermentação natural", "Café coado"] },
  headline: "Pão quente às 6h",
  body: "Do forno direto para o balcão.",
  cta: "Passe por aqui",
  cena: "balcão de padaria com pães quentes, luz da manhã",
  ...over,
})

const fim = (over: Record<string, unknown> = {}) => ({
  number: 3,
  template: "fim-chamada",
  fundo: "escuro",
  campos: { titulo: "Quer o pão de amanhã?", botao: "Chame no direct" },
  headline: "Quer o pão de amanhã?",
  body: "Reserve pelo direct.",
  cta: "Chame no direct",
  ...over,
})

const dispo = (over: Partial<Disponibilidade> = {}): Disponibilidade => ({ ...DISPONIBILIDADE_PADRAO, ...over })

describe("contrato de marca dos prompts", () => {
  it("marca completa vira contrato com todas as linhas", () => {
    const c = contratoDaMarca(marcaCheia(), feed())
    expect(c).toContain("Marca: Padaria do Bairro — Pão de fermentação natural assado de madrugada.")
    expect(c).toContain("Setor: Padaria")
    expect(c).toContain("Público: Moradores do bairro")
    expect(c).toContain("Voz: próxima e bem-humorada, formalidade 2 de 5")
    expect(c).toContain("Usar: quentinho, forno, vizinhança")
    expect(c).toContain("Evitar: promoção imperdível, só hoje")
    expect(c).toContain("Cores: #2B1B12 / #C97B3C / #F2D7B6")
    expect(c).toContain("Estilo visual: fotografia natural — Luz da manhã")
    expect(c).toContain("Zona segura: topo 8% · base 26% · laterais 6%")
    expect(c).toContain("Formato: 1080×1350 (4:5) — feed")
    expect(c).toContain("Objetivo: vender")
    expect(c).toContain("Idioma da peça: pt")
    expect(c).toContain("Diretrizes: Nunca usar fonte serifada · Foto sempre com luz natural")
    expect(c).toContain("Endereços: Matriz: Rua das Flores, 12")
  })

  it("marca vazia omite linhas ausentes e nunca imprime null/undefined", () => {
    const c = contratoDaMarca(marcaVazia(), feed())
    expect(c).toContain("Marca: Marca Nova")
    expect(c).toContain("Cores: #0B1020 / #3D5BF5 / #F58A3C")
    expect(c).toContain("Idioma da peça: pt")
    expect(c).toContain("Zona segura: topo")
    expect(c).not.toContain("null")
    expect(c).not.toContain("undefined")
    expect(c).not.toContain("Setor:")
    expect(c).not.toContain("Público:")
    expect(c).not.toContain("Diretrizes:")
  })

  it("formato story usa zona de story e o destino aparece no contrato", () => {
    const story = formatoPorId("stories-unico")!
    const c = contratoDaMarca(marcaVazia(), story)
    expect(c).toContain("Zona segura: topo 14% · base 20% · laterais 6%")
    expect(c).toContain("Formato: 1080×1920 (9:16) — story")
  })

  it("estilo só sobrescreve o que define e soma diretrizes sem duplicar", () => {
    const base = marcaCheia()
    const comEstilo = marcaComEstilo(base, {
      colors: { primary: "#112233", secondary: "não-é-cor" },
      visual_style: "editorial",
      design_directives: ["Nunca usar fonte serifada", "Margem larga"],
    })
    expect(comEstilo.colors).toEqual({ primary: "#112233", secondary: "#C97B3C", accent: "#F2D7B6" })
    expect(comEstilo.visual_style).toBe("editorial")
    expect(comEstilo.visual_description).toBe(base.visual_description)
    expect(comEstilo.design_directives).toEqual(["Nunca usar fonte serifada", "Foto sempre com luz natural", "Margem larga"])
    expect(marcaComEstilo(base, null)).toBe(base)
  })

  it("o bloco de slide aparece quando o número é informado", () => {
    const c = contratoDaMarca(marcaVazia(), feed(), { slide: 2, total: 3, regras: ["Regra extra"] })
    expect(c).toContain("Slide 2 de 3")
    expect(c).toContain("Regra extra")
  })
})

describe("catálogo de templates para o prompt", () => {
  it("disponibilidade padrão esconde números, depoimentos e grades de imagem", () => {
    const ids = templatesDisponiveis(DISPONIBILIDADE_PADRAO).map((t) => t.id)
    expect(ids).toContain("capa-lista")
    expect(ids).toContain("miolo-texto")
    expect(ids).toContain("fim-chamada")
    expect(ids).not.toContain("miolo-numero")
    expect(ids).not.toContain("miolo-depoimentos")
    expect(ids).not.toContain("miolo-grade")

    const capaPortfolio = templatePorId("capa-portfolio")!
    expect(templateDisponivel(capaPortfolio, DISPONIBILIDADE_PADRAO)).toBe(false)
    expect(templateDisponivel(capaPortfolio, dispo({ imagens: true }))).toBe(true)
  })

  it("números e depoimentos confirmados abrem os templates correspondentes", () => {
    expect(templateDisponivel(templatePorId("miolo-numero")!, dispo({ numeros: true }))).toBe(true)
    expect(templateDisponivel(templatePorId("miolo-depoimentos")!, dispo({ depoimentos: true }))).toBe(true)
    expect(templatesPorKindDisponiveis("fim", dispo()).map((t) => t.id)).toEqual(["fim-chamada"])
  })

  it("cada template disponível vira uma linha com kind, fundos, campos e mídia", () => {
    const bloco = catalogoParaPrompt(dispo({ numeros: true }))
    expect(bloco).toContain("- capa-lista [capa]")
    expect(bloco).toContain("- miolo-numero [miolo]")
    expect(bloco).toContain("Exige: numeros")
    expect(bloco).toContain("titulo*: frase de até 7 palavras")
    expect(bloco).not.toContain("- miolo-depoimentos")
  })
})

describe("parser estrito do plano", () => {
  it("plano válido vira slides numerados com fundo permitido e cena preservada", () => {
    const texto = "```json\n" + planoJson([capa({ fundo: "escuro" }), fim()]) + "\n```"
    const p = lerPlano(texto, { slides: 2, disponibilidade: dispo() })
    expect(p).not.toBeNull()
    const plano = p as PlanoPost
    expect(plano.concept).toBe("Pão quente na sexta")
    expect(plano.caption).toBe("Na sexta o pão sai às 6h. Traga o café.")
    expect(plano.hashtags).toEqual(["#PadariaDoBairro", "#PaoQuente"])
    expect(plano.slides).toHaveLength(2)
    expect(plano.slides[0].number).toBe(1)
    expect(plano.slides[0].template).toBe("capa-lista")
    // capa-lista só aceita claro: fundo fora da lista cai no primeiro permitido
    expect(plano.slides[0].fundo).toBe("claro")
    expect(plano.slides[0].cena).toContain("balcão de padaria")
    expect(plano.slides[0].cta).toBe("Passe por aqui")
    expect(plano.slides[1].number).toBe(2)
    expect(plano.slides[1].template).toBe("fim-chamada")
    expect(plano.slides[1].fundo).toBe("escuro")
    expect(plano.slides[1].campos.botao).toBe("Chame no direct")
  })

  it("título ausente nos campos cai no headline quando o template usa título", () => {
    const texto = planoJson([capa({ campos: { rotulo: "Padaria", itens: ["Pão", "Café"] } })])
    const p = lerPlano(texto, { slides: 1, disponibilidade: dispo() })
    expect(p?.slides[0].campos.titulo).toBe("Pão quente às 6h")
  })

  it("recusa JSON inválido, slides em quantidade errada e template desconhecido", () => {
    expect(lerPlano("nada de json aqui", { slides: 1, disponibilidade: dispo() })).toBeNull()
    expect(lerPlano(planoJson([capa(), fim()]), { slides: 1, disponibilidade: dispo() })).toBeNull()
    expect(lerPlano(planoJson([capa({ template: "capa-inexistente" })]), { slides: 1, disponibilidade: dispo() })).toBeNull()
  })

  it("recusa legenda vazia", () => {
    expect(lerPlano(planoJson([capa()], { caption: "" }), { slides: 1, disponibilidade: dispo() })).toBeNull()
  })

  it("template indisponível nunca passa, mesmo com campos válidos", () => {
    const numero = {
      template: "miolo-numero", fundo: "claro",
      campos: { numeros: [{ valor: "36h", legenda: "de fermentação" }], texto: "A massa descansa." },
      headline: "36 horas", body: "A massa descansa.",
    }
    expect(lerPlano(planoJson([numero]), { slides: 1, disponibilidade: dispo() })).toBeNull()
    expect(lerPlano(planoJson([numero]), { slides: 1, disponibilidade: dispo({ numeros: true }) })).toBeNull()
    const confirmado = lerPlano(planoJson([numero]), {
      slides: 1, disponibilidade: dispo({ numeros: true }),
      confirmados: { numeros: [{ valor: "36h", legenda: "de fermentação" }] },
    })
    expect(confirmado?.slides[0].template).toBe("miolo-numero")
  })

  it("número inventado é descartado e derruba o template que exigia número", () => {
    const inventado = {
      template: "miolo-numero", fundo: "claro",
      campos: { numeros: [{ valor: "98%", legenda: "dos clientes voltam" }], texto: "Todo dia." },
      headline: "98% voltam", body: "Todo dia.",
    }
    const r = lerPlano(planoJson([inventado]), {
      slides: 1, disponibilidade: dispo({ numeros: true }),
      confirmados: { numeros: [{ valor: "36h" }] },
    })
    expect(r).toBeNull()
  })

  it("depoimento inventado derruba o template de depoimentos; o confirmado passa", () => {
    const depo = {
      template: "miolo-depoimentos", fundo: "claro",
      campos: { depoimentos: [{ nome: "Ana", texto: "Melhor pão do bairro." }] },
      headline: "Quem prova volta", body: "Depoimento de quem compra.",
    }
    expect(lerPlano(planoJson([depo]), {
      slides: 1, disponibilidade: dispo({ depoimentos: true }),
      confirmados: { depoimentos: [{ nome: "Ana", texto: "Pão quentinho todo dia." }] },
    })).toBeNull()
    const ok = lerPlano(planoJson([depo]), {
      slides: 1, disponibilidade: dispo({ depoimentos: true }),
      confirmados: { depoimentos: [{ nome: "Ana", texto: "Melhor pão do bairro." }] },
    })
    expect(ok?.slides[0].template).toBe("miolo-depoimentos")
  })

  it("fim-chamada só vale como último slide", () => {
    const meio = lerPlano(planoJson([fim({ number: 1 }), capa({ number: 2 })]), { slides: 2, disponibilidade: dispo() })
    expect(meio).toBeNull()
    const ultimo = lerPlano(planoJson([capa({ number: 1 }), fim({ number: 2 })]), { slides: 2, disponibilidade: dispo() })
    expect(ultimo?.slides.map((s) => s.template)).toEqual(["capa-lista", "fim-chamada"])
  })

  it("recusa slide sem campo obrigatório e sem headline", () => {
    const semTitulo = capa({ headline: "", campos: { rotulo: "Padaria", itens: ["Pão"] } })
    expect(lerPlano(planoJson([semTitulo]), { slides: 1, disponibilidade: dispo() })).toBeNull()
    const semNada = capa({ headline: "", campos: { fundo: "claro" } })
    expect(lerPlano(planoJson([semNada]), { slides: 1, disponibilidade: dispo() })).toBeNull()
  })

  it("o pedido do plano traz contrato, catálogo, confirmados e briefing", () => {
    const pedido = pedidoPlano(marcaCheia(), feed(), {
      ideia: "pão quente na sexta",
      slides: 2,
      disponibilidade: dispo({ numeros: true }),
      confirmados: { numeros: [{ valor: "36h", legenda: "de fermentação" }] },
      briefing: [{ pergunta: "Para quem?", resposta: "Turma da manhã" }],
      fotos: 3,
    })
    expect(pedido).toContain("Marca: Padaria do Bairro")
    expect(pedido).toContain("Pauta: pão quente na sexta")
    expect(pedido).toContain("Peça: 2 slide(s) em 4:5.")
    expect(pedido).toContain("Para quem?: Turma da manhã")
    expect(pedido).toContain("36h (de fermentação)")
    expect(pedido).toContain("Fotos do dono anexadas: 3.")
    expect(pedido).toContain("- miolo-numero [miolo]")
    expect(pedido).toContain("JSON estrito")
  })
})

describe("leitura dos demais prompts", () => {
  it("perguntas: 3 a 5 válidas, abaixo disso recusa", () => {
    const ok = lerPerguntas(JSON.stringify({
      perguntas: [
        { id: "público alvo", pergunta: "Para quem é?", dica: "ex.: turma da manhã" },
        { id: "oferta", pergunta: "Qual a oferta?" },
        { id: "prova", pergunta: "Que prova você tem?" },
      ],
    }))
    expect(ok).toHaveLength(3)
    expect(ok?.[0].id).toBe("publico_alvo")
    expect(lerPerguntas(JSON.stringify({ perguntas: [{ id: "a", pergunta: "P?" }, { id: "b", pergunta: "Q?" }] }))).toBeNull()
    expect(lerPerguntas("sem json")).toBeNull()
  })

  it("revisão: exige boolean ok e descarta html/css inválidos", () => {
    const ok = lerRevisao(JSON.stringify({
      ok: false, warnings: ["Título muito longo no slide 1"],
      html: '<div id="slide" class="bc-slide"><h1 class="bc-titulo">Oi</h1></div>',
      css: "#slide{color:red}",
    }))
    expect(ok?.ok).toBe(false)
    expect(ok?.warnings).toEqual(["Título muito longo no slide 1"])
    expect(ok?.html).toContain('id="slide"')
    expect(ok?.css).toContain("#slide")

    expect(lerRevisao(JSON.stringify({ ok: "sim", warnings: [] }))).toBeNull()
    const semHtml = lerRevisao(JSON.stringify({ ok: true, warnings: [], html: "<script>alert(1)</script>", css: "x" }))
    expect(semHtml?.html).toBeUndefined()
  })

  it("edição por chat: exige html, css e resposta sanitizados", () => {
    const ok = lerEdicao(JSON.stringify({
      html: '<div id="slide" class="bc-slide"><h1 class="bc-titulo">Pão às 6h</h1><script>x()</script></div>',
      css: "#slide { color: #111; }",
      resposta: "Troquei o título.",
    }))
    expect(ok?.resposta).toBe("Troquei o título.")
    expect(ok?.html).toContain("Pão às 6h")
    expect(ok?.html).not.toContain("script")
    expect(lerEdicao(JSON.stringify({ html: "", css: "#slide{}", resposta: "ok" }))).toBeNull()
    expect(lerEdicao(JSON.stringify({ html: '<div id="slide"></div>', css: "#slide{}", resposta: "" }))).toBeNull()
    expect(lerEdicao("{}")).toBeNull()
  })

  it("pedido de chat inclui histórico curto, seleção e instrução", () => {
    const p = pedidoChat(marcaCheia(), feed(), {
      markup: '<div id="slide" class="bc-slide"><h1 class="bc-titulo">Oi</h1></div>',
      css: "#slide{color:#111}",
      selecao: '<h1 class="bc-titulo">Oi</h1>',
      instrucao: "Deixe o título mais curto",
      historico: [{ papel: "dono", texto: "Mude a cor" }, { papel: "ia", texto: "Feito." }],
    })
    expect(p).toContain("Dono: Mude a cor")
    expect(p).toContain("Editor: Feito.")
    expect(p).toContain("Camada selecionada")
    expect(p).toContain("Instrução do dono: Deixe o título mais curto")
    expect(p).toContain("Marca: Padaria do Bairro")
  })

  it("revisão: pedido leva campos, headline e avisos", () => {
    const p = pedidoRevisao(marcaCheia(), feed(), {
      slide: { number: 1, template: "capa-lista", fundo: "claro", campos: { titulo: "Oi" }, headline: "Oi", body: "Corpo" },
      total: 2, markup: '<div id="slide"></div>', css: "#slide{}", avisos: ["texto curto demais"],
    })
    expect(p).toContain("Slide 1 de 2")
    expect(p).toContain("Template: capa-lista (fundo claro)")
    expect(p).toContain("Avisos da geração: texto curto demais")
  })

  it("legenda e refino: JSON estrito, hashtags normalizadas", () => {
    const l = lerLegenda(JSON.stringify({ caption: "Sexta de pão quente.", hashtags: ["Padaria", "#PaoQuente", "cor inválida!"] }))
    expect(l?.caption).toBe("Sexta de pão quente.")
    expect(l?.hashtags).toEqual(["#Padaria", "#PaoQuente"])
    expect(lerLegenda(JSON.stringify({ caption: "" }))).toBeNull()
    expect(lerRefino(JSON.stringify({ prompt: "Pão artesanal na mesa de madeira, luz da manhã." }))?.prompt)
      .toContain("mesa de madeira")
    expect(lerRefino(JSON.stringify({ prompt: "  " }))).toBeNull()
  })

  it("surpreenda-me: três pautas distintas e fail-closed fora disso", () => {
    expect(pedidoIdeias(marcaCheia(), feed())).toContain("exatamente 3 textos")
    const ok = lerIdeias(JSON.stringify({
      ideias: ["O pão sai quente às 6h", "  Caf\u00e9 coado feito na hora  ", "A massa descansa 36 horas", "quarta sugestão"],
    }))
    expect(ok).toEqual(["O pão sai quente às 6h", "Café coado feito na hora", "A massa descansa 36 horas"])
    expect(lerIdeias(JSON.stringify({ ideias: ["curta", "curta", "outra"] }))).toBeNull()
    expect(lerIdeias(JSON.stringify({ ideias: ["Pão quente às 6h", "Pão quente às 6h", "A massa descansa 36 horas"] }))).toBeNull()
    expect(lerIdeias(JSON.stringify({ ideias: ["Pão quente às 6h", "Café coado na hora"] }))).toBeNull()
    expect(lerIdeias("não é json")).toBeNull()
  })

  it("mural: seis sugestões com tipo, gancho, motivo e foto; fail-closed fora disso", () => {
    const pedido = pedidoSugestoes(marcaCheia())
    expect(pedido).toContain("Marca: Padaria do Bairro")
    expect(pedido).toContain("exatamente 6 objetos")
    expect(pedido).toContain("opportunity")
    expect(pedido).toContain("image_query")
    expect(pedido).toContain(String(LIMITE_IDEIA.title))

    const seis = Array.from({ length: IDEIAS_MURAL }, (_, i) => ({
      kind: ["opportunity", "date", "trend", "offer", "opportunity", "trend"][i],
      title: `  Pauta ${i + 1}  `,
      hook: `Gancho número ${i + 1} para parar o scroll`,
      reason: `Motivo número ${i + 1} para publicar agora`,
      image_query: `Foto ${i + 1} sem texto`,
    }))
    const lidas = lerSugestoes(JSON.stringify({ ideias: seis }))
    expect(lidas).toHaveLength(6)
    expect(lidas?.[0]).toEqual({
      kind: "opportunity",
      title: "Pauta 1",
      hook: "Gancho número 1 para parar o scroll",
      reason: "Motivo número 1 para publicar agora",
      image_query: "Foto 1 sem texto",
    })
    expect(lidas?.[3].kind).toBe("offer")

    const capado = lerSugestoes(JSON.stringify({
      ideias: seis.map((s) => ({
        ...s,
        title: "t".repeat(LIMITE_IDEIA.title + 30),
        hook: "h".repeat(LIMITE_IDEIA.hook + 30),
        reason: "r".repeat(LIMITE_IDEIA.reason + 30),
        image_query: "i".repeat(LIMITE_IDEIA.image_query + 30),
        kind: "inventado",
      })),
    }))
    // Duplicate titles after the cut collapse into one, so six become fewer and fail closed.
    expect(capado).toBeNull()

    const cortado = lerSugestoes(JSON.stringify({
      ideias: seis.map((s) => ({
        ...s,
        title: `${s.title} ${"x".repeat(LIMITE_IDEIA.title - s.title.length - 1)}`,
        hook: `h${"y".repeat(LIMITE_IDEIA.hook - 1)}`,
        reason: `r${"z".repeat(LIMITE_IDEIA.reason - 1)}`,
        image_query: `i${"w".repeat(LIMITE_IDEIA.image_query - 1)}`,
        kind: "inventado",
      })),
    }))
    expect(cortado?.every((s) => s.kind === "opportunity")).toBe(true)
    expect(cortado).toHaveLength(6)
    for (const s of cortado ?? []) {
      expect(s.title.length).toBeLessThanOrEqual(LIMITE_IDEIA.title)
      expect(s.hook.length).toBeLessThanOrEqual(LIMITE_IDEIA.hook)
      expect(s.reason.length).toBeLessThanOrEqual(LIMITE_IDEIA.reason)
      expect(s.image_query.length).toBeLessThanOrEqual(LIMITE_IDEIA.image_query)
    }

    expect(lerSugestoes(JSON.stringify({ ideias: seis.slice(0, 5) }))).toBeNull()
    expect(lerSugestoes(JSON.stringify({ ideias: [seis[0], ...seis.slice(0, 5)].map((s) => ({ ...s, title: "Igual" })) }))).toBeNull()
    expect(lerSugestoes(JSON.stringify({ ideias: [null, "texto", ...seis.slice(0, 4)] }))).toBeNull()
    expect(lerSugestoes("não é json")).toBeNull()
  })

  it("foto da ideia: consulta da ideia, estilo e paleta da marca, sem texto, fallback no título", () => {
    const m = marcaCheia()
    const pedido = pedidoFotoIdeia(m, {
      title: "Pão quentinho",
      image_query: "  pão rústico sobre mesa de madeira  ",
    })
    expect(pedido).toContain("formato 4:5")
    expect(pedido).toContain("pão rústico sobre mesa de madeira")
    expect(pedido).toContain(m.visual_style!)
    expect(pedido).toContain(m.visual_description!)
    expect(pedido).toContain(m.colors.primary)
    expect(pedido).toContain(m.colors.secondary)
    expect(pedido).toContain(m.colors.accent)
    expect(pedido).toContain("sem texto")
    expect(pedido).not.toContain("Pão quentinho")

    const semConsulta = pedidoFotoIdeia(m, { title: "Pão quentinho", image_query: "   " })
    expect(semConsulta).toContain("Pão quentinho")

    const cortado = pedidoFotoIdeia(m, { title: "Pão", image_query: "q".repeat(LIMITE_IDEIA.image_query + 40) })
    expect(cortado).toContain("q".repeat(LIMITE_IDEIA.image_query))
    expect(cortado).not.toContain("q".repeat(LIMITE_IDEIA.image_query + 1))

    const semEstilo = pedidoFotoIdeia({ ...m, visual_style: null, visual_description: null }, {
      title: "Pão",
      image_query: "pão sobre pedra",
    })
    expect(semEstilo).not.toContain("Estilo visual")
    expect(semEstilo).toContain("Paleta da marca")
  })

  it("todos os formatos do contrato geram contrato sem erro", () => {
    for (const id of Object.keys(FORMATOS)) {
      const c = contratoDaMarca(marcaCheia(), FORMATOS[id])
      expect(c).toContain("Formato:")
    }
  })
})
