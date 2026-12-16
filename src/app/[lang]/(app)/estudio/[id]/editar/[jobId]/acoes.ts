"use server"

// Server actions of the layer editor. The document arrives as the full slide list so
// duplicate, remove and reorder are persisted in one round trip; the server sanitizes every
// slide again and returns the job view the client keeps in state.

import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { redimensionarDoc, salvarDoc, type JobDocView } from "@/server/estudio/editor"

export type EditorFalha = { ok: false; error: string; code?: string }
export type EditorJobResult = { ok: true; job: JobDocView } | EditorFalha

async function dono() {
  const user = await requireUser()
  const db = await getDb()
  const actor: Actor = { userId: user.id, keyId: null, keyName: "panel" }
  return { db, actor }
}

export async function salvarEditorAction(input: {
  jobId: string
  slides?: unknown
  caption?: unknown
  hashtags?: unknown
}): Promise<EditorJobResult> {
  const { db, actor } = await dono()
  const r = await salvarDoc(db, actor, {
    jobId: String(input?.jobId ?? "").slice(0, 40),
    slides: input?.slides,
    caption: input?.caption,
    hashtags: input?.hashtags,
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, job: r.job }
}

export async function redimensionarEditorAction(input: {
  jobId: string
  format: string
}): Promise<EditorJobResult> {
  const { db, actor } = await dono()
  const r = await redimensionarDoc(db, actor, {
    jobId: String(input?.jobId ?? "").slice(0, 40),
    format: String(input?.format ?? "").slice(0, 30),
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, job: r.job }
}
