import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { comporSlide, criarCamada } from "@/lib/estudio/doc/camadas"
import {
  baixarImagemParaDoc, criarImagemDoc, lerImagemDoc, LIMITE_IMAGEM_DOC, urlDaImagem,
} from "./imagens"
import {
  criarJobEditor, editarComIA, executarSlidesJob, gerarLegenda, lerDocJob, listarJobsEditor, perguntasDeCriacao,
  redimensionarDoc, refinarTexto, revisarSlide, salvarDoc, sugerirIdeias, type DepsEditor,
} from "./editor"
import { usadasNoMes } from "./jobs"
import type { PortaVisao, Portas } from "./portas"

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z0k8AAAAASUVORK5CYII="
const DATA_PNG = `data:image/png;base64,${PNG_B64}`
const pngBytes = () => new Uint8Array(Buffer.from(PNG_B64, "base64"))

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

const corpo = (over: Record<string, unknown> = {}) => ({
  number: 2,
  template: "miolo-texto",
  fundo: "claro",
  campos: { rotulo: "Bastidores", titulo: "Trinta e seis horas", texto: "A massa descansa na geladeira." },
  headline: "Trinta e seis horas",
  body: "A massa descansa na geladeira.",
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

const planoDe = (slides: unknown[]) => JSON.stringify({
  concept: "Pão quente na sexta",
  caption: "Na sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro", "#PaoQuente"],
  slides,
})

const PLANO_2 = planoDe([capa(), fim({ number: 2 })])
const PLANO_3 = planoDe([capa(), corpo(), fim()])

const COPY_2 = JSON.stringify({
  headline: "Sexta começa com pão quente",
  slides: [
    { headline: "Do forno às 6h", body: "Fermentação natural, sem pressa.", cta: "Passe por aqui" },
    { headline: "Pão de fermentação lenta", body: "Trinta e seis horas de espera.", cta: "Peça o seu" },
  ],
  caption: "Nesta sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro", "#PaoQuente"],
})

type PortaOpts = { texto?: string[] | ((pedido: string) => string); imagem?: string[] | (() => Promise<string>) }

function porta(opts: PortaOpts = {}) {
  const textos: string[] = []
  const imagens: string[] = []
  let i = 0
  let j = 0
  const portas: Portas = {
    texto: async (pedido) => {
      textos.push(pedido)
      if (typeof opts.texto === "function") return opts.texto(pedido)
      const lista = opts.texto ?? []
      const r = lista[Math.min(i++, Math.max(0, lista.length - 1))] ?? ""
      if (r.startsWith("ERRO:")) throw new Error(r.slice(5))
      return r
    },
    imagem: async () => {
      imagens.push("chamada")
      if (typeof opts.imagem === "function") return opts.imagem()
      if (Array.isArray(opts.imagem)) {
        const r = opts.imagem[Math.min(j++, opts.imagem.length - 1)]
        if (r === "ERRO") throw new Error("porta imagem falhou")
        return r
      }
      return DATA_PNG
    },
  }
  const deps: DepsEditor = { portas }
  return { deps, portas, textos, imagens }
}

