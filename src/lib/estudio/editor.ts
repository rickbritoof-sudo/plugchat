// Pure rules for the layer editor screen: platform counter limits, slide operations and the
// small immutable patches the canvas applies to a slide. No DOM and no server imports, so the
// same functions run in the browser, in server actions and in Node tests.

import { comporSlide, lerCamadas, novoIdCamada } from "./doc/camadas"
import type { Camada, DocSlideJson, Fundo } from "./doc/tipos"

export const MAX_SLIDES_EDITOR = 10

/** Caption ceiling per network, in characters (caption plus hashtags). */
export const LIMITES_PLATAFORMA: Readonly<Record<string, number>> = {
  instagram: 2200,
  instagram_fb: 2200,
  facebook: 63206,
  linkedin: 3000,
  x: 280,
  twitter: 280,
  whatsapp: 1024,
  tiktok: 2200,
  threads: 500,
  pinterest: 500,
  youtube: 5000,
  google_business: 1500,
  gbp: 1500,
}

export const MAX_HASHTAGS = 30
/** Largest caption any target network accepts, in characters (Facebook). */
export const MAX_LEGENDA = Math.max(...Object.values(LIMITES_PLATAFORMA))

export type ContadorPlataforma = {
  plataforma: string
  total: number
  limite: number
  excedeu: boolean
}

export function normalizarPlataforma(v: unknown): string {
  return String(v ?? "").trim().toLowerCase()
}

/** The networks the piece is headed to, de-duplicated; defaults to Instagram. */
export function plataformasDeContagem(plataformas: readonly unknown[] | null | undefined): string[] {
  const vistas: string[] = []
  for (const bruta of plataformas ?? []) {
    const p = normalizarPlataforma(bruta)
    if (!p || vistas.includes(p) || !Object.hasOwn(LIMITES_PLATAFORMA, p)) continue
    vistas.push(p)
  }
  return vistas.length ? vistas : ["instagram"]
}

/** Characters a caption plus hashtags occupy, collapsed to a single line break between them. */
export function contarLegenda(caption: string, hashtags: readonly string[]): number {
  const texto = String(caption ?? "").trim()
  const tags = hashtags.map((t) => String(t ?? "").trim()).filter(Boolean).join(" ")
  if (!texto) return tags.length
  return tags ? texto.length + 1 + tags.length : texto.length
}

export function contadoresDeLegenda(
  caption: string,
  hashtags: readonly string[],
  plataformas?: readonly unknown[] | null,
): ContadorPlataforma[] {
  const total = contarLegenda(caption, hashtags)
  return plataformasDeContagem(plataformas).map((plataforma) => {
    const limite = LIMITES_PLATAFORMA[plataforma] ?? 2200
    return { plataforma, total, limite, excedeu: total > limite }
  })
}

/** Splits the hashtag input into clean tokens; `#` is added once per token. */
export function lerHashtagsTexto(texto: string): string[] {
  const vistas: string[] = []
  for (const parte of String(texto ?? "").split(/[\s,]+/)) {
    const limpo = parte.replace(/[^#\wÀ-ÿ-]/g, "").replace(/^#+/, "")
    if (!limpo) continue
    const tag = `#${limpo}`.slice(0, 60)
    if (!vistas.includes(tag)) vistas.push(tag)
    if (vistas.length >= MAX_HASHTAGS) break
  }
  return vistas
}

function clonar<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** The editable slide documents stored on a job, in order. Zero-mode jobs return an empty list. */
export function slidesDoJob(job: {
  doc: { slides: ReadonlyArray<{ slide?: DocSlideJson | null; imagem?: string }> }
}): DocSlideJson[] {
  return job.doc.slides
    .map((s) => s.slide)
    .filter((s): s is DocSlideJson => Boolean(s))
    .map((s) => clonar(s))
}

/** Deep clone of a slide with fresh layer ids, inserted right after the source index. */
export function duplicarSlide(slides: readonly DocSlideJson[], indice: number): DocSlideJson[] | null {
  if (indice < 0 || indice >= slides.length || slides.length >= MAX_SLIDES_EDITOR) return null
  const copia = clonar(slides[indice])
  if (Array.isArray(copia.camadas)) {
    copia.camadas = copia.camadas.map((c) => ({ ...c, id: novoIdCamada() }))
  }
  const proximo = slides.map(clonar)
  proximo.splice(indice + 1, 0, copia)
  return proximo
}

/** Moves a slide one position left (-1) or right (+1); returns the same array when blocked. */
export function moverSlide(slides: readonly DocSlideJson[], indice: number, direcao: -1 | 1): DocSlideJson[] {
  const destino = indice + direcao
  if (indice < 0 || indice >= slides.length || destino < 0 || destino >= slides.length) return slides.map(clonar)
  const proximo = slides.map(clonar)
  const [item] = proximo.splice(indice, 1)
  proximo.splice(destino, 0, item)
  return proximo
}

/** Removes a slide. A piece always keeps at least one. */
export function removerSlide(slides: readonly DocSlideJson[], indice: number): DocSlideJson[] | null {
  if (slides.length <= 1 || indice < 0 || indice >= slides.length) return null
  const proximo = slides.map(clonar)
  proximo.splice(indice, 1)
  return proximo
}

export function adicionarCamada(slide: DocSlideJson, camada: Camada): DocSlideJson {
  const camadas = [...lerCamadas(slide.camadas ?? []), camada]
  return comporSlide({ ...slide, camadas })
}

export function atualizarCamada(
  slide: DocSlideJson,
  id: string,
  patch: Partial<Omit<Camada, "id" | "tipo">>,
): DocSlideJson {
  const camadas = lerCamadas(slide.camadas ?? []).map((c) => (c.id === id ? { ...c, ...patch, id: c.id, tipo: c.tipo } : c))
  return comporSlide({ ...slide, camadas })
}

export function removerCamada(slide: DocSlideJson, id: string): DocSlideJson {
  const camadas = lerCamadas(slide.camadas ?? []).filter((c) => c.id !== id)
  return comporSlide({ ...slide, camadas })
}

export function moverCamada(slide: DocSlideJson, id: string, direcao: -1 | 1): DocSlideJson {
  const camadas = lerCamadas(slide.camadas ?? [])
  const indice = camadas.findIndex((c) => c.id === id)
  const destino = indice + direcao
  if (indice === -1 || destino < 0 || destino >= camadas.length) return slide
  const proximo = [...camadas]
  const [item] = proximo.splice(indice, 1)
  proximo.splice(destino, 0, item)
  return comporSlide({ ...slide, camadas: proximo })
}

export function trocarFundo(slide: DocSlideJson, fundo: Fundo): DocSlideJson {
  return comporSlide({ ...slide, fundo, fundoCor: undefined, fundoImagem: undefined })
}

export function definirFundoCor(slide: DocSlideJson, cor: string | undefined): DocSlideJson {
  return comporSlide({ ...slide, fundoCor: cor, fundoImagem: undefined })
}

export function definirFundoImagem(slide: DocSlideJson, url: string | undefined): DocSlideJson {
  return comporSlide({ ...slide, fundoImagem: url, fundoCor: undefined })
}

/** A printer-friendly file name: brand + format + optional suffix, no accents or spaces. */
export function nomeArquivoEditor(marca: string, formato: string, sufixo: string, extensao: string): string {
  const limpo = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  const base = [limpo(marca) || "peca", limpo(formato) || "post", limpo(sufixo)].filter(Boolean).join("-")
  const ext = extensao.replace(/^\./, "").toLowerCase().replace(/[^a-z0-9]/g, "") || "png"
  return `${base}.${ext}`
}
