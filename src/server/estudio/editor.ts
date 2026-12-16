// The post editor server: opening a generation job in either mode, planning, drawing slides,
// reviewing, editing with the AI chat, saving a document snapshot and resizing.
//
// The monthly ceiling is the one the piece flow already uses: `abrirJob` debits one piece in
// the INSERT that counts the month. Everything after that — slides, reviews, AI edits of a
// piece that already exists — reuses the row and never spends a second piece.
//
// Every state transition is a conditional UPDATE (claim) written to the row, so two tabs
// racing get one runner and one 409, and a crash leaves a claim that expires after two
// minutes. Slides are written back one by one: a crash halfway through is resumed by calling
// the same function again.

import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import {
  formatoPorId, geraImagem, marcaView, umaPeca,
  type Copy, type Formato, type Marca,
} from "@/lib/brand-contract"
import { lerCampos, fundoPermitido } from "@/lib/estudio/doc/campos"
import {
  comporSlide, lerCamadas, lerFundoCor, lerFundoImagem, redimensionarCamadas,
} from "@/lib/estudio/doc/camadas"
import { docParaJson, LADO_MAX, montarDoc } from "@/lib/estudio/doc/render"
import { sanitizarCss, sanitizarMarkup } from "@/lib/estudio/doc/sanitizar"
import { templatePorId } from "@/lib/estudio/doc/templates"
import { temaDaMarca, type Tema } from "@/lib/estudio/doc/tema"
import { FUNDOS, type Campos, type DocSlideJson, type Fundo, type TemplateId } from "@/lib/estudio/doc/tipos"
import {
  DISPONIBILIDADE_PADRAO, contratoDaMarca, historicoCurto, lerCopyZero, lerEdicao, lerIdeias, lerLegenda, lerPerguntas,
  marcaComEstilo, lerPlano, lerRefino, lerRevisao, pedidoArteZero, pedidoChat, pedidoCopyZero,
  pedidoIdeias, pedidoLegenda, pedidoPerguntas, pedidoPlano, pedidoRefino, pedidoRevisao,
  type ChatInput, type Confirmados, type Disponibilidade, type PlanoPost, type PlanoSlide,
  type RespostaBriefing, type RespostaEdicao, type RespostaRefino,
} from "@/lib/estudio/prompts"
import { abrirJob, kitDaMarca, restantes, type EstudioError, type ModoJob, type QualidadeJob } from "./jobs"
import { MAX_LEGENDA, lerHashtagsTexto } from "@/lib/estudio/editor"
import { baixarImagemParaDoc, urlDaImagem } from "./imagens"
import { portas as portasReais, verImagem, type PortaVisao, type Portas } from "./portas"

export type DepsEditor = { portas: Portas; visao?: PortaVisao }
const depsPadrao = (): DepsEditor => ({ portas: portasReais(), visao: verImagem })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UUID_DOC_IMAGEM = /^\/api\/estudio\/doc-imagem\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

export type FaseStatus = "pendente" | "gerando" | "pronto" | "falhou"
export type FaseInfo = { status: FaseStatus; erro?: string }

export type SlideDoc = {
  number: number
  status: FaseStatus
  template?: TemplateId
  fundo?: Fundo
  campos?: Campos
  headline?: string
  body?: string
  cta?: string
  cena?: string
  slide?: DocSlideJson
  /** Zero mode: private route URL of the drawn image. */
  imagem?: string
  erro?: string
  avisos?: string[]
}

export type DocEstado = {
  modo: ModoJob
  plano: PlanoPost | null
  slides: SlideDoc[]
  fases: { plano: FaseInfo; slides: FaseInfo; revisao: FaseInfo }
  falhas: string[]
  warnings: string[]
  disponibilidade: Disponibilidade
  confirmados: Confirmados
  briefing: RespostaBriefing[]
  anexos: string[]
  estiloId: string | null
}

export type JobDocView = {
  id: string
  status: string
  format: string
  idea: string
  slide_count: number
  mode: ModoJob
  quality: QualidadeJob
  doc: DocEstado
  copy: Copy | null
  media: string[]
  caption: string | null
  hashtags: string[]
  warnings: string[]
  error: string | null
  brand_kit_id: string
  ig_account_id: string
  post_id: string | null
  restantes: number
}

type JobLinha = {
  id: string
  status: string
  format: string
  idea: string
  slide_count: number
  mode: ModoJob
  quality: QualidadeJob
  doc: unknown
  copy: unknown
  media: unknown
  caption: string | null
  hashtags: unknown
  warnings: unknown
  error: string | null
  brand_kit_id: string
  ig_account_id: string
  post_id: string | null
}

const ROW_JOB = `id, status, format, idea, slide_count, mode, quality, doc, copy, media,
  caption, hashtags, warnings, error, brand_kit_id, ig_account_id, post_id`

