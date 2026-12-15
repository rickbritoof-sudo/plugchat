// The post editor's format picker. Each entry is a canvas size plus the slide semantics the
// creation flow needs (single vs sequence, default count, which networks take it). The
// contract ids come from `FORMATOS` so the job and the publisher never see an invented shape.

import { FORMATOS, type Formato } from "@/lib/brand-contract"

export type FormatoPostId =
  | "post"
  | "carrossel"
  | "story"
  | "story-carrossel"
  | "quadrado"
  | "carrossel-quadrado"
  | "landscape"
  | "whatsapp"

export type FormatoPost = {
  id: FormatoPostId
  /** The contract format the job stores. */
  formatoId: string
  rotulo: string
  width: number
  height: number
  ratio: string
  carrossel: boolean
  slidesPadrao: number
  minSlides: number
  maxSlides: number
  redes: readonly string[]
}

const doContrato = (id: string): { width: number; height: number; ratio: string } => {
  const f = FORMATOS[id]
  return { width: f.width, height: f.height, ratio: f.ratio }
}

export const FORMATOS_POST: Record<FormatoPostId, FormatoPost> = {
  post: {
    id: "post", formatoId: "feed-4x5", rotulo: "Post", ...doContrato("feed-4x5"),
    carrossel: false, slidesPadrao: 1, minSlides: 1, maxSlides: 1,
    redes: ["instagram", "facebook", "linkedin"],
  },
  carrossel: {
    id: "carrossel", formatoId: "feed-4x5", rotulo: "Carrossel", ...doContrato("feed-4x5"),
    carrossel: true, slidesPadrao: 5, minSlides: 2, maxSlides: 10,
    redes: ["instagram", "facebook", "linkedin"],
  },
  story: {
    id: "story", formatoId: "stories-unico", rotulo: "Story", ...doContrato("stories-unico"),
    carrossel: false, slidesPadrao: 1, minSlides: 1, maxSlides: 1,
    redes: ["instagram", "facebook", "whatsapp"],
  },
  "story-carrossel": {
    id: "story-carrossel", formatoId: "stories-carrossel", rotulo: "Stories em sequência", ...doContrato("stories-carrossel"),
    carrossel: true, slidesPadrao: 5, minSlides: 2, maxSlides: 10,
    redes: ["instagram", "facebook", "whatsapp"],
  },
  quadrado: {
    id: "quadrado", formatoId: "feed-1x1", rotulo: "Post quadrado", ...doContrato("feed-1x1"),
    carrossel: false, slidesPadrao: 1, minSlides: 1, maxSlides: 1,
    redes: ["instagram", "facebook", "linkedin", "whatsapp"],
  },
  "carrossel-quadrado": {
    id: "carrossel-quadrado", formatoId: "feed-1x1", rotulo: "Carrossel quadrado", ...doContrato("feed-1x1"),
    carrossel: true, slidesPadrao: 5, minSlides: 2, maxSlides: 10,
    redes: ["instagram", "facebook", "linkedin"],
  },
  landscape: {
    id: "landscape", formatoId: "post-landscape", rotulo: "Post landscape", ...doContrato("post-landscape"),
    carrossel: false, slidesPadrao: 1, minSlides: 1, maxSlides: 1,
    redes: ["x"],
  },
  whatsapp: {
    id: "whatsapp", formatoId: "whatsapp-banner", rotulo: "Banner WhatsApp", ...doContrato("whatsapp-banner"),
    carrossel: false, slidesPadrao: 1, minSlides: 1, maxSlides: 1,
    redes: ["whatsapp"],
  },
}

export const FORMATOS_POST_LISTA: readonly FormatoPost[] = [
  FORMATOS_POST.post,
  FORMATOS_POST.carrossel,
  FORMATOS_POST.story,
  FORMATOS_POST["story-carrossel"],
  FORMATOS_POST.quadrado,
  FORMATOS_POST["carrossel-quadrado"],
  FORMATOS_POST.landscape,
  FORMATOS_POST.whatsapp,
]

/** A format id from the URL or the client, or null. Never throws on junk. */
export function formatoPostPorId(v: unknown): FormatoPost | null {
  return typeof v === "string" && Object.hasOwn(FORMATOS_POST, v) ? FORMATOS_POST[v as FormatoPostId] : null
}

/** The contract format behind an editor format. */
export function contratoDoFormatoPost(f: FormatoPost): Formato {
  return FORMATOS[f.formatoId]
}

/** Slide count clamped to the format's own range. Single-sheet formats always return 1. */
export function slidesDoFormato(f: FormatoPost, pedidos: unknown): number {
  if (!f.carrossel) return 1
  const n = Math.round(Number(pedidos))
  if (!Number.isFinite(n)) return f.slidesPadrao
  return Math.min(f.maxSlides, Math.max(f.minSlides, n))
}

/** The editor format that matches a stored contract format and slide count. */
export function formatoPostDoContrato(formatoId: string, slides: number): FormatoPost | null {
  const candidatos = FORMATOS_POST_LISTA.filter((f) => f.formatoId === formatoId)
  if (!candidatos.length) return null
  return candidatos.find((f) => f.carrossel === (slides > 1)) ?? candidatos[0]
}
