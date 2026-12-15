// Creation questions: when the brief is too short to plan a piece, the text door asks three
// to five questions whose answers actually change the plan. The parser fails closed: fewer
// than three usable questions is not a questionnaire, it is the model stalling.

import type { Formato, Marca } from "@/lib/brand-contract"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar } from "./comum"
import type { PerguntaCriacao } from "./tipos"

export function pedidoPerguntas(m: Marca, f: Formato, ideia: string): string {
  return [
    contratoDaMarca(m, f),
    "",
    `Pauta curta: ${ideia}`,
    "Faça de 3 a 5 perguntas objetivas cujas respostas mudam de fato esta peça (público, oferta, prova, chamada).",
    "Não pergunte nada que a marca já responda acima. Cada pergunta cabe em uma linha; a dica é opcional e curta.",
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"perguntas":[{"id":"publico","pergunta":"Para quem é esta peça?","dica":"ex.: turma da manhã"}]}',
    "Regras: id em snake_case com até 24 letras; no máximo 5 perguntas; nada de pergunta de sim/não sem exemplo.",
  ].join("\n")
}

export function lerPerguntas(texto: string): PerguntaCriacao[] | null {
  const bruto = extrairJson(texto)
  if (!bruto || !Array.isArray(bruto.perguntas)) return null
  const saida: PerguntaCriacao[] = []
  const vistos = new Set<string>()
  for (const item of bruto.perguntas.slice(0, 5)) {
    if (!item || typeof item !== "object") continue
    const p = item as Record<string, unknown>
    const pergunta = limpar(p.pergunta, 160)
    const idBruto = limpar(p.id, 24).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "")
    if (!pergunta || !idBruto || vistos.has(idBruto)) continue
    vistos.add(idBruto)
    const dica = limpar(p.dica, 80)
    saida.push({ id: idBruto, pergunta, ...(dica ? { dica } : {}) })
  }
  return saida.length >= 3 ? saida : null
}