const comoObjeto = (v: unknown): Record<string, unknown> => {
  if (typeof v === "string") {
    try {
      const p: unknown = JSON.parse(v)
      return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

const listaStrings = (v: unknown, max: number): string[] => {
  let bruto: unknown = v
  if (typeof bruto === "string") {
    try { bruto = JSON.parse(bruto) } catch { bruto = [] }
  }
  return Array.isArray(bruto)
    ? bruto.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, max)
    : []
}

const STATUS_FASE: readonly FaseStatus[] = ["pendente", "gerando", "pronto", "falhou"]
const lerFase = (v: unknown): FaseInfo => {
  const o = comoObjeto(v)
  const status = (STATUS_FASE as readonly string[]).includes(String(o.status)) ? (o.status as FaseStatus) : "pendente"
  const erro = typeof o.erro === "string" ? o.erro.slice(0, 300) : undefined
  return { status, ...(erro ? { erro } : {}) }
}
const lerFundo = (v: unknown): Fundo | undefined =>
  typeof v === "string" && (FUNDOS as readonly string[]).includes(v) ? (v as Fundo) : undefined

export function docInicial(modo: ModoJob, slides: number): DocEstado {
  return {
    modo,
    plano: null,
    slides: Array.from({ length: slides }, (_, i) => ({ number: i + 1, status: "pendente" as FaseStatus })),
    fases: { plano: { status: "pendente" }, slides: { status: "pendente" }, revisao: { status: "pendente" } },
    falhas: [],
    warnings: [],
    disponibilidade: { ...DISPONIBILIDADE_PADRAO },
    confirmados: {},
    briefing: [],
    anexos: [],
    estiloId: null,
  }
}

export function lerDocEstado(v: unknown, fallbackSlides = 1): DocEstado {
  const o = comoObjeto(v)
  const modo: ModoJob = o.modo === "editavel" ? "editavel" : "zero"
  const base = docInicial(modo, Math.max(1, Math.min(10, Math.round(Number(fallbackSlides) || 1))))
  const fases = comoObjeto(o.fases)
  const dispBruta = comoObjeto(o.disponibilidade)
  const slides: SlideDoc[] = Array.isArray(o.slides)
    ? o.slides.slice(0, 10).map((item, i) => {
        const s = comoObjeto(item)
        const status = (STATUS_FASE as readonly string[]).includes(String(s.status)) ? (s.status as FaseStatus) : "pendente"
        const tpl = typeof s.template === "string" && templatePorId(s.template) ? (s.template as TemplateId) : undefined
        const fundo = lerFundo(s.fundo)
        const campos = s.campos ? lerCampos(s.campos) : undefined
        const slide = s.slide && typeof s.slide === "object" ? (s.slide as DocSlideJson) : undefined
        return {
          number: Math.round(Number(s.number)) || i + 1,
          status,
          ...(tpl ? { template: tpl } : {}),
          ...(fundo ? { fundo } : {}),
          ...(campos ? { campos } : {}),
          ...(typeof s.headline === "string" ? { headline: s.headline.slice(0, 300) } : {}),
          ...(typeof s.body === "string" ? { body: s.body.slice(0, 600) } : {}),
          ...(typeof s.cta === "string" ? { cta: s.cta.slice(0, 80) } : {}),
          ...(typeof s.cena === "string" ? { cena: s.cena.slice(0, 400) } : {}),
          ...(slide ? { slide } : {}),
          ...(typeof s.imagem === "string" && s.imagem ? { imagem: s.imagem.slice(0, 600) } : {}),
          ...(typeof s.erro === "string" && s.erro ? { erro: s.erro.slice(0, 300) } : {}),
          ...(Array.isArray(s.avisos) ? { avisos: listaStrings(s.avisos, 6) } : {}),
        } satisfies SlideDoc
      })
    : base.slides
  const confirmados: Confirmados = {}
  const c = comoObjeto(o.confirmados)
  const cCampos = lerCampos({ numeros: c.numeros, depoimentos: c.depoimentos })
  if (cCampos.numeros?.length) confirmados.numeros = cCampos.numeros
  if (cCampos.depoimentos?.length) confirmados.depoimentos = cCampos.depoimentos
  const briefing: RespostaBriefing[] = Array.isArray(o.briefing)
    ? o.briefing.slice(0, 5).map((b) => {
        const x = comoObjeto(b)
        return { pergunta: String(x.pergunta ?? "").slice(0, 200), resposta: String(x.resposta ?? "").slice(0, 400) }
      }).filter((b) => b.pergunta && b.resposta)
    : []
  return {
    modo,
    plano: o.plano && typeof o.plano === "object" ? (o.plano as PlanoPost) : null,
    slides: slides.length ? slides : base.slides,
    fases: { plano: lerFase(fases.plano), slides: lerFase(fases.slides), revisao: lerFase(fases.revisao) },
    falhas: listaStrings(o.falhas, 20),
    warnings: listaStrings(o.warnings, 20),
    disponibilidade: {
      imagem: typeof dispBruta.imagem === "boolean" ? dispBruta.imagem : true,
      imagens: dispBruta.imagens === true,
      numeros: dispBruta.numeros === true,
      depoimentos: dispBruta.depoimentos === true,
    },
    confirmados,
    briefing,
    anexos: Array.isArray(o.anexos)
      ? o.anexos.filter((x): x is string => typeof x === "string" && UUID_DOC_IMAGEM.test(x)).slice(0, 12)
      : [],
    estiloId: typeof o.estiloId === "string" && UUID.test(o.estiloId) ? o.estiloId : null,
  }
}

const view = async (
  db: Db, actor: Actor, r: JobLinha, status: string = r.status, docBruto: unknown = r.doc,
  caption: string | null = r.caption, hashtags: unknown = r.hashtags, copyBruto: unknown = r.copy,
  mediaBruto: unknown = r.media, erro: string | null = r.error,
): Promise<JobDocView> => {
  const doc = lerDocEstado(docBruto, Number(r.slide_count))
  const hashtagsLimpa = Array.isArray(hashtags) ? (hashtags as string[]) : listaStrings(hashtags, 8)
  return {
    id: r.id,
    status,
    format: r.format,
    idea: r.idea,
    slide_count: Number(r.slide_count),
    mode: r.mode === "editavel" ? "editavel" : "zero",
    quality: r.quality === "pro" ? "pro" : "fast",
    doc,
    copy: (copyBruto as Copy | null) ?? null,
    media: listaStrings(mediaBruto, 10),
    caption,
    hashtags: hashtagsLimpa,
    warnings: doc.warnings,
    error: erro,
    brand_kit_id: r.brand_kit_id,
    ig_account_id: r.ig_account_id,
    post_id: r.post_id,
    restantes: await restantes(db, r.ig_account_id),
  }
}

async function lerLinha(db: Db, actor: Actor, jobId: string): Promise<JobLinha | null> {
  const [linha] = await db.query<JobLinha>(
    `select ${ROW_JOB} from generation_jobs where id = $1 and user_id = $2`,
    [jobId, actor.userId],
  )
  return linha ?? null
}

export async function lerDocJob(db: Db, actor: Actor, jobId: string): Promise<JobDocView | null> {
  const id = String(jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return null
  const linha = await lerLinha(db, actor, id)
  return linha ? view(db, actor, linha) : null
}

/** The owner's jobs in the editor, newest first. */
export async function listarJobsEditor(db: Db, actor: Actor, brandKitId: string, limite = 20): Promise<JobDocView[]> {
  const kitId = String(brandKitId ?? "").slice(0, 40)
  if (!UUID.test(kitId)) return []
  const linhas = await db.query<JobLinha>(
    `select ${ROW_JOB} from generation_jobs
      where user_id = $1 and brand_kit_id = $2
      order by created_at desc limit $3`,
    [actor.userId, kitId, Math.min(50, Math.max(1, Math.round(limite)))],
  )
  const saida: JobDocView[] = []
  for (const l of linhas) saida.push(await view(db, actor, l))
  return saida
}

type Contexto = {
  kitId: string
  marca: Marca
  tema: Tema
  marcaRender: { nome: string; logoUrl: string | null }
  formato: Formato
}

async function contexto(db: Db, actor: Actor, job: JobLinha): Promise<Contexto | null> {
  const kit = await kitDaMarca(db, actor, job.brand_kit_id)
  if (!kit) return null
  const formato = formatoPorId(job.format)
  if (!formato) return null
  const [logo] = await db.query<{ logo_id: string | null }>(
    `select logo_id from brand_kits where id = $1 and user_id = $2`,
    [kit.id, actor.userId],
  )
  const logoUrl = logo?.logo_id ? `/api/estudio/logo/${logo.logo_id}` : null
  let marca = marcaView(kit)
  const estiloId = lerDocEstado(job.doc, Number(job.slide_count)).estiloId
  if (estiloId) {
    const [estilo] = await db.query<{
      name: string; colors: unknown; visual_style: string | null; visual_description: string | null; design_directives: unknown
    }>(
      `select name, colors, visual_style, visual_description, design_directives
         from brand_styles where id = $1 and brand_kit_id = $2`,
      [estiloId, kit.id],
    )
    if (estilo) {
      const cores = comoObjeto(estilo.colors)
      marca = marcaComEstilo(marca, {
        name: estilo.name,
        colors: cores as Partial<Marca["colors"]>,
        visual_style: estilo.visual_style,
        visual_description: estilo.visual_description,
        design_directives: listaStrings(estilo.design_directives, 8),
      })
    }
  }
  return { kitId: kit.id, marca, tema: temaDaMarca(marca), marcaRender: { nome: kit.name, logoUrl }, formato }
}

async function gravarDoc(db: Db, actor: Actor, jobId: string, doc: DocEstado): Promise<void> {
  await db.query(
    `update generation_jobs set doc = $3, warnings = $4 where id = $1 and user_id = $2`,
    [jobId, actor.userId, JSON.stringify(doc), JSON.stringify(doc.warnings)],
  )
}

const erro = (status: number, code: string, message: string): EstudioError => ({ ok: false, status, code, message })

const agendarErro = (e: unknown): string => {
  const texto = e instanceof Error ? e.message : String(e)
  return texto.slice(0, 300) || "erro desconhecido"
}

// ---------------------------------------------------------------------------------------------
// Creation questions (cheap text call, no job, no ceiling)
// ---------------------------------------------------------------------------------------------

export async function perguntasDeCriacao(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; format: string; idea: string },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; perguntas: { id: string; pergunta: string; dica?: string }[] } | EstudioError> {
  const ideia = String(input.idea ?? "").trim().slice(0, 600)
  if (ideia.length < 3) return erro(400, "idea_required", "write the idea")
  const formato = formatoPorId(String(input.format ?? ""))
  if (!formato) return erro(400, "bad_format", "format not supported")
  const kit = await kitDaMarca(db, actor, String(input.brandKitId ?? "").slice(0, 40))
  if (!kit) return erro(404, "not_found", "brand not found")
  try {
    const resposta = await deps.portas.texto(pedidoPerguntas(marcaView(kit), formato, ideia))
    const perguntas = lerPerguntas(resposta)
    if (!perguntas) return erro(502, "bad_answer", "the model did not answer in the expected shape")
    return { ok: true, perguntas }
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
}

// ---------------------------------------------------------------------------------------------
// "Surpreenda-me": three short briefs (cheap text call, no job, no ceiling)
// ---------------------------------------------------------------------------------------------

export async function sugerirIdeias(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; format: string },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; ideias: string[] } | EstudioError> {
  const formato = formatoPorId(String(input.format ?? ""))
  if (!formato || !geraImagem(formato)) return erro(400, "bad_format", "format not supported")
  const kit = await kitDaMarca(db, actor, String(input.brandKitId ?? "").slice(0, 40))
  if (!kit) return erro(404, "not_found", "brand not found")
  try {
    const resposta = await deps.portas.texto(pedidoIdeias(marcaView(kit), formato))
    const ideias = lerIdeias(resposta)
    if (!ideias) return erro(502, "bad_answer", "the model did not answer in the expected shape")
    return { ok: true, ideias }
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
}

// ---------------------------------------------------------------------------------------------
// Opening a job: one piece from the ceiling, then the mode's first step
// ---------------------------------------------------------------------------------------------

export type CriarJobEditorInput = {
  accountId: string
  brandKitId: string
  format: string
  idea: string
  slideCount: number
  mode?: ModoJob
  quality?: QualidadeJob
  briefing?: unknown
  confirmados?: unknown
  anexos?: unknown
  estiloId?: unknown
}

function lerBriefing(v: unknown): RespostaBriefing[] {
  if (!Array.isArray(v)) return []
  const saida: RespostaBriefing[] = []
  for (const item of v.slice(0, 5)) {
    if (!item || typeof item !== "object") continue
    const b = item as Record<string, unknown>
    const pergunta = typeof b.pergunta === "string" ? b.pergunta.trim().slice(0, 200) : ""
    const resposta = typeof b.resposta === "string" ? b.resposta.trim().slice(0, 400) : ""
    if (pergunta && resposta) saida.push({ pergunta, resposta })
  }
  return saida
}

async function anexosValidos(db: Db, actor: Actor, v: unknown): Promise<string[]> {
  if (!Array.isArray(v)) return []
  const ids: string[] = []
  for (const item of v.slice(0, 12)) {
    const m = typeof item === "string" ? UUID_DOC_IMAGEM.exec(item.trim()) : null
    if (m) ids.push(m[1])
  }
  if (!ids.length) return []
  const linhas = await db.query<{ id: string }>(
    `select id from estudio_doc_imagens where id = any($1::uuid[]) and user_id = $2`,
    [ids, actor.userId],
  )
  const existentes = new Set(linhas.map((l) => l.id))
  return [...new Set(ids)].filter((id) => existentes.has(id)).map(urlDaImagem).slice(0, 12)
}

export async function criarJobEditor(
  db: Db,
  actor: Actor,
  input: CriarJobEditorInput,
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const formato = formatoPorId(String(input.format ?? ""))
  if (!formato) return erro(400, "bad_format", "format not supported")
  const slides = Math.min(10, Math.max(1, Math.round(Number(input.slideCount) || 1)))
  if (slides > 1 && umaPeca(formato)) return erro(400, "bad_slides", "this format holds one slide")
  if (!geraImagem(formato)) return erro(400, "bad_format", "use the piece flow")

  const modo: ModoJob = input.mode === "editavel" ? "editavel" : "zero"
  const qualidade: QualidadeJob = input.quality === "pro" ? "pro" : "fast"

  const aberto = await abrirJob(db, actor, {
    accountId: input.accountId, brandKitId: input.brandKitId, format: formato.id,
    idea: input.idea, slideCount: slides, mode: modo, quality: qualidade,
  })
  if (!aberto.ok) return aberto
  const jobId = aberto.aberto.jobId

  const briefing = lerBriefing(input.briefing)
  const camposConfirmados = lerCampos(input.confirmados)
  const confirmados: Confirmados = {
    ...(camposConfirmados.numeros?.length ? { numeros: camposConfirmados.numeros } : {}),
    ...(camposConfirmados.depoimentos?.length ? { depoimentos: camposConfirmados.depoimentos } : {}),
  }
  const anexos = await anexosValidos(db, actor, input.anexos)
  let estiloId: string | null = null
  if (typeof input.estiloId === "string" && UUID.test(input.estiloId)) {
    const [estilo] = await db.query<{ id: string }>(
      `select id from brand_styles where id = $1 and brand_kit_id = $2`,
      [input.estiloId, aberto.aberto.marca.id],
    )
    estiloId = estilo?.id ?? null
  }
  const disponibilidade: Disponibilidade = {
    imagem: true,
    imagens: anexos.length >= 4,
    numeros: Boolean(confirmados.numeros?.length),
    depoimentos: Boolean(confirmados.depoimentos?.length),
  }
  const doc: DocEstado = {
    ...docInicial(modo, slides),
    disponibilidade,
    confirmados,
    briefing,
    anexos,
    estiloId,
  }
  await gravarDoc(db, actor, jobId, doc)

  if (modo === "editavel") return planejarJob(db, actor, jobId, deps)
  return executarZero(db, actor, jobId, deps)
}

// ---------------------------------------------------------------------------------------------
// Editable mode: plan
// ---------------------------------------------------------------------------------------------

async function marcarFalhaPlano(db: Db, actor: Actor, jobId: string, mensagem: string): Promise<void> {
  const linha = await lerLinha(db, actor, jobId)
  if (!linha) return
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  doc.fases.plano = { status: "falhou", erro: mensagem }
  doc.falhas = [...new Set([...doc.falhas, mensagem])].slice(-20)
  await gravarDoc(db, actor, jobId, doc)
  await db.query(
    `update generation_jobs set status = 'failed', error = $3 where id = $1 and user_id = $2`,
    [jobId, actor.userId, mensagem],
  )
}

export async function planejarJob(
  db: Db,
  actor: Actor,
  jobId: string,
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const id = String(jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  if (linha.mode !== "editavel") return erro(400, "bad_mode", "job is not editable")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  if (doc.plano) return { ok: true, job: await view(db, actor, linha) }

  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")

  const claim = await db.query<{ id: string }>(
    `update generation_jobs set status = 'queued', error = null,
       doc = jsonb_set(doc, '{fases,plano}', '{"status":"gerando"}'::jsonb)
     where id = $1 and user_id = $2 and mode = 'editavel'
       and (doc -> 'plano' is null or doc -> 'plano' = 'null'::jsonb)
       and (coalesce(doc -> 'fases' -> 'plano' ->> 'status', 'pendente') <> 'gerando'
            or updated_at < now() - interval '2 minutes')
     returning id`,
    [id, actor.userId],
  )
  if (!claim.length) {
    const atual = await lerDocJob(db, actor, id)
    if (atual?.doc.plano) return { ok: true, job: atual }
    return erro(409, "plan_running", "the plan is already being written")
  }

  let pedido = ""
  let texto = ""
  try {
    pedido = pedidoPlano(ctx.marca, ctx.formato, {
      ideia: linha.idea,
      slides: Math.max(1, Number(linha.slide_count) || 1),
      disponibilidade: doc.disponibilidade,
      confirmados: doc.confirmados,
      briefing: doc.briefing,
      fotos: doc.anexos.length,
    })
    texto = await deps.portas.texto(pedido)
  } catch (e) {
    const mensagem = agendarErro(e)
    await marcarFalhaPlano(db, actor, id, mensagem)
    return erro(502, "door_failed", mensagem)
  }

  const plano = lerPlano(texto, {
    slides: Math.max(1, Number(linha.slide_count) || 1),
    disponibilidade: doc.disponibilidade,
    confirmados: doc.confirmados,
  })
  if (!plano) {
    const mensagem = "the model did not answer in the expected shape"
    await marcarFalhaPlano(db, actor, id, mensagem)
    return erro(502, "bad_answer", mensagem)
  }

  const atualizado: DocEstado = {
    ...doc,
    plano,
    slides: plano.slides.map((s) => ({
      number: s.number,
      status: "pendente",
      template: s.template,
      fundo: s.fundo,
      campos: s.campos,
      headline: s.headline,
      body: s.body,
      ...(s.cta ? { cta: s.cta } : {}),
      ...(s.cena ? { cena: s.cena } : {}),
    })),
    fases: { ...doc.fases, plano: { status: "pronto" } },
    falhas: [],
  }
  await db.query(
    `update generation_jobs set status = 'copy', prompt = $3, caption = $4, hashtags = $5, error = null
      where id = $1 and user_id = $2`,
    [id, actor.userId, pedido.slice(0, 20_000), plano.caption, plano.hashtags],
  )
  await gravarDoc(db, actor, id, atualizado)
  return { ok: true, job: await lerDocJob(db, actor, id) as JobDocView }
}

// ---------------------------------------------------------------------------------------------
// Editable mode: slides (one call each, media resolved per template)
// ---------------------------------------------------------------------------------------------

type MidiaCtx = {
  db: Db
  actor: Actor
  kitId: string
  marca: Marca
  formato: Formato
  anexos: string[]
  total: number
  deps: DepsEditor
}

async function resolverMidia(campos: Campos, plano: PlanoSlide, ctx: MidiaCtx): Promise<Campos> {
  const tpl = templatePorId(plano.template)
  if (!tpl || !tpl.ativos.length) return campos
  const ativo = tpl.ativos[0]
  const max = Math.max(1, ativo.max)
  // A template can declare its image slot optional (min 0): in that case no photo means no call.
  const min = Math.max(0, ativo.min)
  const escolhidas: string[] = []

  if (ctx.anexos.length) {
    if (max === 1) escolhidas.push(ctx.anexos[(plano.number - 1) % ctx.anexos.length])
    else if (ctx.anexos.length >= min) escolhidas.push(...ctx.anexos.slice(0, max))
  }

  if (escolhidas.length < min) {
    const cena = (plano.cena || `${plano.headline}. ${plano.body}`).trim().slice(0, 400)
    const necessarias = min - escolhidas.length
    for (let k = 0; k < necessarias; k++) {
      const url = await ctx.deps.portas.imagem(pedidoArteZero(ctx.marca, ctx.formato, cena, plano.number, ctx.total))
      const salva = await baixarImagemParaDoc(ctx.db, ctx.actor, url, ctx.kitId)
      if (!salva.ok) {
        throw new Error(salva.code === "too_large" ? "a imagem gerada passou de 10 MB" : "falha ao salvar a imagem gerada")
      }
      escolhidas.push(salva.imagem.url)
    }
  }

  const limpo: Campos = { ...campos }
  delete limpo.imagem
  delete limpo.imagens
  if (!escolhidas.length) return limpo
  if (max === 1) return { ...limpo, imagem: escolhidas[0] }
  return { ...limpo, imagens: escolhidas.slice(0, max) }
}

async function montarSlide(
  plano: PlanoSlide,
  ctx: MidiaCtx,
  tema: Tema,
  marcaRender: { nome: string; logoUrl: string | null },
): Promise<{ campos: Campos; fundo: Fundo; docSlide: DocSlideJson }> {
  const base: Campos = { ...(plano.campos ?? {}) }
  const campos = await resolverMidia(base, plano, ctx)
  const tpl = templatePorId(plano.template)
  if (!tpl) throw new Error(`template desconhecido: ${plano.template}`)
  const fundo = fundoPermitido(plano.fundo ?? campos.fundo, tpl.fundos)
  const montado = montarDoc({
    template: plano.template,
    campos: { ...campos, fundo },
    width: ctx.formato.width,
    height: ctx.formato.height,
    tema,
    marca: marcaRender,
    fundo,
  })
  if (!montado) throw new Error("o template recusou os campos deste slide")
  return { campos: montado.campos, fundo: montado.fundo, docSlide: docParaJson(montado) }
}

function planoDoIndice(doc: DocEstado, idx: number): PlanoSlide {
  const plano = doc.plano?.slides[idx]
  if (plano) return plano
  const s = doc.slides[idx]
  if (!s || !s.template) throw new Error("slide sem plano")
  return {
    number: s.number,
    template: s.template,
    fundo: s.fundo ?? "claro",
    campos: s.campos ?? {},
    headline: s.headline ?? "",
    body: s.body ?? "",
    ...(s.cta ? { cta: s.cta } : {}),
    ...(s.cena ? { cena: s.cena } : {}),
  }
}

export async function executarSlidesJob(
  db: Db,
  actor: Actor,
  jobId: string,
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const id = String(jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  if (linha.mode !== "editavel") return erro(400, "bad_mode", "job is not editable")
  const docInicialLido = lerDocEstado(linha.doc, Number(linha.slide_count))
  if (!docInicialLido.plano) return erro(409, "plan_required", "the job has no plan yet")
  const todosProntos = docInicialLido.slides.length > 0 && docInicialLido.slides.every((s) => s.status === "pronto")
  if (todosProntos && linha.status === "ready") return { ok: true, job: await view(db, actor, linha) }

  const claim = await db.query<{ id: string }>(
    `update generation_jobs set status = 'art', error = null
      where id = $1 and user_id = $2 and mode = 'editavel' and doc -> 'plano' is not null
        and (status in ('copy', 'failed') or (status = 'art' and updated_at < now() - interval '2 minutes'))
      returning id`,
    [id, actor.userId],
  )
  if (!claim.length) return erro(409, "slides_running", "the slides are already being drawn")

  const ctxBase = await contexto(db, actor, linha)
  if (!ctxBase) {
    await db.query(`update generation_jobs set status = 'failed', error = $3 where id = $1 and user_id = $2`, [id, actor.userId, "brand not found"])
    return erro(404, "not_found", "brand not found")
  }
  const doc = docInicialLido
  const total = doc.slides.length
  const midiaCtx: MidiaCtx = {
    db, actor, kitId: ctxBase.kitId, marca: ctxBase.marca, formato: ctxBase.formato,
    anexos: doc.anexos, total, deps,
  }

  for (let i = 0; i < total; i++) {
    if (doc.slides[i].status === "pronto" && doc.slides[i].slide) continue
    doc.slides[i] = { ...doc.slides[i], status: "gerando", erro: undefined }
    await gravarDoc(db, actor, id, doc)
    try {
      const plano = planoDoIndice(doc, i)
      const montado = await montarSlide(plano, midiaCtx, ctxBase.tema, ctxBase.marcaRender)
      doc.slides[i] = {
        ...doc.slides[i],
        status: "pronto",
        template: plano.template,
        fundo: montado.fundo,
        campos: montado.campos,
        slide: montado.docSlide,
        erro: undefined,
      }
    } catch (e) {
      const mensagem = agendarErro(e)
      doc.slides[i] = { ...doc.slides[i], status: "falhou", erro: mensagem }
    }
    doc.falhas = doc.slides
      .filter((s) => s.status === "falhou")
      .map((s) => `slide ${s.number}: ${s.erro ?? "falhou"}`)
    await gravarDoc(db, actor, id, doc)
  }

  const prontos = doc.slides.filter((s) => s.status === "pronto").length
  const statusFinal = prontos === total ? "ready" : prontos > 0 ? "copy" : "failed"
  doc.fases.slides = prontos === total ? { status: "pronto" } : { status: "falhou", erro: doc.falhas[0] ?? "slides pendentes" }
  doc.falhas = doc.slides
    .filter((s) => s.status === "falhou")
    .map((s) => `slide ${s.number}: ${s.erro ?? "falhou"}`)
  await gravarDoc(db, actor, id, doc)
  await db.query(
    `update generation_jobs set status = $3, error = $4 where id = $1 and user_id = $2`,
    [id, actor.userId, statusFinal, prontos === total ? null : doc.falhas[0] ?? "slides pendentes"],
  )
  return { ok: true, job: await lerDocJob(db, actor, id) as JobDocView }
}

// ---------------------------------------------------------------------------------------------
// Review and AI edit
// ---------------------------------------------------------------------------------------------

function jpegDataUrlValida(v: unknown): string | null {
  if (typeof v !== "string") return null
  const s = v.trim()
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return null
  if (s.length > 12_000_000) return null
  return s
}

export type RevisaoResultado = {
  ok: boolean
  warnings: string[]
  aplicado: boolean
}

export async function revisarSlide(
  db: Db,
  actor: Actor,
  input: { jobId: string; slide: number; imagemDataUrl?: string },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView; revisao: RevisaoResultado } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  const idx = Math.round(Number(input.slide)) - 1
  if (!Number.isInteger(idx) || idx < 0 || idx >= doc.slides.length) return erro(400, "bad_slide", "slide out of range")
  const alvo = doc.slides[idx]
  if (alvo.status !== "pronto" || !alvo.slide) return erro(409, "not_ready", "the slide is not drawn yet")
  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")

  const plano = planoDoIndice(doc, idx)
  const pedido = pedidoRevisao(ctx.marca, ctx.formato, {
    slide: plano, total: doc.slides.length, markup: alvo.slide.markup, css: alvo.slide.css, avisos: alvo.avisos,
  })
  const imagem = jpegDataUrlValida(input.imagemDataUrl)
  let texto = ""
  try {
    texto = imagem && deps.visao ? await deps.visao(imagem, pedido) : await deps.portas.texto(pedido)
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  const revisao = lerRevisao(texto)
  if (!revisao) return erro(502, "bad_answer", "the model did not answer in the expected shape")

  let aplicado = false
  let slideAtualizado = alvo.slide
  if (revisao.html && revisao.css) {
    slideAtualizado = { ...alvo.slide, markup: revisao.html, css: revisao.css }
    aplicado = true
  }
  doc.slides[idx] = {
    ...alvo,
    slide: slideAtualizado,
    avisos: revisao.warnings.slice(0, 6),
  }
  doc.warnings = [...new Set([...doc.warnings, ...revisao.warnings])].slice(-20)
  doc.fases.revisao = revisao.warnings.length && !aplicado ? { status: "falhou", erro: revisao.warnings[0] } : { status: "pronto" }
  await gravarDoc(db, actor, id, doc)
  return {
    ok: true,
    job: await lerDocJob(db, actor, id) as JobDocView,
    revisao: { ok: revisao.ok, warnings: revisao.warnings, aplicado },
  }
}

export async function editarComIA(
  db: Db,
  actor: Actor,
  input: {
    jobId: string
    slide: number
    instrucao: string
    selecao?: string
    historico?: unknown
  },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView; edicao: RespostaEdicao & { slide: number } } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const instrucao = String(input.instrucao ?? "").trim().slice(0, 600)
  if (instrucao.length < 2) return erro(400, "instruction_required", "write the instruction")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  const idx = Math.round(Number(input.slide)) - 1
  if (!Number.isInteger(idx) || idx < 0 || idx >= doc.slides.length) return erro(400, "bad_slide", "slide out of range")
  const alvo = doc.slides[idx]
  if (alvo.status !== "pronto" || !alvo.slide) return erro(409, "not_ready", "the slide is not drawn yet")
  const selecao = typeof input.selecao === "string" && input.selecao.trim() ? input.selecao.trim().slice(0, 8000) : undefined
  if (selecao && !alvo.slide.markup.includes(selecao)) {
    return erro(400, "selection_not_found", "the selected layer is not in this slide")
  }
  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")

  const chat: ChatInput = {
    markup: alvo.slide.markup,
    css: alvo.slide.css,
    selecao,
    instrucao,
    historico: historicoCurto(input.historico),
  }
  let texto = ""
  try {
    texto = await deps.portas.texto(pedidoChat(ctx.marca, ctx.formato, chat))
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  const edicao = lerEdicao(texto)
  if (!edicao) return erro(502, "bad_answer", "the model did not answer in the expected shape")

  let novoMarkup = edicao.html
  if (selecao && !edicao.html.includes('id="slide"')) {
    const pos = alvo.slide.markup.indexOf(selecao)
    novoMarkup = sanitizarMarkup(alvo.slide.markup.slice(0, pos) + edicao.html + alvo.slide.markup.slice(pos + selecao.length))
    if (!novoMarkup || !novoMarkup.includes('id="slide"')) {
      return erro(502, "bad_answer", "the edited layer broke the slide markup")
    }
  }
  const novoCss = sanitizarCss(edicao.css)
  if (!novoMarkup || !novoCss) return erro(502, "bad_answer", "the answer did not pass the sanitizer")

  doc.slides[idx] = {
    ...alvo,
    slide: { ...alvo.slide, markup: novoMarkup, css: novoCss },
  }
  await gravarDoc(db, actor, id, doc)
  return {
    ok: true,
    job: await lerDocJob(db, actor, id) as JobDocView,
    edicao: { html: novoMarkup, css: novoCss, resposta: edicao.resposta, slide: idx + 1 },
  }
}

// ---------------------------------------------------------------------------------------------
// Saving the document snapshot and resizing
// ---------------------------------------------------------------------------------------------

function lerSlideSalvo(v: unknown): DocSlideJson | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const s = v as Record<string, unknown>
  const width = Math.round(Number(s.width))
  const height = Math.round(Number(s.height))
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 120 || height < 120 || width > 6000 || height > 6000) return null
  const markup = sanitizarMarkup(typeof s.markup === "string" ? s.markup : "")
  const css = sanitizarCss(typeof s.css === "string" ? s.css : "")
  if (!markup || !css) return null
  const sharedCss = typeof s.sharedCss === "string" ? sanitizarCss(s.sharedCss) : ""
  const tpl = typeof s.id === "string" && templatePorId(s.id) ? (s.id as TemplateId) : undefined
  const fundo = lerFundo(s.fundo)
  const campos = s.campos ? lerCampos(s.campos) : undefined
  const fonts = Array.isArray(s.fonts) ? s.fonts.filter((f): f is string => typeof f === "string").slice(0, 8) : []
  const camadas = lerCamadas(s.camadas)
  const fundoCor = lerFundoCor(s.fundoCor)
  const fundoImagem = lerFundoImagem(s.fundoImagem)
  return {
    ...(tpl ? { id: tpl } : {}),
    markup,
    css,
    sharedCss,
    fonts,
    width,
    height,
    ...(fundo ? { fundo } : {}),
    ...(campos ? { campos } : {}),
    ...(camadas.length ? { camadas } : {}),
    ...(fundoCor ? { fundoCor } : {}),
    ...(fundoImagem ? { fundoImagem } : {}),
  }
}

export async function salvarDoc(
  db: Db,
  actor: Actor,
  input: { jobId: string; slides?: unknown; caption?: unknown; hashtags?: unknown },
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  let slideCount = doc.slides.length

  if (input.slides !== undefined) {
    if (!Array.isArray(input.slides) || input.slides.length === 0) {
      return erro(400, "bad_slides", "slides must be a non-empty list")
    }
    const lidos = input.slides.slice(0, 10).map(lerSlideSalvo)
    if (lidos.some((s) => s === null)) return erro(400, "bad_slide", "a slide did not pass the sanitizer")
    const formato = formatoPorId(linha.format)
    if (formato && umaPeca(formato) && lidos.length > 1) {
      return erro(400, "bad_slides", "this format holds one slide")
    }
    // Edits can duplicate, remove and reorder slides, so every stored index is rebuilt from
    // the incoming list instead of patching the old one in place.
    const novos: SlideDoc[] = []
    lidos.forEach((s, i) => {
      if (!s) return
      const campos = s.campos
      novos.push({
        number: i + 1,
        status: "pronto",
        slide: s,
        ...(s.id ? { template: s.id } : {}),
        ...(s.fundo ? { fundo: s.fundo } : {}),
        ...(campos ? { campos } : {}),
        ...(campos?.titulo ? { headline: campos.titulo.slice(0, 300) } : {}),
        ...(campos?.texto ? { body: String(Array.isArray(campos.texto) ? campos.texto.join("\n\n") : campos.texto).slice(0, 600) } : {}),
        ...(campos?.botao ? { cta: campos.botao.slice(0, 80) } : {}),
      })
    })
    doc.slides = novos
    slideCount = novos.length
  }

  let caption = linha.caption
  if (input.caption !== undefined) {
    caption = typeof input.caption === "string" ? input.caption.trim().slice(0, MAX_LEGENDA) || null : null
  }
  let hashtags = listaStrings(linha.hashtags, 8)
  if (input.hashtags !== undefined) {
    const bruto = Array.isArray(input.hashtags)
      ? input.hashtags.filter((h): h is string => typeof h === "string")
      : typeof input.hashtags === "string"
        ? [input.hashtags]
        : []
    hashtags = lerHashtagsTexto(bruto.join(" "))
  }

  await gravarDoc(db, actor, id, doc)
  await db.query(
    `update generation_jobs set caption = $3, hashtags = $4, slide_count = $5 where id = $1 and user_id = $2`,
    [id, actor.userId, caption, hashtags, slideCount],
  )

  for (let i = 0; i < doc.slides.length; i++) {
    const s = doc.slides[i]
    const salvo: Record<string, unknown> | null = s.slide
      ? (s.slide as unknown as Record<string, unknown>)
      : s.imagem
        ? { markup: "", css: "", fonts: [], width: 0, height: 0, imagem: s.imagem }
        : null
    if (!salvo) continue
    await db.query(
      `insert into estudio_docs (user_id, brand_kit_id, job_id, slide_index, doc)
       values ($1, $2, $3, $4, $5)
       on conflict (job_id, slide_index) do update set doc = excluded.doc, updated_at = now()`,
      [actor.userId, linha.brand_kit_id, id, i, JSON.stringify(salvo)],
    )
  }
  await db.query(
    `delete from estudio_docs where job_id = $1 and user_id = $2 and slide_index >= $3`,
    [id, actor.userId, doc.slides.length],
  )
  return { ok: true, job: await lerDocJob(db, actor, id) as JobDocView }
}

export async function redimensionarDoc(
  db: Db,
  actor: Actor,
  input: { jobId: string; format: string },
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  if (linha.mode !== "editavel") return erro(400, "bad_mode", "job is not editable")
  const destino = formatoPorId(String(input.format ?? ""))
  if (!destino || !geraImagem(destino)) return erro(400, "bad_format", "format not supported")
  if (destino.width > LADO_MAX || destino.height > LADO_MAX) return erro(400, "bad_format", "format too large")
  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  if (!doc.slides.some((s) => s.slide)) return erro(409, "not_ready", "there is no slide to resize")

  for (let i = 0; i < doc.slides.length; i++) {
    const s = doc.slides[i]
    if (!s.slide) continue
    const tpl = s.slide.id ?? s.template
    if (!tpl) return erro(409, "not_resizable", "a slide has no template to rebuild")
    const campos = s.slide.campos ?? s.campos ?? {}
    const montado = montarDoc({
      template: tpl,
      campos,
      width: destino.width,
      height: destino.height,
      tema: ctx.tema,
      marca: ctx.marcaRender,
      fundo: s.slide.fundo ?? s.fundo,
    })
    if (!montado) return erro(422, "not_resizable", `slide ${s.number} could not be rebuilt for the new format`)
    const camadas = Array.isArray(s.slide.camadas) ? s.slide.camadas : []
    let json = docParaJson(montado)
    if (camadas.length || s.slide.fundoCor || s.slide.fundoImagem) {
      json = comporSlide({
        ...json,
        ...(camadas.length
          ? { camadas: redimensionarCamadas(camadas, s.slide.width, s.slide.height, destino.width, destino.height) }
          : {}),
        ...(s.slide.fundoCor ? { fundoCor: s.slide.fundoCor } : {}),
        ...(s.slide.fundoImagem ? { fundoImagem: s.slide.fundoImagem } : {}),
      })
    }
    doc.slides[i] = {
      ...s,
      slide: json,
      template: montado.id,
      fundo: montado.fundo,
      campos: montado.campos,
    }
  }
  await gravarDoc(db, actor, id, doc)
  await db.query(
    `update generation_jobs set format = $3 where id = $1 and user_id = $2`,
    [id, actor.userId, destino.id],
  )
  return { ok: true, job: await lerDocJob(db, actor, id) as JobDocView }
}

// ---------------------------------------------------------------------------------------------
// Zero mode: copy once, one image per slide, stored in the editor's image table
// ---------------------------------------------------------------------------------------------

export async function executarZero(
  db: Db,
  actor: Actor,
  jobId: string,
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const id = String(jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  if (linha.mode === "editavel") return erro(400, "bad_mode", "job is not zero mode")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  const copiaAtual = (linha.copy as Copy | null) ?? null
  const todasProntas = copiaAtual !== null && doc.slides.length > 0 && doc.slides.every((s) => s.status === "pronto" && s.imagem)
  if (todasProntas && linha.status === "ready") return { ok: true, job: await view(db, actor, linha) }

  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")

  const claim = await db.query<{ id: string }>(
    `update generation_jobs set status = 'art', error = null
      where id = $1 and user_id = $2 and mode = 'zero'
        and (status in ('queued', 'copy', 'failed') or (status = 'art' and updated_at < now() - interval '2 minutes'))
      returning id`,
    [id, actor.userId],
  )
  if (!claim.length) return erro(409, "art_running", "the art is already being drawn")

  const total = Math.max(1, Number(linha.slide_count) || 1)
  let copy = copiaAtual
  if (!copy) {
    let pedido = ""
    let texto = ""
    try {
      pedido = pedidoCopyZero(ctx.marca, ctx.formato, linha.idea, total)
      texto = await deps.portas.texto(pedido)
    } catch (e) {
      const mensagem = agendarErro(e)
      await db.query(`update generation_jobs set status = 'failed', error = $3 where id = $1 and user_id = $2`, [id, actor.userId, mensagem])
      return erro(502, "door_failed", mensagem)
    }
    const lida = lerCopyZero(texto, total)
    if (!lida) {
      await db.query(`update generation_jobs set status = 'failed', prompt = $3, error = $4 where id = $1 and user_id = $2`, [
        id, actor.userId, pedido.slice(0, 20_000), "the model did not answer in the expected shape",
      ])
      return erro(502, "bad_answer", "the model did not answer in the expected shape")
    }
    copy = lida
    doc.slides = copy.slides.slice(0, total).map((s, i) => ({
      number: i + 1,
      status: "pendente",
      headline: s.headline,
      body: s.body,
      ...(s.cta ? { cta: s.cta } : {}),
    }))
    while (doc.slides.length < total) doc.slides.push({ number: doc.slides.length + 1, status: "pendente" })
    await db.query(
      `update generation_jobs set copy = $3, prompt = $4, caption = $5, hashtags = $6, error = null
        where id = $1 and user_id = $2`,
      [id, actor.userId, JSON.stringify(copy), pedido.slice(0, 20_000), copy.caption, copy.hashtags],
    )
    await gravarDoc(db, actor, id, doc)
  } else if (!doc.slides.length) {
    doc.slides = copy.slides.map((s, i) => ({
      number: i + 1, status: s ? "pendente" : "falhou", headline: s?.headline, body: s?.body,
    }))
  }

  for (let i = 0; i < total; i++) {
    const s = doc.slides[i]
    if (s?.status === "pronto" && s.imagem) continue
    const copia = copy.slides[i]
    if (!copia) {
      doc.slides[i] = { number: i + 1, status: "falhou", erro: "sem texto para este slide" }
      await gravarDoc(db, actor, id, doc)
      continue
    }
    doc.slides[i] = { number: i + 1, status: "gerando", headline: copia.headline, body: copia.body, ...(copia.cta ? { cta: copia.cta } : {}) }
    await gravarDoc(db, actor, id, doc)
    try {
      const cena = `${copia.headline}. ${copia.body}`.trim()
      const url = await deps.portas.imagem(pedidoArteZero(ctx.marca, ctx.formato, cena, i + 1, total))
      const salva = await baixarImagemParaDoc(db, actor, url, ctx.kitId)
      if (!salva.ok) throw new Error(salva.code === "too_large" ? "a imagem gerada passou de 10 MB" : "falha ao salvar a imagem gerada")
      doc.slides[i] = { ...doc.slides[i], status: "pronto", imagem: salva.imagem.url, erro: undefined }
    } catch (e) {
      doc.slides[i] = { ...doc.slides[i], status: "falhou", erro: agendarErro(e) }
    }
    await gravarDoc(db, actor, id, doc)
  }

  const media = doc.slides.map((s) => (s.status === "pronto" && s.imagem ? s.imagem : null)).filter((x): x is string => Boolean(x))
  const prontos = doc.slides.filter((s) => s.status === "pronto").length
  const statusFinal = prontos === total ? "ready" : prontos > 0 ? "copy" : "failed"
  doc.falhas = doc.slides.filter((s) => s.status === "falhou").map((s) => `slide ${s.number}: ${s.erro ?? "falhou"}`)
  doc.fases.slides = prontos === total ? { status: "pronto" } : { status: "falhou", erro: doc.falhas[0] ?? "slides pendentes" }
  await gravarDoc(db, actor, id, doc)
  await db.query(
    `update generation_jobs set status = $3, media = $4, error = $5 where id = $1 and user_id = $2`,
    [id, actor.userId, statusFinal, JSON.stringify(media), prontos === total ? null : doc.falhas[0] ?? "slides pendentes"],
  )
  return { ok: true, job: await lerDocJob(db, actor, id) as JobDocView }
}

// ---------------------------------------------------------------------------------------------
// Small text helpers used by the editor side panel
// ---------------------------------------------------------------------------------------------

export async function gerarLegenda(
  db: Db,
  actor: Actor,
  input: { jobId: string; atual?: string },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; caption: string; hashtags: string[] } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  if (!UUID.test(id)) return erro(404, "not_found", "job not found")
  const linha = await lerLinha(db, actor, id)
  if (!linha) return erro(404, "not_found", "job not found")
  const ctx = await contexto(db, actor, linha)
  if (!ctx) return erro(404, "not_found", "brand not found")
  const doc = lerDocEstado(linha.doc, Number(linha.slide_count))
  const slides = doc.slides.map((s) => s.headline).filter((x): x is string => Boolean(x))
  let texto = ""
  try {
    texto = await deps.portas.texto(pedidoLegenda(ctx.marca, ctx.formato, {
      ideia: linha.idea,
      atual: typeof input.atual === "string" && input.atual.trim() ? input.atual.trim().slice(0, 2200) : linha.caption ?? undefined,
      slides,
    }))
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  const lida = lerLegenda(texto)
  if (!lida) return erro(502, "bad_answer", "the model did not answer in the expected shape")
  return { ok: true, ...lida }
}

export async function refinarTexto(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; format: string; alvo: "legenda" | "imagem" | "edicao"; texto: string },
  deps: DepsEditor = depsPadrao(),
): Promise<{ ok: true; prompt: string } | EstudioError> {
  const texto = String(input.texto ?? "").trim().slice(0, 600)
  if (texto.length < 2) return erro(400, "text_required", "write the text")
  const formato = formatoPorId(String(input.format ?? ""))
  if (!formato) return erro(400, "bad_format", "format not supported")
  const kit = await kitDaMarca(db, actor, String(input.brandKitId ?? "").slice(0, 40))
  if (!kit) return erro(404, "not_found", "brand not found")
  const alvo: "legenda" | "imagem" | "edicao" = input.alvo === "imagem" || input.alvo === "edicao" ? input.alvo : "legenda"
  let resposta = ""
  try {
    resposta = await deps.portas.texto(pedidoRefino(marcaView(kit), formato, alvo, texto))
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  const lido: RespostaRefino | null = lerRefino(resposta)
  if (!lido) return erro(502, "bad_answer", "the model did not answer in the expected shape")
  return { ok: true, ...lido }
}

export async function contratoDoJob(db: Db, actor: Actor, jobId: string): Promise<string | null> {
  const linha = await lerLinha(db, actor, String(jobId ?? "").slice(0, 40))
  if (!linha) return null
  const ctx = await contexto(db, actor, linha)
  if (!ctx) return null
  return contratoDaMarca(ctx.marca, ctx.formato)
}


