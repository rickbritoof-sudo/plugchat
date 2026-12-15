// Slide review: another pass over one finished slide asks whether the text fits, whether the
// fields respect the template and whether anything invented slipped in. The answer can carry
// a corrected markup/css pair, which only replaces the slide when it survives the sanitizer.

import type { Formato, Marca } from "@/lib/brand-contract"
import { sanitizarCss, sanitizarMarkup } from "@/lib/estudio/doc/sanitizar"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar, listaStrings } from "./comum"
import type { PlanoSlide, RespostaRevisao } from "./tipos"

export type RevisaoInput = {
  slide: PlanoSlide
  total: number
  markup: string
  css: string
  avisos?: string[]
}

export function pedidoRevisao(m: Marca, f: Formato, input: RevisaoInput): string {
  return [
    contratoDaMarca(m, f, { slide: input.slide.number, total: input.total }),
    "",
    `Template: ${input.slide.template} (fundo ${input.slide.fundo})`,
    `Campos: ${JSON.stringify(input.slide.campos)}`,
    `Headline: ${input.slide.headline}${input.slide.body ? ` — ${input.slide.body}` : ""}`,
    input.avisos?.length ? `Avisos da geração: ${input.avisos.join(" · ")}` : null,
    "",
    "Confira o slide: texto dentro do espaço, campos coerentes com o template, nada inventado fora dos campos, paleta e zona segura respeitadas.",
    "Responda em JSON estrito, sem markdown:",
    '{"ok":true,"warnings":["aviso curto"],"html":"html corrigido ou vazio","css":"css corrigido ou vazio"}',
    "Regras: ok true quando não há nada a corrigir; até 6 avisos, cada um com até 160 caracteres;",
    "só devolva html e css quando houver correção necessária; html e css completos do slide, sem script, sem URL externa;",
    "não invente números, depoimentos, preços nem promessas; não troque o template.",
  ]
    .filter((l): l is string => Boolean(l))
    .join("\n")
}

export type RevisaoLida = {
  ok: boolean
  warnings: string[]
  html?: string
  css?: string
}

/**
 * Strict reader. `ok` must be a real boolean; an invalid markup or css pair from the model is
 * dropped instead of applied, so a bad correction never overwrites a slide that was fine.
 */
export function lerRevisao(texto: string): RespostaRevisao | null {
  const bruto = extrairJson(texto)
  if (!bruto) return null
  if (typeof bruto.ok !== "boolean") return null
  const warnings = listaStrings(bruto.warnings, 6, 160)
  const saida: RespostaRevisao = { ok: bruto.ok, warnings }

  if (typeof bruto.html === "string" && bruto.html.trim()) {
    const html = sanitizarMarkup(bruto.html)
    const css = typeof bruto.css === "string" ? sanitizarCss(bruto.css) : ""
    if (html && css) {
      saida.html = html
      saida.css = css
    }
  }
  return saida
}

export const lerWarningsRevisao = (texto: string): string[] | null => {
  const r = lerRevisao(texto)
  return r ? r.warnings : null
}

export const limparWarnings = (v: unknown): string[] => listaStrings(v, 6, 160)

export const limparTextoRevisao = (v: unknown): string => limpar(v, 160)
