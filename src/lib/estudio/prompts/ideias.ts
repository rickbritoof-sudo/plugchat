// "Surpreenda-me": three short briefs for the same brand and format. It is a cheap text
// call with no job and no piece from the ceiling; the parser fails closed when it does not
// get three distinct, usable briefs.

import type { Formato, Marca } from "@/lib/brand-contract"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar } from "./comum"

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
