// The studio catalogue: what the creator can ask for, and what only exists as a promise.
//
// Only the formats the publisher accepts are offered as feed pieces — Instagram refuses any
// width/height outside 0.8–1.91, so a 9:16 story would be rejected at upload. Print pieces
// carry their own formats and never reach the publisher: they are downloaded as JPEG.
// A card that is not built says "em breve" instead of opening a flow that would fail at the end.

import { FORMATOS, umaPeca } from "@/lib/brand-contract"
import { presetPorId, type PresetId } from "@/lib/estudio/criacao"

export type Filtro = "todos" | "imagem" | "texto" | "video" | "impresso"

export const FILTROS: readonly Filtro[] = ["todos", "imagem", "texto", "video", "impresso"]

export type ItemId =
  | "post"
  | "carrossel"
  | "quadrado"
  | "panorama"
  | "banner"
  | "campanha"
  | "fotos"
  | "editavel"
  | "adaptar"
  | "texto"
  | "fio"
  | "email"
  | "site"
  | "video"
  | "reels"
  | "musica"
  | "cartaz"
  | "flyer"
  | "encarte"

export type FormatoId = keyof typeof FORMATOS

/** A card whose preview is an animated file scraped from the catalogue, not generated art. */
export type ArteAnimada = { webp: string; gif: string }

/**
 * Animated previews, keyed by card. The WebP is what the app shows; the GIF is the fallback for
 * anything that cannot read animated WebP. Both are built by `tools/cards/build-cards.mjs` from a
 * recording of the catalogue; a card absent from this map keeps the generated still.
 */
export const ARTE_ANIMADA: Partial<Record<ItemId, ArteAnimada>> = {
  cartaz: { webp: "/estudio/cards/cartaz.webp", gif: "/estudio/cards/cartaz.gif" },
  banner: { webp: "/estudio/cards/banner.webp", gif: "/estudio/cards/banner.gif" },
  email: { webp: "/estudio/cards/email.webp", gif: "/estudio/cards/email.gif" },
  encarte: { webp: "/estudio/cards/encarte.webp", gif: "/estudio/cards/encarte.gif" },
}

export type ItemCatalogo = {
  id: ItemId
  filtro: Exclude<Filtro, "todos">
  /** null while the card is only announced. */
  formato: FormatoId | null
  /** Carousel slides the card starts with. */
  slides: number
}

const item = (
  id: ItemId,
  filtro: Exclude<Filtro, "todos">,
  formato: FormatoId | null,
  slides = 1,
): ItemCatalogo => ({ id, filtro, formato, slides })

/** Order matters: it is the order on the screen. The built ones come first. */
export const CATALOGO: readonly ItemCatalogo[] = [
  item("post", "imagem", "feed-4x5"),
  item("carrossel", "imagem", "feed-4x5", 4),
  item("quadrado", "imagem", "feed-1x1"),
  item("panorama", "imagem", "feed-191x100"),
  item("banner", "imagem", "feed-191x100"),
  item("cartaz", "impresso", "print-a3"),
  item("flyer", "impresso", "print-a5"),
  item("encarte", "impresso", "print-a4p"),
  item("texto", "texto", "feed-4x5"),
  item("fio", "texto", "text-fio", 5),
  item("fotos", "imagem", "foto-4x5"),
  item("campanha", "imagem", null),
  item("editavel", "imagem", null),
  item("adaptar", "imagem", null),
  item("email", "texto", null),
  item("site", "texto", null),
  item("video", "video", null),
  item("reels", "video", null),
  item("musica", "video", null),
]

const POR_ID = new Map(CATALOGO.map((i) => [i.id, i]))

/** A tab id from the URL, or "todos". Never throws on junk. */
export function tipoDoFiltro(v: unknown): Filtro {
  return typeof v === "string" && (FILTROS as readonly string[]).includes(v) ? (v as Filtro) : "todos"
}

/** A card id from the URL, or null. Never throws on junk. */
export function itemPorId(v: unknown): ItemCatalogo | null {
  return typeof v === "string" ? (POR_ID.get(v as ItemId) ?? null) : null
}

/** The cards of one tab. `todos` returns the whole list, in catalogue order. */
export function itensDoFiltro(filtro: Filtro): readonly ItemCatalogo[] {
  return filtro === "todos" ? CATALOGO : CATALOGO.filter((i) => i.filtro === filtro)
}

/** A card only opens the piece when the format exists for the publisher. */
export const estaPronto = (i: ItemCatalogo): boolean => i.formato !== null

/**
 * A card opens a flow when it has a format — or when it has a screen of its own. Campaign and
 * Adapt are the second case: campaign answers one idea in three formats, and adapt has no
 * format of its own because the destination is chosen on the screen. Editable post is a mode
 * of the piece, not a format: the card opens the piece with the layers panel visible.
 */
