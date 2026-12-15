// Caption, hashtags and prompt refinement: the small text helpers of the editor. Each one
// answers strict JSON and each reader fails closed on an empty answer.

import type { Formato, Marca } from "@/lib/brand-contract"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar, normalizarHashtags } from "./comum"
import type { RespostaLegenda, RespostaRefino } from "./tipos"

export function pedidoLegenda(
  m: Marca,
  f: Formato,
  input: { ideia: string; atual?: string; slides?: string[] },
): string {
  return [
    contratoDaMarca(m, f),
    "",
    `Pauta: ${input.ideia}`,
    input.slides?.length ? `Texto dos slides: ${input.slides.join(" · ")}` : null,
    input.atual ? `Legenda atual (melhore sem perder o sentido): ${input.atual}` : null,
    "",
    "Responda em JSON estrito, sem markdown:",
    '{"caption":"legenda do post","hashtags":["#a","#b"]}',
    "Regras: legenda até 2200 caracteres falando com uma pessoa; primeira linha é o gancho;",
    "no máximo 6 hashtags, cada uma começando com #; nada de emoji decorativo; nada de promessa que a marca não possa cumprir.",
  ]
    .filter((l): l is string => Boolean(l))
    .join("\n")
}

export function lerLegenda(texto: string): RespostaLegenda | null {
  const bruto = extrairJson(texto)
  if (!bruto) return null
  const caption = typeof bruto.caption === "string" ? bruto.caption.trim().slice(0, 2200) : ""
  if (!caption) return null
  return { caption, hashtags: normalizarHashtags(bruto.hashtags) }
}

export type AlvoRefino = "legenda" | "imagem" | "edicao"

export function pedidoRefino(m: Marca, f: Formato, alvo: AlvoRefino, texto: string): string {
  const objetivo: Record<AlvoRefino, string> = {
    legenda: "legenda de post",
    imagem: "briefing visual de imagem, sem letras nem logotipo",
    edicao: "instrução de edição do slide no editor",
  }
  return [
    contratoDaMarca(m, f),
    "",
    `Reescreva o pedido abaixo como um ${objetivo[alvo]} mais claro e específico, sem mudar a intenção do dono.`,
    `Pedido original: ${texto}`,
    "",
    "Responda em JSON estrito, sem markdown:",
    '{"prompt":"versão melhorada"}',
    "Regras: até 600 caracteres; uma só intenção; nada de dados inventados.",
  ].join("\n")
}

export function lerRefino(texto: string): RespostaRefino | null {
  const bruto = extrairJson(texto)
  if (!bruto) return null
  const prompt = limpar(bruto.prompt, 600)
  return prompt ? { prompt } : null
}
