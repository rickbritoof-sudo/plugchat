"use server"

// Server actions of the creation screen. Each one opens the panel session, calls the editor
// server and returns the plain job view the client keeps in state while it polls.

import { refresh } from "next/cache"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import {
  criarJobEditor, lerDocJob, listarJobsEditor, perguntasDeCriacao, sugerirIdeias,
  type CriarJobEditorInput, type JobDocView,
} from "@/server/estudio/editor"
import { avancarJob } from "@/server/estudio/execucao"
import { formatoPorId } from "@/lib/brand-contract"

export type CriarFalha = { ok: false; error: string; code?: string }
export type CriarJobResult = { ok: true; job: JobDocView } | CriarFalha

async function dono() {
  const user = await requireUser()
  const db = await getDb()
  const actor: Actor = { userId: user.id, keyId: null, keyName: "panel" }
  return { db, actor }
}

export async function sugerirIdeiasAction(input: {
  brandKitId: string
  format: string
}): Promise<{ ok: true; ideias: string[] } | CriarFalha> {
  const { db, actor } = await dono()
  const r = await sugerirIdeias(db, actor, {
    brandKitId: String(input?.brandKitId ?? "").slice(0, 40),
    format: String(input?.format ?? "").slice(0, 30),
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ideias: r.ideias }
}

export async function perguntasAction(input: {
  brandKitId: string
  format: string
  idea: string
}): Promise<{ ok: true; perguntas: { id: string; pergunta: string; dica?: string }[] } | CriarFalha> {
  const { db, actor } = await dono()
  const r = await perguntasDeCriacao(db, actor, {
    brandKitId: String(input?.brandKitId ?? "").slice(0, 40),
    format: String(input?.format ?? "").slice(0, 30),
    idea: String(input?.idea ?? "").slice(0, 600),
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, perguntas: r.perguntas }
}

/** The failure codes that happen AFTER the row was opened: the piece is already debited. */
const ESTAGIO_FALHOU = new Set(["bad_answer", "door_failed", "art_running", "plan_running", "slides_running"])

/**
 * Opens the job (one piece off the ceiling) and runs its first stage. A stage failure still
 * leaves a row; the screen needs that row to show the failure and resume without paying again,
 * so the newest job of the brand is returned when it matches this order.
 */
export async function criarPostAction(input: CriarJobEditorInput): Promise<CriarJobResult> {
  const { db, actor } = await dono()
  const limpo: CriarJobEditorInput = {
    accountId: String(input?.accountId ?? "").slice(0, 40),
    brandKitId: String(input?.brandKitId ?? "").slice(0, 40),
    format: String(input?.format ?? "").slice(0, 30),
    idea: String(input?.idea ?? "").slice(0, 600),
    slideCount: Number(input?.slideCount) || 1,
    mode: input?.mode === "editavel" ? "editavel" : "zero",
    quality: input?.quality === "pro" ? "pro" : "fast",
    briefing: Array.isArray(input?.briefing) ? input.briefing.slice(0, 5) : [],
    confirmados: input?.confirmados,
    anexos: Array.isArray(input?.anexos) ? input.anexos.slice(0, 12) : [],
    estiloId: typeof input?.estiloId === "string" && input.estiloId ? input.estiloId.slice(0, 40) : null,
  }
  const r = await criarJobEditor(db, actor, limpo)
  if (r.ok) {
    refresh()
    return { ok: true, job: r.job }
  }
  if (ESTAGIO_FALHOU.has(r.code)) {
    const [recente] = await listarJobsEditor(db, actor, limpo.brandKitId, 1)
    const formato = formatoPorId(limpo.format)
    if (recente && formato && recente.format === formato.id && recente.idea.trim() === limpo.idea.trim()) {
      refresh()
      return { ok: true, job: recente }
    }
  }
  return { ok: false, error: r.message, code: r.code }
}

/** The single advance entry: plans, draws the pending slides or resumes zero mode. */
export async function avancarPostAction(input: { jobId: string }): Promise<CriarJobResult> {
  const { db, actor } = await dono()
  const r = await avancarJob(db, actor, String(input?.jobId ?? "").slice(0, 40))
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, job: r.job }
}

/** Read-only poll used by the screen while a stage is running. Never refreshes the route. */
export async function lerPostAction(input: { jobId: string }): Promise<CriarJobResult> {
  const { db, actor } = await dono()
  const job = await lerDocJob(db, actor, String(input?.jobId ?? "").slice(0, 40))
  if (!job) return { ok: false, error: "job not found", code: "not_found" }
  return { ok: true, job }
}