export const abreFluxo = (i: ItemCatalogo): boolean =>
  estaPronto(i) || i.id === "campanha" || i.id === "adaptar" || i.id === "editavel"

/**
 * Cards whose format is one of the six creation presets open the creation screen
 * (`/estudio/[id]/criar`). The other formats keep the piece screen.
 */
const PRESET_DO_ITEM: Partial<Record<ItemId, PresetId>> = {
  post: "post",
  carrossel: "carrossel",
  quadrado: "quadrado",
}

/**
 * The creation screen URL: a preset from `PRESETS_CRIACAO`, the typed idea and the optional mode.
 * The hub table also sends slides, quality and style so the creation screen opens with the same
 * dock the owner chose; defaults stay out of the URL.
 */
export function rotaDaCriacao(
  brandId: string,
  preset: PresetId,
  ideia: string,
  modo?: "editavel",
  opcoes?: { slides?: number; qualidade?: "fast" | "pro"; estiloId?: string },
): string {
  const q = new URLSearchParams({ formato: preset })
  const limpa = ideia.trim().slice(0, 240)
  if (limpa) q.set("ideia", limpa)
  if (modo) q.set("modo", modo)
  if (opcoes?.slides && opcoes.slides > 1) q.set("slides", String(opcoes.slides))
  if (opcoes?.qualidade === "pro") q.set("qualidade", "pro")
  if (opcoes?.estiloId) q.set("estilo", opcoes.estiloId.slice(0, 40))
  return `/estudio/${brandId}/criar?${q.toString()}`
}

/** The URL a card opens. Campaign, adapt and editable have their own screens. */
export function rotaDoItem(brandId: string, i: ItemCatalogo, ideia: string): string {
  const limpa = ideia.trim().slice(0, 240)
  if (i.id === "campanha") {
    const q = new URLSearchParams()
    if (limpa) q.set("ideia", limpa)
    const s = q.toString()
    return `/estudio/${brandId}/campanha${s ? `?${s}` : ""}`
  }
  if (i.id === "adaptar") return `/estudio/${brandId}/adaptar`
  if (i.id === "editavel") return rotaDaCriacao(brandId, "post", limpa, "editavel")
  return linkDaPeca(brandId, i, limpa)
}

/** Formats come from the contract, never from the URL. */
export function formatoDoItem(i: ItemCatalogo): FormatoId {
  return i.formato && Object.hasOwn(FORMATOS, i.formato) ? i.formato : "feed-4x5"
}

/** A sheet is one: print, foto or the wide single-sheet formats. A thread is the opposite. */
const umaSo = umaPeca

/** Slides accepted by the job: 1 to 6, and a single-sheet format only takes one. */
export function slidesDoItem(i: ItemCatalogo): number {
  const f = i.formato ? FORMATOS[i.formato] : null
  const n = Math.min(Math.max(Math.round(i.slides), 1), f?.destino === "texto" ? 8 : 6)
  return f && umaSo(f) ? 1 : n
}

/** The URL a card opens: the creation screen for preset formats, the piece screen for the rest. */
export function linkDaPeca(brandId: string, i: ItemCatalogo, ideia: string): string {
  const preset = PRESET_DO_ITEM[i.id]
  if (preset) {
    const q = new URLSearchParams({ formato: preset })
    const slides = slidesDoItem(i)
    if (slides !== presetPorId(preset)?.slides) q.set("slides", String(slides))
    const limpa = ideia.trim().slice(0, 240)
    if (limpa) q.set("ideia", limpa)
    return `/estudio/${brandId}/criar?${q.toString()}`
  }
  const q = new URLSearchParams({ formato: formatoDoItem(i), slides: String(slidesDoItem(i)) })
  const limpa = ideia.trim().slice(0, 240)
  if (limpa) q.set("ideia", limpa)
  return `/estudio/${brandId}?${q.toString()}`
}

/** Format, slides and idea may arrive from a catalogue card. Junk falls back to the default. */
export function inicialDaPeca(sp: { formato?: unknown; slides?: unknown; ideia?: unknown }) {
  const formato = typeof sp.formato === "string" && Object.hasOwn(FORMATOS, sp.formato) ? sp.formato : "feed-4x5"
  const f = FORMATOS[formato]
  const n = Number(sp.slides)
  const teto = f.destino === "texto" ? 8 : 6
  const pedidos = Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 1), teto) : 1
  const ideia = typeof sp.ideia === "string" ? sp.ideia.trim().slice(0, 240) : ""
  const slides = umaSo(f) ? 1 : f.destino === "texto" ? Math.max(2, pedidos) : pedidos
  return { formato, slides, ideia }
}
