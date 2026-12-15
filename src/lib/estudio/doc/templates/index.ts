// The catalogue of fifteen archetypes: seven covers, seven bodies, one closing slide. The
// order follows the narrative arc the creation flow uses to pick templates for a piece.

import type { TemplateDef, TemplateId, TemplateKind } from "../tipos"
import { CAPAS } from "./capas"
import { MIOLOS } from "./miolos"
import { FINS } from "./fins"

export const TEMPLATES: readonly TemplateDef[] = [...CAPAS, ...MIOLOS, ...FINS]

export const TEMPLATE_POR_ID: Readonly<Record<TemplateId, TemplateDef>> = Object.fromEntries(
  TEMPLATES.map((t) => [t.id, t]),
) as Record<TemplateId, TemplateDef>

export function templatePorId(id: unknown): TemplateDef | null {
  return typeof id === "string" && Object.hasOwn(TEMPLATE_POR_ID, id)
    ? TEMPLATE_POR_ID[id as TemplateId]
    : null
}

export function templatesPorKind(kind: TemplateKind): TemplateDef[] {
  return TEMPLATES.filter((t) => t.kind === kind)
}

/** The closing slide is always the last one; a template list without it is incomplete. */
export const TEMPLATE_FIM: TemplateId = "fim-chamada"
