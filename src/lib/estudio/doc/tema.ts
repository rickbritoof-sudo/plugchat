// Brand colours as CSS variables the templates paint with.
//
// Every colour is derived from the three brand hexes and nothing else: a highlight is the
// accent, a soft panel is the primary mixed into white, and the text sitting on a surface is
// picked by WCAG luminance so a yellow brand gets dark letters without anyone checking by eye.

import { CORES_PADRAO, type Cores } from "@/lib/brand-contract"

export type Tema = {
  primaria: string
  primariaEscura: string
  tinta: string
  papel: string
  branca: string
  realce: string
  acento: string
  suave: string
  apagada: string
  sobrePrimaria: string
  sobreRealce: string
  sobreAcento: string
  sobreSuave: string
  fonteTexto: string
  fonteTitulo: string
  fonteManuscrita: string
}

// Inter and Plus Jakarta Sans are the two families the app shell already loads through
// next/font, so the canvas export inherits the same faces without an extra network request.
export const FONTE_TEXTO =
  '"Inter", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif'
export const FONTE_TITULO =
  '"Inter", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif'
// Handwriting comes from the system stack: no Google Fonts request and no missing glyph on
// the export, where an embedded font URL would taint the canvas.
export const FONTE_MANUSCRITA =
  '"Segoe Print", "Bradley Hand", "Marker Felt", "Comic Sans MS", cursive'

const HEX6 = /^#[0-9a-fA-F]{6}$/

export function normalizarHex(valor: unknown, padrao: string): string {
  if (typeof valor !== "string") return padrao
  const bruto = valor.trim()
  if (HEX6.test(bruto)) return bruto.toUpperCase()
  const curto = /^#([0-9a-fA-F]{3})$/.exec(bruto)
  if (curto) return `#${curto[1].split("").map((c) => c + c).join("")}`.toUpperCase()
  return padrao
}

export function hexParaRgb(hex: string): [number, number, number] {
  const n = normalizarHex(hex, CORES_PADRAO.primary).slice(1)
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)]
}

export function rgbParaHex([r, g, b]: [number, number, number]): string {
  const c = (v: number) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, "0")
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase()
}

/** Linear mix: `peso` is how much of `b` enters the result (0 = all a, 1 = all b). */
export function misturar(a: string, b: string, peso: number): string {
  const p = Math.min(1, Math.max(0, Number.isFinite(peso) ? peso : 0))
  const ca = hexParaRgb(a)
  const cb = hexParaRgb(b)
  return rgbParaHex([
    ca[0] + (cb[0] - ca[0]) * p,
    ca[1] + (cb[1] - ca[1]) * p,
    ca[2] + (cb[2] - ca[2]) * p,
  ])
}

export function luminancia(hex: string): number {
  const [r, g, b] = hexParaRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Black or white, whichever reads better on the surface. */
export function contraste(hex: string): string {
  return luminancia(hex) > 0.42 ? "#0B1020" : "#FFFFFF"
}

export function temaDasCores(cores?: Partial<Cores> | null): Tema {
  const primaria = normalizarHex(cores?.primary, CORES_PADRAO.primary)
  const secundaria = normalizarHex(cores?.secondary, CORES_PADRAO.secondary)
  const realce = normalizarHex(cores?.accent, CORES_PADRAO.accent)

  // The dark ink is the brand hue pulled almost to black; when the brand itself is already
  // dark enough it is used as is, so a near-black primary does not get washed out.
  const tinta = luminancia(primaria) < 0.14 ? primaria : misturar(primaria, "#0B1020", 0.86)
  const papel = misturar("#FFFFFF", primaria, 0.045)
  const suave = misturar("#FFFFFF", primaria, 0.13)
  const apagada = misturar(papel, tinta, 0.56)

  return {
    primaria,
    primariaEscura: misturar(primaria, "#000000", 0.3),
    tinta,
    papel,
    branca: "#FFFFFF",
    realce,
    acento: secundaria,
    suave,
    apagada,
    sobrePrimaria: contraste(primaria),
    sobreRealce: contraste(realce),
    sobreAcento: contraste(secundaria),
    sobreSuave: contraste(suave),
    fonteTexto: FONTE_TEXTO,
    fonteTitulo: FONTE_TITULO,
    fonteManuscrita: FONTE_MANUSCRITA,
  }
}

export function temaDaMarca(m: { colors?: Partial<Cores> | null } | null | undefined): Tema {
  return temaDasCores(m?.colors)
}

/** CSS custom properties for the theme, scoped to a selector (`:root` for a standalone HTML). */
export function variaveisTema(tema: Tema, seletor = ":root"): string {
  const vars: [string, string][] = [
    ["--bc-primaria", tema.primaria],
    ["--bc-primaria-escura", tema.primariaEscura],
    ["--bc-tinta", tema.tinta],
    ["--bc-papel", tema.papel],
    ["--bc-branca", tema.branca],
    ["--bc-realce", tema.realce],
    ["--bc-acento", tema.acento],
    ["--bc-suave", tema.suave],
    ["--bc-apagada", tema.apagada],
    ["--bc-sobre-primaria", tema.sobrePrimaria],
    ["--bc-sobre-realce", tema.sobreRealce],
    ["--bc-sobre-acento", tema.sobreAcento],
    ["--bc-sobre-suave", tema.sobreSuave],
    ["--bc-fonte-texto", tema.fonteTexto],
    ["--bc-fonte-titulo", tema.fonteTitulo],
    ["--bc-fonte-manuscrita", tema.fonteManuscrita],
  ]
  return `${seletor}{${vars.map(([k, v]) => `${k}:${v}`).join(";")}}`
}
