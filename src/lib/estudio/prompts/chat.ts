// The editor chat: an instruction over the whole slide or one selected layer returns new
// markup and css for that slide plus a short answer. The pair is sanitised before it reaches
// the editor, and a pair that fails the allowlist is refused instead of applied.

import type { Formato, Marca } from "@/lib/brand-contract"
import { sanitizarCss, sanitizarMarkup } from "@/lib/estudio/doc/sanitizar"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar, listaStrings } from "./comum"
import type { RespostaEdicao } from "./tipos"

export type HistoricoEdicao = { papel: "dono" | "ia"; texto: string }

export type ChatInput = {
  markup: string
  css: string
  /** Full markup of the selected layer when the owner picked one; absent means the whole slide. */
  selecao?: string
  instrucao: string
  historico?: HistoricoEdicao[]
}

export function pedidoChat(m: Marca, f: Formato, input: ChatInput): string {
  const historico = (input.historico ?? [])
    .filter((h) => h.texto.trim())
    .slice(-6)
    .map((h) => `${h.papel === "dono" ? "Dono" : "Editor"}: ${h.texto.trim().slice(0, 300)}`)
  return [
    contratoDaMarca(m, f),
    "",
    historico.length ? `Conversa recente:\n${historico.join("\n")}` : null,
    input.selecao ? `Camada selecionada (altere só ela):\n${input.selecao}` : "Slide inteiro (html do #slide):",
    input.markup,
    "",
    "CSS do slide:",
    input.css,
    "",
    `Instrução do dono: ${input.instrucao}`,
    "",
    "Responda em JSON estrito, sem markdown:",
    '{"html":"html completo do slide ou da camada selecionada","css":"css completo do slide","resposta":"o que mudou, em uma frase"}',
    "Regras: mantenha a estrutura do #slide quando a camada não foi isolada; preserve os textos que a instrução não mandar mudar;",
    "nada de script, iframe, URL externa ou evento inline; só classes e estilos permitidos;",
    "se a instrução pedir dado que a marca não tem, diga na resposta e não invente.",
  ]
    .filter((l): l is string => Boolean(l))
    .join("\n")
}

export function lerEdicao(texto: string): RespostaEdicao | null {
  const bruto = extrairJson(texto)
  if (!bruto) return null
  const html = sanitizarMarkup(typeof bruto.html === "string" ? bruto.html : "")
  const css = sanitizarCss(typeof bruto.css === "string" ? bruto.css : "")
  const resposta = limpar(bruto.resposta, 300)
  if (!html || !css || !resposta) return null
  return { html, css, resposta }
}

/** Short history trimmer: the last six turns, each capped. */
export const historicoCurto = (v: unknown): HistoricoEdicao[] => {
  if (!Array.isArray(v)) return []
  const saida: HistoricoEdicao[] = []
  for (const item of v.slice(-6)) {
    if (!item || typeof item !== "object") continue
    const h = item as Record<string, unknown>
    const texto = limpar(h.texto, 300)
    if (!texto) continue
    saida.push({ papel: h.papel === "dono" ? "dono" : "ia", texto })
  }
  return saida
}

export const limparInstrucao = (v: unknown): string => limpar(v, 600)
export const nomesDoHistorico = (v: unknown): string[] => listaStrings(v, 6, 300)
