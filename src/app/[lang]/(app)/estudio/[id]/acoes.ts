"use server"

import { refresh } from "next/cache"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { createDraft } from "@/server/posts-write"
import { criarJob, gerarArte, marcarRascunho, type JobCriado } from "@/server/estudio/jobs"

export type Result = { ok: true } | { ok: false; error: string; code?: string }
export type PecaResult = { ok: true; job: JobCriado } | { ok: false; error: string; code?: string }

async function dono() {
  const user = await requireUser()
  const db = await getDb()
  const actor: Actor = { userId: user.id, keyId: null, keyName: "panel" }
  return { db, actor }
}

/**
 * The copy is made here, in the request (~5 s measured). The art is a second call, so the
 * owner reads the text before spending 30 s on an image. The ceiling is debited by the job
 * insert itself — see `criarJob`.
 */
export async function criarPecaAction(input: {
  accountId: string
  brandKitId: string
  format: string
  idea: string
  slideCount: number
}): Promise<PecaResult> {
  const { db, actor } = await dono()
  const r = await criarJob(db, actor, {
    accountId: String(input.accountId ?? "").slice(0, 40),
    brandKitId: String(input.brandKitId ?? "").slice(0, 40),
    format: String(input.format ?? "").slice(0, 20),
    idea: String(input.idea ?? "").slice(0, 600),
    slideCount: Number(input.slideCount) || 1,
  })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, job: r.job }
}

export type ArteResult =
  | { ok: true; media: string[]; status: string }
  | { ok: false; error: string; code?: string }

/**
 * The photo is a second request, called after the owner read the text. It takes ~24 s at
 * the door, so the button says so; the job claims the work before the call, and a failure
 * puts the job back in `copy` without spending another piece from the ceiling.
 */
export async function gerarArteAction(input: { jobId: string }): Promise<ArteResult> {
  const { db, actor } = await dono()
  const r = await gerarArte(db, actor, { id: String(input.jobId ?? "").slice(0, 40) })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, media: r.arte.media, status: r.arte.status }
}

/**
 * The draft is the only thing the studio writes to the conveyor. A text draft is what a
 * Facebook Page and a Threads profile accept without media; an Instagram feed needs a JPEG,
 * and that is the next slice (canvas + signed upload), not this one.
 */
export async function salvarRascunhoAction(input: {
  accountId: string
  jobId: string
  caption: string
  hashtags: string
}): Promise<Result & { postId?: string }> {
  const { db, actor } = await dono()

  const [conta] = await db.query<{ platform: string }>(
    `select platform from ig_accounts where id = $1 and user_id = $2`,
    [String(input.accountId ?? "").slice(0, 40), actor.userId],
  )
  if (!conta) return { ok: false, error: "not found", code: "not_found" }
  if (conta.platform === "instagram" || conta.platform === "instagram_fb") {
    return { ok: false, error: "this account publishes images only", code: "needs_image" }
  }

  const r = await createDraft(db, actor, input.accountId, {
    type: "text",
    mediaUrls: [],
    caption: String(input.caption ?? "").slice(0, 5000),
    hashtags: String(input.hashtags ?? "").slice(0, 2000),
    firstComment: "",
  }, { createdBy: "panel" })

  if (!r.ok) return { ok: false, error: r.message, code: r.code }

  await marcarRascunho(db, actor, String(input.jobId ?? "").slice(0, 40), r.post.id)
  refresh()
  return { ok: true, postId: r.post.id }
}
