// "Surpreenda-me": three short briefs for the same brand and format. It is a cheap text
// call with no job and no piece from the ceiling; the parser fails closed when it does not
// get three distinct, usable briefs.
//
// The idea wall asks a different question: six brand-level suggestions with a kind, a hook,
// a reason and a photo query, stored in `content_ideas` so the next page view does not pay
// the door again. Same door, same fail-closed parser.

import { FORMATOS, type Formato, type Marca } from "@/lib/brand-contract"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar } from "./comum"

export const IDEIAS_MURAL = 6
export const TIPOS_IDEIA = ["opportunity", "date", "trend", "offer"] as const
export type TipoIdeia = (typeof TIPOS_IDEIA)[number]

export type SugestaoIdeia = {
  kind: TipoIdeia
  title: string
  hook: string
  reason: string
  image_query: string
}

export const LIMITE_IDEIA = {
  title: 90,
  hook: 180,
  reason: 240,
  image_query: 140,
} as const

export function pedidoSugestoes(m: Marca): string {
  return [
    contratoDaMarca(m, FORMATOS["feed-4x5"]),
    "",
    "Sugira 6 pautas de conteúdo diferentes para o mural de inspiração desta marca.",
    "Cada pauta tem um tipo: opportunity (uma oportunidade de venda ou um assunto do dia a dia), date (uma data ou ocasião do calendário), trend (um formato ou assunto em alta) ou offer (uma oferta ou condição especial).",
    "Varie os tipos: pelo menos um de cada e no máximo dois de cada.",
    `O title tem até ${LIMITE_IDEIA.title} caracteres; o hook é a primeira linha que prende o leitor, até ${LIMITE_IDEIA.hook} caracteres; o reason explica por que agora, até ${LIMITE_IDEIA.reason} caracteres; image_query descreve a foto sem texto, até ${LIMITE_IDEIA.image_query} caracteres.`,
    "Nada de preço, data, número ou promessa que a marca não tenha dito acima.",
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"ideias":[{"kind":"opportunity","title":"...","hook":"...","reason":"...","image_query":"..."}]}',
    "Regras: exatamente 6 objetos, títulos distintos, no idioma da marca (Idioma da peça), sem hashtags, sem emoji, sem numeração.",
  ].join("\n")
}

export function lerSugestoes(texto: string): SugestaoIdeia[] | null {
  const bruto = extrairJson(texto)
  const lista = Array.isArray(bruto?.ideias) ? bruto.ideias : null
  if (!lista) return null
  const saida: SugestaoIdeia[] = []
  const vistos = new Set<string>()
  for (const item of lista.slice(0, 12)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    const o = item as Record<string, unknown>
    const title = limpar(o.title, LIMITE_IDEIA.title)
    const hook = limpar(o.hook, LIMITE_IDEIA.hook)
    const reason = limpar(o.reason, LIMITE_IDEIA.reason)
    const image_query = limpar(o.image_query ?? o.imageQuery, LIMITE_IDEIA.image_query)
    if (title.length < 3 || hook.length < 8 || reason.length < 8) continue
    const kind: TipoIdeia = (TIPOS_IDEIA as readonly string[]).includes(String(o.kind))
      ? (o.kind as TipoIdeia)
      : "opportunity"
    const chave = title.toLocaleLowerCase("pt-BR")
    if (vistos.has(chave)) continue
    vistos.add(chave)
    saida.push({ kind, title, hook, reason, image_query })
    if (saida.length === IDEIAS_MURAL) break
  }
  return saida.length === IDEIAS_MURAL ? saida : null
}

/**
 * The photo of one idea for the mural card: the `image_query` the text door suggested,
 * wrapped in the brand's visual DNA. Neutral like the card art — the door likes scenes, and
 * image models still invent lettering — with no headline, no safe zone and no format canvas.
 * An idea with an empty query falls back to its title so the door is never sent an empty subject.
 */
export function pedidoFotoIdeia(
  m: Marca,
  ideia: { title: string; image_query: string },
): string {
  const consulta =
    limpar(ideia.image_query, LIMITE_IDEIA.image_query) || limpar(ideia.title, LIMITE_IDEIA.title)
  const estilo = m.visual_style
    ? `Estilo visual da marca: ${m.visual_style}${m.visual_description ? ` — ${m.visual_description}` : ""}.`
    : m.visual_description
      ? `Estilo visual da marca: ${m.visual_description}.`
      : null
  return [
    // 4:5 is the card's crop: the photo arrives in the shape the mural shows it.
    `Fotografia editorial em formato 4:5: ${consulta}.`,
    estilo,
    `Paleta da marca: ${m.colors.primary}, ${m.colors.secondary}, ${m.colors.accent}.`,
    "Luz natural, foco nítido, composição limpa, sem texto, sem letras, sem logotipo, sem marca d'água.",
  ]
    .filter((l): l is string => Boolean(l))
    .join(" ")
}

export function pedidoIdeias(m: Marca, f: Formato): string {
  return [
    contratoDaMarca(m, f),
    "",
    "Sugira 3 pautas curtas e diferentes para UMA peça neste formato.",
    "Cada pauta tem até 110 caracteres, é uma frase concreta com um assunto ou um convite, aproveita o que a marca é e não repete a abordagem das outras duas.",
    "Nada de preço, data, número ou promessa que a marca não tenha dito acima.",
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"ideias":["pauta 1","pauta 2","pauta 3"]}',
    "Regras: exatamente 3 textos em português do Brasil, sem hashtags, sem emoji, sem numeração.",
  ].join("\n")
}

export function lerIdeias(texto: string): string[] | null {
  const bruto = extrairJson(texto)
  if (!bruto || !Array.isArray(bruto.ideias)) return null
  const saida: string[] = []
  for (const item of bruto.ideias.slice(0, 5)) {
    if (typeof item !== "string") continue
    const ideia = limpar(item, 160)
    if (ideia.length < 8 || saida.includes(ideia)) continue
    saida.push(ideia)
    if (saida.length === 3) break
  }
  return saida.length === 3 ? saida : null
}
