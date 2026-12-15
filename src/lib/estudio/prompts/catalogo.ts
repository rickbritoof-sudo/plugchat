// Which templates exist, what each one is for and which of them can be offered for this piece.
// A template is offered only when the piece can satisfy its hard requirements: confirmed
// numbers, confirmed testimonials or a pile of owner photos. Offering a template the server
// cannot fill would make the model choose a slide that fails at render time.

import { TEMPLATES } from "@/lib/estudio/doc/templates"
import type { Requisito, TemplateDef, TemplateKind } from "@/lib/estudio/doc/tipos"
import type { Disponibilidade } from "./tipos"

export const DISPONIBILIDADE_PADRAO: Disponibilidade = {
  imagem: true,
  imagens: false,
  numeros: false,
  depoimentos: false,
}

/** Templates whose media slots need more than one photo even if `requisitos` is silent. */
export function exigeImagens(tpl: TemplateDef): boolean {
  return tpl.requisitos.includes("imagens") || tpl.ativos.some((a) => a.min > 1)
}

export function requisitosDe(tpl: TemplateDef): Requisito[] {
  const req = new Set<Requisito>(tpl.requisitos)
  if (exigeImagens(tpl)) req.add("imagens")
  return [...req]
}

export function templateDisponivel(tpl: TemplateDef, d: Disponibilidade): boolean {
  return requisitosDe(tpl).every((r) => d[r])
}

export function templatesDisponiveis(d: Disponibilidade): TemplateDef[] {
  return TEMPLATES.filter((t) => templateDisponivel(t, d))
}

function camposDoTemplate(tpl: TemplateDef): string {
  return tpl.campos
    .map((c) => `${c.name}${c.obrigatorio ? "*" : ""}: ${c.hint}`)
    .join("; ")
}

/** The catalogue block injected in the plan prompt, one line per available archetype. */
export function catalogoParaPrompt(d: Disponibilidade): string {
  const linhas: string[] = []
  for (const tpl of templatesDisponiveis(d)) {
    const req = requisitosDe(tpl)
    const midias = tpl.ativos.length
      ? ` Mídia (${tpl.ativos.map((a) => `${a.min}-${a.max} ${a.kinds.join("/")}: ${a.hint}`).join(" | ")}).`
      : ""
    const exigencia = req.length ? ` Exige: ${req.join(", ")}.` : ""
    linhas.push(
      `- ${tpl.id} [${tpl.kind}] ${tpl.nome}. Quando: ${tpl.quando} Fundos: ${tpl.fundos.join(", ")}. Campos: ${camposDoTemplate(tpl)}.${midias}${exigencia}`,
    )
  }
  return linhas.join("\n")
}

export function templatesPorKindDisponiveis(kind: TemplateKind, d: Disponibilidade): TemplateDef[] {
  return templatesDisponiveis(d).filter((t) => t.kind === kind)
}
