// Creation screen rules: the six format presets, what comes from the URL, the slide ceiling
// per canvas, how the answers become the job briefing and how the job row reads as the four
// stages. Pure functions only - the screen reads them and the tests pin them.

import { formatoPorId, umaPeca, aceitaVariosSlides } from "@/lib/brand-contract"

export type ModoCriacao = "zero" | "editavel"
export type QualidadeCriacao = "fast" | "pro"

export const MAX_SLIDES_CRIACAO = 10
export const MAX_ANEXOS = 12
export const LIMITE_ANEXO_BYTES = 10 * 1024 * 1024
/** Below this many characters the brief is short and the screen asks 3-5 questions first. */
export const BRIEFING_CURTO = 140

export const PRESETS_CRIACAO = [
  { id: "post", formato: "feed-4x5", slides: 1 },
  { id: "carrossel", formato: "feed-4x5", slides: 4 },
  { id: "story", formato: "stories-unico", slides: 1 },
  { id: "stories", formato: "stories-carrossel", slides: 4 },
  { id: "quadrado", formato: "feed-1x1", slides: 1 },
  { id: "landscape", formato: "post-landscape", slides: 1 },
] as const

export type PresetId = (typeof PRESETS_CRIACAO)[number]["id"]
export type PresetCriacao = (typeof PRESETS_CRIACAO)[number]

export function presetPorId(id: string): PresetCriacao | null {
  return PRESETS_CRIACAO.find((p) => p.id === id) ?? null
}

export function presetDoFormato(formato: string): PresetCriacao | null {
  return PRESETS_CRIACAO.find((p) => p.formato === formato) ?? null
}

export function limitesDeSlides(formatoId: string): { permite: boolean; max: number } {
  const f = formatoPorId(formatoId)
  if (!f || !aceitaVariosSlides(f) || umaPeca(f)) return { permite: false, max: 1 }
  return { permite: true, max: MAX_SLIDES_CRIACAO }
}

export type CriacaoInicial = {
  preset: PresetId
  formato: string
  slides: number
  ideia: string
  modo: ModoCriacao
  qualidade: QualidadeCriacao
  estiloId: string
}

const primeiro = (v: unknown): string => {
  if (Array.isArray(v)) return typeof v[0] === "string" ? v[0] : ""
  return typeof v === "string" ? v : ""
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Reads the creation URL. Unknown values fall back to the Post preset; a single-sheet format pins slides to 1. */
export function criarInicial(sp: Record<string, unknown>): CriacaoInicial {
  const pedido = primeiro(sp.formato).trim().slice(0, 30)
  const preset = presetPorId(pedido) ?? presetDoFormato(pedido) ?? PRESETS_CRIACAO[0]
  const limites = limitesDeSlides(preset.formato)
  const bruto = Number(primeiro(sp.slides))
  const desejado = Number.isFinite(bruto) && bruto >= 1 ? Math.round(bruto) : preset.slides
  const slides = limites.permite ? Math.min(limites.max, Math.max(1, desejado)) : 1
  const ideia = primeiro(sp.ideia).trim().slice(0, 600)
  const modo: ModoCriacao = primeiro(sp.modo) === "editavel" ? "editavel" : "zero"
  const qualidade: QualidadeCriacao = primeiro(sp.qualidade) === "pro" ? "pro" : "fast"
  const estilo = primeiro(sp.estilo).trim().slice(0, 40)
  return {
    preset: preset.id,
    formato: preset.formato,
    slides,
    ideia,
    modo,
    qualidade,
    estiloId: UUID.test(estilo) ? estilo : "",
  }
}

/** Empty answers are not briefing. Questions keep their order and cap at five. */
export function montarBriefing(
  perguntas: readonly { id: string; pergunta: string }[],
  respostas: Record<string, string>,
): { pergunta: string; resposta: string }[] {
  const saida: { pergunta: string; resposta: string }[] = []
  for (const p of perguntas.slice(0, 5)) {
    const pergunta = String(p.pergunta ?? "").trim().slice(0, 200)
    const bruta = respostas[p.id]
    const resposta = typeof bruta === "string" ? bruta.trim().slice(0, 400) : ""
    if (pergunta && resposta) saida.push({ pergunta, resposta })
  }
  return saida
}

export type EstadoEtapa = "pendente" | "ativo" | "pronto" | "falhou"
export type IdEtapa = "roteiro" | "slides" | "revisao" | "pronto"
export type EtapaCriacao = { id: IdEtapa; estado: EstadoEtapa }

/** Structural slice of the job the stage strip reads. Keeps this module free of server imports. */
export type JobParaEtapas = {
  mode: ModoCriacao
  status: string
  copy: unknown | null
  doc: {
    fases: { plano: { status: string }; slides: { status: string } }
    slides: readonly { status: string }[]
  }
}

/** The four stages the creation screen shows: script, slides, review, ready. */
export function estagiosDoJob(job: JobParaEtapas): EtapaCriacao[] {
  const slides = job.doc.slides ?? []
  const total = slides.length
  const prontos = slides.filter((s) => s.status === "pronto").length
  const algumSlideFalhou = slides.some((s) => s.status === "falhou") || job.doc.fases.slides.status === "falhou"
  const roteiroPronto = job.mode === "zero"
    ? job.copy !== null && job.copy !== undefined
    : job.doc.fases.plano.status === "pronto"
  const roteiroFalhou = !roteiroPronto && (
    job.doc.fases.plano.status === "falhou"
    || (job.status === "failed" && (job.mode === "zero" ? !job.copy : true))
  )
  const roteiro: EstadoEtapa = roteiroPronto ? "pronto" : roteiroFalhou ? "falhou" : "ativo"

  let slidesEstado: EstadoEtapa
  if (!roteiroPronto) slidesEstado = "pendente"
  else if (total > 0 && prontos === total) slidesEstado = "pronto"
  else if (algumSlideFalhou || job.status === "failed") slidesEstado = "falhou"
  else slidesEstado = "ativo"

  const revisao: EstadoEtapa = slidesEstado === "pronto" ? "pronto" : "pendente"

  const pronto: EstadoEtapa = job.status === "ready" && slidesEstado === "pronto"
    ? "pronto"
    : roteiro === "falhou" || slidesEstado === "falhou"
      ? "falhou"
      : "pendente"

  return [
    { id: "roteiro", estado: roteiro },
    { id: "slides", estado: slidesEstado },
    { id: "revisao", estado: revisao },
    { id: "pronto", estado: pronto },
  ]
}

/** The job is finished when it is ready or failed and there is no stage still running under it. */
export function jobFinalizado(job: { status: string }): boolean {
  return job.status === "ready" || job.status === "failed"
}
