"use server"

import { refresh } from "next/cache"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { createDraft } from "@/server/posts-write"
import { criarJob, gerarArtes, marcarRascunho, salvarAjustes, salvarFotoSlide, type ArteCriada, type JobCriado, type Midia } from "@/server/estudio/jobs"
import { adaptarJob, criarCampanha, type CampanhaCriada } from "@/server/estudio/jobs"
import type { Ajustes } from "@/lib/estudio/ajustes"
import { gerarFotos, type FotosCriadas } from "@/server/estudio/fotos"
import { beginPostUpload, claimPostUpload, discardPostUpload } from "@/server/post-uploads"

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
  | { ok: true; media: Midia; status: string; pendentes: number[] }
  | { ok: false; error: string; code?: string }

/**
 * The photos are a second request, called after the owner read the text. One image per
 * slide, two in flight, capped at four slides; a partial failure keeps the URLs already
 * obtained and returns the pending slide indexes. The job claims the work before any call,
 * and a total failure puts the job back in `copy` without spending another piece.
 */
export async function gerarArteAction(input: { jobId: string }): Promise<ArteResult> {
  const { db, actor } = await dono()
  const r = await gerarArtes(db, actor, { id: String(input.jobId ?? "").slice(0, 40) })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, media: r.arte.media, status: r.arte.status, pendentes: r.arte.pendentes }
}

/** One slide's photo, uploaded through the browser compressor and our own image store. */
export async function salvarFotoSlideAction(input: { jobId: string; indice: number; url: string }): Promise<ArteResult> {
  const { db, actor } = await dono()
  const r = await salvarFotoSlide(db, actor, {
    id: String(input.jobId ?? "").slice(0, 40),
    indice: Number(input.indice),
    url: String(input.url ?? "").slice(0, 120),
  })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  const arte: ArteCriada = r.arte
  return { ok: true, media: arte.media, status: arte.status, pendentes: arte.pendentes }
}

/**
 * The composed JPEG takes the same signed-upload path as any post image: reserve, PUT to the
 * handle route, then claim. Kept here so the studio never imports another route's actions.
 */
export async function iniciarUploadAction(accountId: string, name: string, size: number) {
  const { db, actor } = await dono()
  return beginPostUpload(db, actor, String(accountId ?? "").slice(0, 40), String(name ?? "peca.jpg").slice(-16), "image", Number(size))
}

export async function reivindicarUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await dono()
  return claimPostUpload(db, actor, String(accountId ?? "").slice(0, 40), String(uploadId ?? "").slice(0, 40))
}

/** A claim that never became a draft is taken back out, so the blob does not sit for a week. */
export async function descartarUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await dono()
  return discardPostUpload(db, actor, String(accountId ?? "").slice(0, 40), String(uploadId ?? "").slice(0, 40))
}

export type FotosResult =
  | { ok: true; fotos: FotosCriadas }
  | { ok: false; error: string; code?: string }

export type AjustesResult =
  | { ok: true; ajustes: Ajustes }
  | { ok: false; error: string; code?: string }

/**
 * The drag handles save on their own, after a short pause. The server clamps to the safe
 * zone, so a client that lies about the offsets still cannot move text off the sheet.
 */
export async function salvarAjustesAction(input: { jobId: string; ajustes: Ajustes }): Promise<AjustesResult> {
  const { db, actor } = await dono()
  const r = await salvarAjustes(db, actor, {
    id: String(input.jobId ?? "").slice(0, 40),
    ajustes: input.ajustes,
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ajustes: r.ajustes }
}

export type CampanhaResult =
  | { ok: true; campanha: CampanhaCriada }
  | { ok: false; error: string; code?: string }

/**
 * One idea, three formats, in one request. The campaign is paid upfront, so a refusal comes
 * before any row exists; each job then asks its own copy door in parallel (~5 s for all three).
 */
export async function criarCampanhaAction(input: {
  accountId: string
  brandKitId: string
  ideia: string
}): Promise<CampanhaResult> {
  const { db, actor } = await dono()
  const r = await criarCampanha(db, actor, {
    accountId: String(input.accountId ?? "").slice(0, 40),
    brandKitId: String(input.brandKitId ?? "").slice(0, 40),
    idea: String(input.ideia ?? "").slice(0, 600),
  })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, campanha: r.campanha }
}

/**
 * One piece, another canvas. No door and no ceiling: the copy and the photo are already in
 * the row. The answer carries the new job, which the screen opens by id.
 */
export async function adaptarAction(input: { jobId: string; brandKitId: string; format: string }): Promise<PecaResult> {
  const { db, actor } = await dono()
  const r = await adaptarJob(db, actor, {
    jobId: String(input.jobId ?? "").slice(0, 40),
    brandKitId: String(input.brandKitId ?? "").slice(0, 40),
    format: String(input.format ?? "").slice(0, 20),
  })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, job: r.job }
}

/**
 * The scene photo. The image travels as a data URL already downscaled in the browser: the
 * server never receives a 6 MB file, and the vision door reads 768 px as well as 4000.
 */
export async function gerarFotosAction(input: {
  accountId: string
  brandKitId: string
  imagem: string
  cena: string
}): Promise<FotosResult> {
  const { db, actor } = await dono()
  const r = await gerarFotos(db, actor, {
    accountId: String(input.accountId ?? "").slice(0, 40),
    brandKitId: String(input.brandKitId ?? "").slice(0, 40),
    imagem: String(input.imagem ?? ""),
    cena: String(input.cena ?? "").slice(0, 200),
  })
  refresh()
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, fotos: r.fotos }
}

/**
 * The image draft: the composed JPEGs have already been uploaded and claimed, so this only
 * writes the post that points at them. Instagram refuses anything that is not an image here;
 * the claim is what proves the files belong to this account, not pasted links.
 */
export async function salvarImagemAction(input: {
  accountId: string
  jobId: string
  caption: string
  hashtags: string
  mediaUrls: string[]
}): Promise<Result & { postId?: string }> {
  const { db, actor } = await dono()

  const urls = Array.isArray(input.mediaUrls)
    ? input.mediaUrls.filter((u): u is string => typeof u === "string" && u.length > 0).slice(0, 10)
    : []
  if (!urls.length) return { ok: false, error: "the piece has no media", code: "no_media" }

  const r = await createDraft(db, actor, String(input.accountId ?? "").slice(0, 40), {
    type: urls.length > 1 ? "carousel" : "image",
    mediaUrls: urls.map((u) => u.slice(0, 2000)),
    caption: String(input.caption ?? "").slice(0, 5000),
    hashtags: String(input.hashtags ?? "").slice(0, 2000),
    firstComment: "",
  }, { createdBy: "panel" })

  if (!r.ok) return { ok: false, error: r.message, code: r.code }

  await marcarRascunho(db, actor, String(input.jobId ?? "").slice(0, 40), r.post.id)
  refresh()
  return { ok: true, postId: r.post.id }
}

/**
 * The text draft. A Facebook Page and a Threads profile accept it without media; Instagram
 * takes the image path above, after the upload is claimed.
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
