// Shared helpers for the template renderers: escaping, title highlight, paragraphs and the
// media slot. Every string that came from the model passes through `esc` before it reaches the
// markup; the highlight wraps only a literal excerpt of the already-escaped title.

import { urlPermitida } from "../sanitizar"
import { midiasDe } from "../campos"
import type { Campos, Fundo, TemplateId } from "../tipos"

export const esc = (v: string): string =>
  v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

export function raiz(id: TemplateId, fundo: Fundo, conteudo: string): string {
  return `<div id="slide" class="bc-slide bc-fundo-${fundo} bc-tpl-${id}" data-template="${id}" data-fundo="${fundo}">${conteudo}</div>`
}

/** Wraps the first literal occurrence of `destaque` inside `titulo`. Escapes everything else. */
export function tituloComDestaque(titulo: string, destaque?: string): string {
  const d = (destaque ?? "").trim()
  if (!d) return esc(titulo)
  const idx = titulo.toLowerCase().indexOf(d.toLowerCase())
  if (idx < 0) return esc(titulo)
  return (
    esc(titulo.slice(0, idx)) +
    `<span class="bc-destaque">${esc(titulo.slice(idx, idx + d.length))}</span>` +
    esc(titulo.slice(idx + d.length))
  )
}

function comNegrito(escapado: string): string {
  return escapado.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
}

export function textoRico(texto: string): string {
  return comNegrito(esc(texto.replace(/\r\n/g, "\n")).replace(/\n/g, " "))
}

/** One `<p>` per paragraph; a plain string is split on blank lines. */
export function paragrafosHtml(texto: string | string[] | undefined, classe = "bc-par"): string {
  if (!texto) return ""
  const partes = (Array.isArray(texto) ? texto : texto.split(/\n{2,}/))
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4)
  return partes.map((p) => `<p class="${classe}">${textoRico(p)}</p>`).join("")
}

export function paragrafosLista(texto: string | string[] | undefined): string[] {
  if (!texto) return []
  return (Array.isArray(texto) ? texto : texto.split(/\n{2,}/))
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4)
}

export function midiaHtml(url: string | undefined, alt: string, classe = "bc-midia"): string {
  if (url && urlPermitida(url)) {
    return `<img class="${classe}" src="${esc(url)}" alt="${esc(alt.slice(0, 120))}">`
  }
  return `<div class="${classe} bc-placeholder" aria-hidden="true"></div>`
}

/** Single media slot: the photo or a styled placeholder, never an empty hole. */
export function midiaUnicaHtml(campos: Campos, alt: string, classe = "bc-midia"): string {
  return midiaHtml(midiasDe(campos)[0], alt, classe)
}

/** Up to `max` media slots, padded with placeholders so the grid never collapses. */
export function midiasHtml(campos: Campos, min: number, max: number, classe = "bc-midia"): string[] {
  const urls = midiasDe(campos).slice(0, max)
  const saida = urls.map((u) => midiaHtml(u, `Imagem ${altIndice(urls.indexOf(u))}`, classe))
  while (saida.length < min) {
    saida.push(`<div class="${classe} bc-placeholder bc-placeholder-${saida.length % 4}" aria-hidden="true"></div>`)
  }
  return saida
}

function altIndice(i: number): string {
  return String(i + 1)
}

export function rotuloHtml(campos: Campos, classe = "bc-rotulo"): string {
  if (!campos.rotulo) return ""
  const icone = campos.icone ? `<span class="bc-pill-icone">${esc(campos.icone)}</span>` : ""
  return `<span class="${classe}">${icone}${esc(campos.rotulo)}</span>`
}

/** Escolhe o primeiro fundo declarado quando o campo não veio ou não é aceito. */
export function fundoDoTemplate(campos: Campos, permitidos: readonly Fundo[]): Fundo {
  return permitidos.includes(campos.fundo as Fundo) ? (campos.fundo as Fundo) : permitidos[0]
}

export function temTitulo(campos: Campos): boolean {
  return Boolean(campos.titulo && campos.titulo.trim())
}