describe("editor do estúdio (servidor)", () => {
  let db: Db
  let actor: Actor
  let outro: Actor
  let conta: string
  let kit: string

  const usuario = async (email: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ($1, 'x', 'America/Sao_Paulo') returning id`,
      [email],
    )
    return row.id
  }

  const contaNova = async (userId: string, username: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, $2, $2, $3, now() + interval '30 days') returning id`,
      [userId, username, new Uint8Array([1, 2, 3])],
    )
    return row.id
  }

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
    const um = await usuario("dono@exemplo.br")
    const dois = await usuario("outro@exemplo.br")
    actor = { userId: um, keyId: null, keyName: "panel" }
    outro = { userId: dois, keyId: null, keyName: "panel" }
    conta = await contaNova(um, "padaria_ig")

    const marca = await createBrandKit(db, actor, {
      name: "Padaria do Bairro",
      tone: "direta e calorosa",
      language: "pt",
      colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
      safeZones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
    })
    if (!marca.ok) throw new Error(marca.message)
    kit = marca.kit.id
    const vinculo = await linkBrandAccounts(db, actor, kit, [conta])
    if (!vinculo.ok) throw new Error(vinculo.message)
  })

  const base = (over: Record<string, unknown> = {}) => ({
    accountId: conta, brandKitId: kit, format: "feed-4x5", idea: "sexta, pão quente às 6h", slideCount: 2,
    mode: "editavel" as const, quality: "fast" as const, ...over,
  })

  it("modo editável: plano, um slide por etapa, mídia salva em bytea e estado ready", async () => {
    const { deps, textos, imagens } = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), deps)
    if (!criado.ok) throw new Error(criado.message)

    expect(criado.job.status).toBe("copy")
    expect(criado.job.mode).toBe("editavel")
    expect(criado.job.doc.plano?.slides).toHaveLength(2)
    expect(criado.job.caption).toBe("Na sexta o pão sai às 6h. Traga o café.")
    expect(criado.job.hashtags).toEqual(["#PadariaDoBairro", "#PaoQuente"])
    expect(textos[0]).toContain("Marca: Padaria do Bairro")
    expect(textos[0]).toContain("Peça: 2 slide(s) em 4:5.")
    expect(await usadasNoMes(db, conta)).toBe(1)

    const pronto = await executarSlidesJob(db, actor, criado.job.id, deps)
    if (!pronto.ok) throw new Error(pronto.message)

    expect(pronto.job.status).toBe("ready")
    expect(pronto.job.doc.slides.map((s) => s.status)).toEqual(["pronto", "pronto"])
    const s0 = pronto.job.doc.slides[0].slide!
    const s1 = pronto.job.doc.slides[1].slide!
    expect(s0.markup).toContain("bc-tpl-capa-lista")
    expect(s0.markup).toMatch(/\/api\/estudio\/doc-imagem\/[0-9a-f-]{36}/)
    expect(s1.markup).toContain("bc-tpl-fim-chamada")
    expect(s0.width).toBe(1080)
    expect(s0.height).toBe(1350)
    expect(imagens).toHaveLength(1)

    // A imagem gerada foi baixada da porta e guardada na tabela do editor.
    const idImagem = s0.campos?.imagem?.match(/[0-9a-f-]{36}/)?.[0] ?? ""
    const salva = await lerImagemDoc(db, actor, idImagem)
    expect(salva?.mime).toBe("image/png")
    expect(salva?.bytes.length).toBe(pngBytes().length)
    expect(await lerImagemDoc(db, outro, idImagem)).toBeNull()

    // Rodar de novo num job pronto não chama porta nenhuma e não debita outra peça.
    const denovo = await executarSlidesJob(db, actor, criado.job.id, porta().deps)
    expect(denovo.ok && denovo.job.status).toBe("ready")
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("falha parcial marca failedSlides, continua os outros e retoma só o que faltou", async () => {
    const primeira = porta({ texto: [PLANO_3], imagem: ["ERRO"] })
    const criado = await criarJobEditor(db, actor, base({ slideCount: 3 }), primeira.deps)
    if (!criado.ok) throw new Error(criado.message)
    const r1 = await executarSlidesJob(db, actor, criado.job.id, primeira.deps)
    if (!r1.ok) throw new Error(r1.message)

    expect(r1.job.status).toBe("copy")
    expect(r1.job.doc.slides.map((s) => s.status)).toEqual(["falhou", "pronto", "pronto"])
    expect(r1.job.doc.falhas[0]).toContain("slide 1")
    expect(r1.job.doc.slides[0].erro).toContain("porta imagem falhou")
    expect(r1.job.doc.slides[1].slide?.markup).toContain("bc-tpl-miolo-texto")
    expect(primeira.imagens).toHaveLength(1)

    const segunda = porta({ imagem: [DATA_PNG] })
    const r2 = await executarSlidesJob(db, actor, criado.job.id, segunda.deps)
    if (!r2.ok) throw new Error(r2.message)
    expect(r2.job.status).toBe("ready")
    expect(r2.job.doc.slides.map((s) => s.status)).toEqual(["pronto", "pronto", "pronto"])
    expect(r2.job.doc.falhas).toEqual([])
    expect(segunda.textos).toHaveLength(0)
    expect(segunda.imagens).toHaveLength(1)
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("duas abas ao mesmo tempo: a segunda recebe 409 e não desenha de novo", async () => {
    let liberar: (v: string) => void = () => {}
    const pendente = new Promise<string>((ok) => { liberar = ok })
    const p = porta({ texto: [PLANO_2], imagem: () => pendente })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)

    const a = executarSlidesJob(db, actor, criado.job.id, p.deps)
    // espera a primeira chamada da porta imagem (job já reivindicado)
    for (let i = 0; i < 50 && p.imagens.length === 0; i++) await new Promise((ok) => setTimeout(ok, 10))
    const b = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    expect(!b.ok && b.status).toBe(409)
    expect(!b.ok && b.code).toBe("slides_running")
    liberar(DATA_PNG)
    const r = await a
    expect(r.ok && r.job.status).toBe("ready")
    expect(p.imagens).toHaveLength(1)
  })

  it("plano fora do formato falha o job com mensagem e mantém a peça debitada", async () => {
    const p = porta({ texto: ["não é json"] })
    const r = await criarJobEditor(db, actor, base(), p.deps)
    expect(!r.ok && r.status).toBe(502)
    expect(!r.ok && r.code).toBe("bad_answer")
    const jobs = await listarJobsEditor(db, actor, kit)
    expect(jobs).toHaveLength(1)
    expect(jobs[0].status).toBe("failed")
    expect(jobs[0].doc.fases.plano.status).toBe("falhou")
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("revisão por texto aplica html/css válidos, guarda avisos e não gasta peça", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)

    const revisao = JSON.stringify({
      ok: false,
      warnings: ["Título poderia ser mais curto"],
      html: '<div id="slide" class="bc-slide bc-fundo-claro bc-tpl-capa-lista" data-template="capa-lista" data-fundo="claro"><h1 class="bc-titulo">Pão às 6h</h1></div>',
      css: "#slide.bc-tpl-capa-lista{width:1080px;height:1350px}#slide h1{color:#111111}",
    })
    const r = await revisarSlide(db, actor, { jobId: criado.job.id, slide: 1 }, porta({ texto: [revisao] }).deps)
    if (!r.ok) throw new Error(r.message)
    expect(r.revisao).toEqual({ ok: false, warnings: ["Título poderia ser mais curto"], aplicado: true })
    expect(r.job.doc.slides[0].slide?.markup).toContain("Pão às 6h")
    expect(r.job.doc.slides[0].slide?.markup).not.toContain("Pão quente às 6h</h1>")
    expect(r.job.doc.warnings).toContain("Título poderia ser mais curto")
    expect(r.job.doc.slides[0].avisos).toEqual(["Título poderia ser mais curto"])
    expect(await usadasNoMes(db, conta)).toBe(1)

    const soAviso = JSON.stringify({ ok: false, warnings: ["Muito texto"], html: "", css: "" })
    const r2 = await revisarSlide(db, actor, { jobId: criado.job.id, slide: 1 }, porta({ texto: [soAviso] }).deps)
    if (!r2.ok) throw new Error(r2.message)
    expect(r2.revisao.aplicado).toBe(false)
    expect(r2.job.doc.slides[0].slide?.markup).toContain("Pão às 6h")
  })

  it("revisão com imagem usa a porta de visão e ignora a de texto", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    await executarSlidesJob(db, actor, criado.job.id, p.deps)

    const visoes: { imagem: string; pedido: string }[] = []
    const visao: PortaVisao = async (imagem, pedido) => {
      visoes.push({ imagem, pedido })
      return JSON.stringify({ ok: true, warnings: [] })
    }
    const texto = porta({ texto: ["ERRO:não deveria chamar texto"] })
    const r = await revisarSlide(db, actor, { jobId: criado.job.id, slide: 2, imagemDataUrl: DATA_PNG }, { portas: texto.portas, visao })
    if (!r.ok) throw new Error(r.message)
    expect(visoes).toHaveLength(1)
    expect(visoes[0].imagem).toBe(DATA_PNG)
    expect(visoes[0].pedido).toContain("Template: fim-chamada")
    expect(texto.textos).toHaveLength(0)
    expect(r.revisao.ok).toBe(true)
  })

  it("chat de edição aplica slide inteiro e substitui só a camada selecionada", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)
    const slideAntes = pronto.job.doc.slides[0].slide!

    const inteiro = JSON.stringify({
      html: '<div id="slide" class="bc-slide bc-fundo-claro bc-tpl-capa-lista" data-template="capa-lista" data-fundo="claro"><h1 class="bc-titulo">Novo título</h1></div>',
      css: "#slide.bc-tpl-capa-lista{width:1080px;height:1350px}",
      resposta: "Troquei o título.",
    })
    const r1 = await editarComIA(db, actor, { jobId: criado.job.id, slide: 1, instrucao: "Troque o título" }, porta({ texto: [inteiro] }).deps)
    if (!r1.ok) throw new Error(r1.message)
    expect(r1.edicao.resposta).toBe("Troquei o título.")
    expect(r1.job.doc.slides[0].slide?.markup).toContain("Novo título")
    expect(await usadasNoMes(db, conta)).toBe(1)

    // camada: o modelo devolve só o h1 e o servidor troca aquele trecho no markup atual
    const markupAtual = r1.job.doc.slides[0].slide!.markup
    const camada = '<h1 class="bc-titulo">Novo título</h1>'
    expect(markupAtual).toContain(camada)
    const respostaCamada = JSON.stringify({ html: '<h1 class="bc-titulo">Pão às 6h</h1>', css: "#slide.bc-tpl-capa-lista{width:1080px;height:1350px}", resposta: "Encurtei." })
    const r2 = await editarComIA(db, actor, {
      jobId: criado.job.id, slide: 1, instrucao: "Encurte", selecao: camada,
    }, porta({ texto: [respostaCamada] }).deps)
    if (!r2.ok) throw new Error(r2.message)
    expect(r2.job.doc.slides[0].slide?.markup).toContain("Pão às 6h")
    expect(r2.job.doc.slides[0].slide?.markup).toContain('id="slide"')
    expect(r2.job.doc.slides[0].slide?.markup).not.toContain("Novo título")

    // seleção que não existe no slide é recusada antes de chamar a porta
    const inexistente = await editarComIA(db, actor, {
      jobId: criado.job.id, slide: 1, instrucao: "x", selecao: '<h2 class="bc-nada">Nada</h2>',
    }, porta({ texto: [respostaCamada] }).deps)
    expect(!inexistente.ok && inexistente.status).toBe(400)

    // resposta sem html válido → 502 e slide intacto
    const ruim = await editarComIA(db, actor, { jobId: criado.job.id, slide: 1, instrucao: "Apague tudo" },
      porta({ texto: [JSON.stringify({ html: "<script>x()</script>", css: "#slide{}", resposta: "ok" })] }).deps)
    expect(!ruim.ok && ruim.status).toBe(502)
    const dep = await lerDocJob(db, actor, criado.job.id)
    expect(dep?.doc.slides[0].slide?.markup).toBe(r2.job.doc.slides[0].slide?.markup)
  })

  it("salvar documento grava snapshot por slide em estudio_docs e atualiza legenda", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)

    const slides = pronto.job.doc.slides.map((s) => ({
      ...s.slide!,
      caption: undefined,
    }))
    slides[0] = { ...slides[0], markup: slides[0].markup.replace("Pão quente às 6h", "Pão quentinho às 6h") }
    const r = await salvarDoc(db, actor, {
      jobId: criado.job.id, slides, caption: "Legenda nova.", hashtags: ["Padaria", "#PaoQuente"],
    })
    if (!r.ok) throw new Error(r.message)
    expect(r.job.caption).toBe("Legenda nova.")
    expect(r.job.hashtags).toEqual(["#Padaria", "#PaoQuente"])
    const docs = await db.query<{ slide_index: number; doc: { markup: string } | string }>(
      `select slide_index, doc from estudio_docs where job_id = $1 order by slide_index`, [criado.job.id],
    )
    expect(docs).toHaveLength(2)
    const primeiro = typeof docs[0].doc === "string" ? JSON.parse(docs[0].doc) : docs[0].doc
    expect(primeiro.markup).toContain("Pão quentinho às 6h")

    const invalido = await salvarDoc(db, actor, {
      jobId: criado.job.id, slides: [{ markup: "", css: "", width: 1080, height: 1350 }],
    })
    expect(!invalido.ok && invalido.status).toBe(400)
  })

  it("redimensionar reconstrói os slides no novo tamanho e troca o formato do job", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    await executarSlidesJob(db, actor, criado.job.id, p.deps)

    const r = await redimensionarDoc(db, actor, { jobId: criado.job.id, format: "feed-1x1" })
    if (!r.ok) throw new Error(r.message)
    expect(r.job.format).toBe("feed-1x1")
    expect(r.job.doc.slides[0].slide?.width).toBe(1080)
    expect(r.job.doc.slides[0].slide?.height).toBe(1080)
    expect(r.job.doc.slides[0].slide?.css).toContain("width:1080px;height:1080px")
    expect(r.job.doc.slides[0].slide?.markup).toContain("bc-tpl-capa-lista")
    expect(await usadasNoMes(db, conta)).toBe(1)

    const ruim = await redimensionarDoc(db, actor, { jobId: criado.job.id, format: "nada" })
    expect(!ruim.ok && ruim.status).toBe(400)
  })

  it("editor salva lista completa: duplicar, reordenar e remover atualiza estudio_docs e preserva camadas", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)
    const s0 = pronto.job.doc.slides[0].slide!
    const s1 = pronto.job.doc.slides[1].slide!

    const camada = criarCamada("texto", s0.width, s0.height, { texto: "Camada nova" })
    const comCamada = comporSlide({ ...s0, camadas: [camada], fundoCor: "#112233" })
    expect(comCamada.camadas).toHaveLength(1)
    expect(comCamada.markup).toContain(`data-camada="${camada.id}"`)

    const tri = await salvarDoc(db, actor, { jobId: criado.job.id, slides: [comCamada, s1, comCamada] })
    if (!tri.ok) throw new Error(tri.message)
    expect(tri.job.doc.slides.map((s) => s.number)).toEqual([1, 2, 3])
    expect(tri.job.slide_count).toBe(3)
    expect(tri.job.doc.slides[0].slide?.camadas?.[0].id).toBe(camada.id)
    expect(tri.job.doc.slides[0].slide?.fundoCor).toBe("#112233")
    expect(tri.job.doc.slides[0].slide?.markup).toContain(`data-camada="${camada.id}"`)
    expect(tri.job.doc.slides[1].template).toBe("fim-chamada")

    const docs3 = await db.query<{ slide_index: number; doc: { markup: string } | string }>(
      `select slide_index, doc from estudio_docs where job_id = $1 order by slide_index`, [criado.job.id],
    )
    expect(docs3.map((d) => d.slide_index)).toEqual([0, 1, 2])
    const doc0 = typeof docs3[0].doc === "string" ? JSON.parse(docs3[0].doc) : docs3[0].doc
    expect(doc0.markup).toContain(`data-camada="${camada.id}"`)

    const reordenado = await salvarDoc(db, actor, { jobId: criado.job.id, slides: [s1, comCamada] })
    if (!reordenado.ok) throw new Error(reordenado.message)
    expect(reordenado.job.doc.slides.map((s) => s.template)).toEqual(["fim-chamada", "capa-lista"])
    expect(reordenado.job.doc.slides[1].slide?.camadas?.[0].id).toBe(camada.id)
    expect(reordenado.job.slide_count).toBe(2)
    const docs2 = await db.query<{ slide_index: number }>(
      `select slide_index from estudio_docs where job_id = $1 order by slide_index`, [criado.job.id],
    )
    expect(docs2.map((d) => d.slide_index)).toEqual([0, 1])

    const lido = await lerDocJob(db, actor, criado.job.id)
    expect(lido?.doc.slides[1].slide?.camadas?.[0].id).toBe(camada.id)
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("editor recusa mais de um slide em formato de peca unica", async () => {
    const p = porta({ texto: [planoDe([capa()])] })
    const criado = await criarJobEditor(db, actor, base({ format: "feed-1x1", slideCount: 1 }), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)
    const slide = pronto.job.doc.slides[0].slide!
    expect(slide.width).toBe(1080)
    expect(slide.height).toBe(1080)

    const dois = await salvarDoc(db, actor, { jobId: criado.job.id, slides: [slide, slide] })
    expect(!dois.ok && dois.code).toBe("bad_slides")

    const camada = criarCamada("circulo", slide.width, slide.height)
    const um = await salvarDoc(db, actor, {
      jobId: criado.job.id, slides: [comporSlide({ ...slide, camadas: [camada] })],
    })
    expect(um.ok).toBe(true)
    if (!um.ok) return
    expect(um.job.doc.slides).toHaveLength(1)
    expect(um.job.doc.slides[0].slide?.camadas?.[0].id).toBe(camada.id)
  })

  it("redimensionar preserva camadas escaladas e fundo proprio", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const pronto = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)
    const s0 = pronto.job.doc.slides[0].slide!
    const camada = criarCamada("texto", s0.width, s0.height, { texto: "Marca d'agua" })
    const salvo = await salvarDoc(db, actor, {
      jobId: criado.job.id,
      slides: [comporSlide({ ...s0, camadas: [camada], fundoCor: "#112233" }), pronto.job.doc.slides[1].slide!],
    })
    if (!salvo.ok) throw new Error(salvo.message)

    const r = await redimensionarDoc(db, actor, { jobId: criado.job.id, format: "feed-1x1" })
    if (!r.ok) throw new Error(r.message)
    const novo = r.job.doc.slides[0].slide!
    expect(novo.width).toBe(1080)
    expect(novo.height).toBe(1080)
    expect(novo.camadas).toHaveLength(1)
    expect(novo.camadas?.[0].id).toBe(camada.id)
    expect(novo.camadas?.[0].y).toBeLessThan(camada.y)
    expect(novo.fundoCor).toBe("#112233")
    expect(novo.markup).toContain("background:#112233")
    expect(novo.markup).toContain(`data-camada="${camada.id}"`)
    expect(novo.markup).toContain("bc-tpl-capa-lista")

    const relido = await lerDocJob(db, actor, criado.job.id)
    expect(relido?.doc.slides[0].slide?.camadas?.[0].id).toBe(camada.id)
  })

  it("modo zero: copy, uma imagem por slide salva em bytea e media com rota privada", async () => {
    const p = porta({ texto: [COPY_2] })
    const criado = await criarJobEditor(db, actor, base({ mode: "zero", slideCount: 2 }), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const job = criado.job
    expect(job.mode).toBe("zero")
    expect(job.status).toBe("ready")
    expect(job.copy?.slides).toHaveLength(2)
    expect(job.media).toHaveLength(2)
    expect(job.media.every((u) => /^\/api\/estudio\/doc-imagem\/[0-9a-f-]{36}$/.test(u))).toBe(true)
    expect(job.doc.slides.map((s) => s.status)).toEqual(["pronto", "pronto"])
    expect(job.doc.slides[0].imagem).toBe(job.media[0])
    expect(p.imagens).toHaveLength(2)
    expect(p.textos[0]).toContain("Marca: Padaria do Bairro")
    expect(job.caption).toBe("Nesta sexta o pão sai às 6h. Traga o café.")
    expect(await usadasNoMes(db, conta)).toBe(1)

    const id = job.media[0].split("/").pop()!
    const bytes = await lerImagemDoc(db, actor, id)
    expect(bytes?.mime).toBe("image/png")
    expect(urlDaImagem(id)).toBe(job.media[0])
  })

  it("anexos do dono preenchem a mídia sem chamar a porta de imagem", async () => {
    const img = await criarImagemDoc(db, actor, { bytes: pngBytes(), brandKitId: kit })
    if (!img.ok) throw new Error(img.message)
    const p = porta({ texto: [planoDe([capa()])] })
    const criado = await criarJobEditor(db, actor, base({ slideCount: 1, anexos: [img.imagem.url] }), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    expect(criado.job.doc.anexos).toEqual([img.imagem.url])
    const r = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!r.ok) throw new Error(r.message)
    expect(r.job.status).toBe("ready")
    expect(p.imagens).toHaveLength(0)
    expect(r.job.doc.slides[0].campos?.imagem).toBe(img.imagem.url)
    expect(r.job.doc.slides[0].slide?.markup).toContain(img.imagem.url)

    // anexo de outro dono nunca entra no job
    const alheia = await criarImagemDoc(db, outro, { bytes: pngBytes() })
    if (!alheia.ok) throw new Error(alheia.message)
    const p2 = porta({ texto: [planoDe([capa()])] })
    const criado2 = await criarJobEditor(db, actor, base({ slideCount: 1, anexos: [alheia.imagem.url] }), p2.deps)
    if (!criado2.ok) throw new Error(criado2.message)
    expect(criado2.job.doc.anexos).toEqual([])
  })

  it("quatro fotos do dono liberam templates de grade no plano", async () => {
    const urls: string[] = []
    for (let i = 0; i < 4; i++) {
      const img = await criarImagemDoc(db, actor, { bytes: pngBytes(), brandKitId: kit })
      if (!img.ok) throw new Error(img.message)
      urls.push(img.imagem.url)
    }
    const plano = planoDe([{
      number: 1, template: "miolo-grade", fundo: "claro",
      campos: { titulo: "A vitrine de hoje", texto: "Quatro pães, um forno." },
      headline: "A vitrine de hoje", body: "Quatro pães, um forno.", cena: "pães na vitrine",
    }])
    const p = porta({ texto: [plano] })
    const criado = await criarJobEditor(db, actor, base({ slideCount: 1, anexos: urls }), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    expect(criado.job.doc.disponibilidade.imagens).toBe(true)
    const r = await executarSlidesJob(db, actor, criado.job.id, p.deps)
    if (!r.ok) throw new Error(r.message)
    expect(r.job.status).toBe("ready")
    expect(r.job.doc.slides[0].campos?.imagens).toEqual(urls)
    expect(p.imagens).toHaveLength(0)
  })

  it("perguntas, legenda e refino: portas de texto com parser estrito", async () => {
    const perguntas = JSON.stringify({
      perguntas: [
        { id: "publico", pergunta: "Para quem é esta peça?" },
        { id: "oferta", pergunta: "Qual a oferta?" },
        { id: "prova", pergunta: "Que prova você tem?" },
      ],
    })
    const r = await perguntasDeCriacao(db, actor, { brandKitId: kit, format: "feed-4x5", idea: "pão quente" }, porta({ texto: [perguntas] }).deps)
    if (!r.ok) throw new Error(r.message)
    expect(r.perguntas).toHaveLength(3)
    expect(r.perguntas[0].id).toBe("publico")

    const curta = await perguntasDeCriacao(db, actor, { brandKitId: kit, format: "feed-4x5", idea: "p" }, porta({ texto: [perguntas] }).deps)
    expect(!curta.ok && curta.status).toBe(400)

    const ideias = JSON.stringify({ ideias: ["Pão quente às 6h", "Café coado na hora", "Massa de 36 horas"] })
    const surpresa = await sugerirIdeias(db, actor, { brandKitId: kit, format: "feed-4x5" }, porta({ texto: [ideias] }).deps)
    if (!surpresa.ok) throw new Error(surpresa.message)
    expect(surpresa.ideias).toHaveLength(3)
    const surpresaRuim = await sugerirIdeias(db, actor, { brandKitId: kit, format: "feed-4x5" }, porta({ texto: ["não é json"] }).deps)
    expect(!surpresaRuim.ok && surpresaRuim.code).toBe("bad_answer")
    const formatoRuim = await sugerirIdeias(db, actor, { brandKitId: kit, format: "text-fio" }, porta({ texto: [ideias] }).deps)
    expect(!formatoRuim.ok && formatoRuim.status).toBe(400)

    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    const legenda = await gerarLegenda(db, actor, { jobId: criado.job.id }, porta({
      texto: [JSON.stringify({ caption: "Sexta de pão quente.", hashtags: ["Padaria"] })],
    }).deps)
    if (!legenda.ok) throw new Error(legenda.message)
    expect(legenda.caption).toBe("Sexta de pão quente.")
    expect(legenda.hashtags).toEqual(["#Padaria"])

    const refino = await refinarTexto(db, actor, {
      brandKitId: kit, format: "feed-4x5", alvo: "imagem", texto: "pão na mesa",
    }, porta({ texto: [JSON.stringify({ prompt: "Pão artesanal na mesa de madeira, luz da manhã." })] }).deps)
    if (!refino.ok) throw new Error(refino.message)
    expect(refino.prompt).toContain("mesa de madeira")
  })

  it("imagens: recusa tipo inválido e acima de 10 MB; download remoto cai no armazenamento", async () => {
    const svg = await criarImagemDoc(db, actor, { bytes: new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>") })
    expect(!svg.ok && svg.status).toBe(415)

    const enorme = new Uint8Array(LIMITE_IMAGEM_DOC + 1)
    enorme.set(pngBytes().slice(0, 8))
    const grande = await criarImagemDoc(db, actor, { bytes: enorme })
    expect(!grande.ok && grande.status).toBe(413)

    const fakeFetch = (async () => new Response(pngBytes(), { status: 200, headers: { "content-type": "image/png" } })) as unknown as typeof fetch
    const baixada = await baixarImagemParaDoc(db, actor, "https://cdn.exemplo/arte.png", kit, fakeFetch)
    if (!baixada.ok) throw new Error(baixada.message)
    expect(baixada.imagem.mime).toBe("image/png")
    expect(baixada.imagem.width).toBe(1)
    const lida = await lerImagemDoc(db, actor, baixada.imagem.id)
    expect(lida?.bytes.length).toBe(pngBytes().length)

    const falha = await baixarImagemParaDoc(db, actor, "https://cdn.exemplo/x.png", kit,
      (async () => new Response("no", { status: 500 })) as unknown as typeof fetch)
    expect(!falha.ok && falha.code).toBe("image_fetch")

    const data = await baixarImagemParaDoc(db, actor, DATA_PNG, kit)
    expect(data.ok).toBe(true)
  })

  it("job de outro dono é invisível", async () => {
    const p = porta({ texto: [PLANO_2] })
    const criado = await criarJobEditor(db, actor, base(), p.deps)
    if (!criado.ok) throw new Error(criado.message)
    expect(await lerDocJob(db, outro, criado.job.id)).toBeNull()
    expect(await listarJobsEditor(db, outro, kit)).toEqual([])
    const r = await executarSlidesJob(db, outro, criado.job.id, p.deps)
    expect(!r.ok && r.status).toBe(404)
  })
})
