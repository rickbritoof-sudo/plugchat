// The owner's nudges: where the text block, the CTA, the logo and the photo crop sit inside
// one piece. Offsets are canvas pixels — the canvas is drawn at the format's exact size, so
// the number saved is the number painted.
//
// Nothing here trusts the database or the browser: every value is parsed, rounded and
// clamped, and unknown keys are dropped. A corrupted `ajustes` must degrade to "no nudge",
// never to a broken piece.

export type Retangulo = { x: number; y: number; w: number; h: number }

export type AjusteTexto = { dx: number; dy: number; w?: number; h?: number }
export type AjustePonto = { dx: number; dy: number }

export type Ajustes = {
  /** The title and the body move together: they share one box and one scale. */
  texto?: AjusteTexto
  cta?: AjustePonto
  logo?: AjustePonto
  /** Pan inside the photo window. The crop never exposes the brand colour behind it. */
  foto?: AjustePonto
}

/** A nudge bigger than this is not a nudge; it is a corrupted row. */
export const AJUSTE_MAX = 4000

const numero = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(v)
  if (!Number.isFinite(n)) return null
  return Math.round(Math.min(AJUSTE_MAX, Math.max(-AJUSTE_MAX, n)))
}

const ponto = (v: unknown): AjustePonto | undefined => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const dx = numero(o.dx)
  const dy = numero(o.dy)
  if (dx === null || dy === null) return undefined
  return { dx, dy }
}

/**
 * Reads whatever came from the database or the request. A missing or malformed layer is
 * simply absent — the composer then uses the planned position.
 */
export function lerAjustes(bruto: unknown): Ajustes {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {}
  const o = bruto as Record<string, unknown>
  const ajustes: Ajustes = {}

  const texto = ponto(o.texto)
  if (texto) {
    const w = numero((o.texto as Record<string, unknown>).w)
    const h = numero((o.texto as Record<string, unknown>).h)
    ajustes.texto = {
      ...texto,
      ...(w !== null && w > 0 ? { w } : {}),
      ...(h !== null && h > 0 ? { h } : {}),
    }
  }
  const cta = ponto(o.cta)
  if (cta) ajustes.cta = cta
  const logo = ponto(o.logo)
  if (logo) ajustes.logo = logo
  const foto = ponto(o.foto)
  if (foto) ajustes.foto = foto
  return ajustes
}

export type Limites = { esq: number; dir: number; topo: number; baixo: number }

/**
 * Applies a text-box nudge and keeps it inside the safe zone. Resizing has a floor: a box
 * narrower than a third of the safe width cannot hold a headline at a readable size, and a
 * box shorter than a tenth of it has no line to show.
 */
export function aplicarCaixa(caixa: Retangulo, a: AjusteTexto | undefined, lim: Limites): Retangulo {
  if (!a) return caixa
  const minW = Math.max(80, Math.round((lim.dir - lim.esq) * 0.34))
  const minH = Math.max(48, Math.round((lim.baixo - lim.topo) * 0.14))
  const maxW = Math.max(minW, lim.dir - lim.esq)
  const maxH = Math.max(minH, lim.baixo - lim.topo)
  const w = Math.min(maxW, Math.max(minW, Math.round(a.w ?? caixa.w)))
  const h = Math.min(maxH, Math.max(minH, Math.round(a.h ?? caixa.h)))
  const x = Math.min(lim.dir - w, Math.max(lim.esq, Math.round(caixa.x + a.dx)))
  const y = Math.min(lim.baixo - h, Math.max(lim.topo, Math.round(caixa.y + a.dy)))
  return { x, y, w, h }
}

/** Moves a point that is drawn from its own origin (CTA baseline, logo corner). */
export function aplicarPonto(
  p: { x: number; y: number },
  a: AjustePonto | undefined,
  lim: { x0: number; x1: number; y0: number; y1: number },
): { x: number; y: number } {
  if (!a) return p
  return {
    x: Math.min(lim.x1, Math.max(lim.x0, Math.round(p.x + a.dx))),
    y: Math.min(lim.y1, Math.max(lim.y0, Math.round(p.y + a.dy))),
  }
}

/** True when nothing was nudged — the composer can skip the whole path. */
export const semAjustes = (a: Ajustes): boolean =>
  !a.texto && !a.cta && !a.logo && !a.foto

/** Where each layer ended up, measured against its planned position. */
export type Desvio = { texto: AjustePonto; cta: AjustePonto; logo: AjustePonto; foto: AjustePonto }

/**
 * Keeps what was painted, not what was asked for. The composer clamps every nudge to the safe
 * zone, so a drag past the edge would otherwise pile up slack that never shows: the row would
 * say 300 px while the text sat on the border, and pulling it back would spend those 300 px
 * moving nothing. Writing the painted offset back makes the saved number and the JPEG agree.
 *
 * Returns the same object when nothing changed, so the caller can compare by reference and
 * skip a repaint. The loop terminates because a painted offset is already inside the zone:
 * painting it again gives the same number.
 */
export function ajustesPintados(a: Ajustes, d: Desvio): Ajustes {
  const texto = a.texto || d.texto.dx || d.texto.dy
    ? { ...a.texto, dx: d.texto.dx, dy: d.texto.dy }
    : undefined
  const cta = a.cta || d.cta.dx || d.cta.dy ? { dx: d.cta.dx, dy: d.cta.dy } : undefined
  const logo = a.logo || d.logo.dx || d.logo.dy ? { dx: d.logo.dx, dy: d.logo.dy } : undefined
  const foto = a.foto || d.foto.dx || d.foto.dy ? { dx: d.foto.dx, dy: d.foto.dy } : undefined

  const igual =
    a.texto?.dx === texto?.dx && a.texto?.dy === texto?.dy &&
    a.texto?.w === texto?.w && a.texto?.h === texto?.h &&
    a.cta?.dx === cta?.dx && a.cta?.dy === cta?.dy &&
    a.logo?.dx === logo?.dx && a.logo?.dy === logo?.dy &&
    a.foto?.dx === foto?.dx && a.foto?.dy === foto?.dy
  return igual ? a : { texto, cta, logo, foto }
}
