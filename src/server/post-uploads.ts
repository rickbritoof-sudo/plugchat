import { randomUUID } from "node:crypto"
import { BlobNotFoundError, del, head, issueSignedToken } from "@vercel/blob"
import { CAROUSEL_MAX, CAROUSEL_MIN, isVideoMedia, privatePostMediaPath, supportsUploadCarousel, uploadSpec, type UploadError, type UploadSpec } from "@/lib/post-upload"
import { inspectUpload } from "@/lib/post-upload-inspect"
import { audit, type Actor } from "./coordinator-agents"
import type { Db } from "./db"
import { createDraft, validatePost } from "./posts-write"
import { getPost } from "./social-posts"
import { MEDIA_PREVIEW_TTL, signPrivateMedia } from "./post-media"

type Reservation = { id: string; pathname: string; post_type: string; post_id: string | null; finalized_at: Date | null; created_at: Date }
export type DraftText = { caption: string; hashtags: string; firstComment: string }
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const HOUR = 3600_000
const UPLOAD_TTL = 2 * HOUR
type UploadIssue = { id: string; code: UploadError }
const bad = (code: UploadError, message?: string, issues?: UploadIssue[]) => ({ ok: false as const, code, message, issues })
const ready = (postId: string) => ({ ok: true as const, postId })
const expired = (upload: Reservation) => Date.now() - upload.created_at.getTime() >= 24 * HOUR

export function postUploadsEnabled() {
  return Boolean(process.env.BLOB_WEBHOOK_PUBLIC_KEY && (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN))
}

async function account(db: Db, actor: Actor, accountId: string) {
  if (!UUID.test(accountId)) return null
  const [row] = await db.query<{ platform: string }>(
    "select platform from ig_accounts where id = $1 and user_id = $2", [accountId, actor.userId],
  )
  return row?.platform ?? null
}

export async function beginPostUpload(db: Db, actor: Actor, accountId: string, name: string, type: string, size: number) {
  const platform = await account(db, actor, accountId)
  if (!platform) return bad("notFound")
  if (!postUploadsEnabled()) return bad("unavailable")
  const spec = uploadSpec(platform, type, String(name).slice(-16))
  if (!spec) return bad("format")
  if (!Number.isSafeInteger(size) || size <= 0 || size > spec.maxBytes) return bad("size")

  const id = randomUUID()
  const pathname = `post-media/${id}.${spec.ext}`
  const [reservation] = await db.query<{ created_at: Date }>(
    "insert into post_uploads (id, user_id, account_id, pathname, post_type) values ($1, $2, $3, $4, $5) returning created_at",
    [id, actor.userId, accountId, pathname, type],
  )
  return { ok: true as const, id, pathname, contentType: spec.contentType, validUntil: reservation.created_at.getTime() + UPLOAD_TTL }
}

async function reservations(db: Db, actor: Actor, accountId: string, ids: string[], lock = false) {
  const rows = await db.query<Reservation>(
    `select id, pathname, post_type, post_id, finalized_at, created_at from post_uploads
     where id = any($1::uuid[]) and user_id = $2 and account_id = $3 order by id${lock ? " for update" : ""}`,
    [ids, actor.userId, accountId],
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  // Lock in database order, then restore selection order for the carousel.
  return ids.flatMap((id) => byId.get(id) ?? [])
}

export async function signPostUpload(db: Db, actor: Actor, accountId: string, uploadId: string, pathname: string) {
  if (!postUploadsEnabled() || !UUID.test(uploadId)) return null
  const platform = await account(db, actor, accountId)
  if (!platform) return null
  const [upload] = await reservations(db, actor, accountId, [uploadId.toLowerCase()])
  if (!upload || upload.finalized_at || upload.pathname !== pathname) return null
  const validUntil = upload.created_at.getTime() + UPLOAD_TTL
  const spec = uploadSpec(platform, upload.post_type, pathname)
  if (!spec || validUntil <= Date.now()) return null
  const token = await issueSignedToken({
    pathname, operations: ["put"], allowedContentTypes: [spec.contentType], maximumSizeInBytes: spec.maxBytes,
    validUntil, abortSignal: AbortSignal.timeout(10_000),
  })
  return { token, urlOptions: { validUntil, addRandomSuffix: false, allowOverwrite: false } }
}

async function inspectStored(pathname: string, spec: UploadSpec, platform: string, type: string) {
  const blob = await head(pathname)
  if (blob.pathname !== pathname || privatePostMediaPath(blob.url) !== pathname || blob.contentType !== spec.contentType) return bad("format")
  const readUrl = await signPrivateMedia(blob.url, MEDIA_PREVIEW_TTL)
  const signal = AbortSignal.timeout(20_000)
  let remaining = 24 * 1024 * 1024
  const error = await inspectUpload({
    size: blob.size,
    async read(start, end) {
      const length = end - start
      remaining -= length
      if (remaining < 0) throw new Error("media inspection limit")
      const partial = start !== 0 || end !== blob.size
      const res = await fetch(readUrl, {
        signal, redirect: "error", cache: "no-store",
        headers: partial ? { Range: `bytes=${start}-${end - 1}` } : undefined,
      })
      if (res.status !== (partial ? 206 : 200) || Number(res.headers.get("content-length")) !== length ||
        (partial && res.headers.get("content-range") !== `bytes ${start}-${end - 1}/${blob.size}`)) {
        await res.body?.cancel()
        throw new Error("unexpected media response")
      }
      return new Uint8Array(await res.arrayBuffer())
    },
  }, spec, platform, type)
  return error ? bad(error) : { ok: true as const, url: blob.url }
}

/** Used to recover a completed upload when the browser lost the storage response. */
export async function checkStoredPostUpload(db: Db, actor: Actor, accountId: string, id: string) {
  const platform = await account(db, actor, accountId)
  if (!platform || !UUID.test(id)) return bad("notFound")
  const [upload] = await reservations(db, actor, accountId, [id.toLowerCase()])
  if (!upload || expired(upload)) return bad("notFound")
  const blob = await head(upload.pathname).catch((error: unknown) => bad(error instanceof BlobNotFoundError ? "missing" : "failed"))
  if ("ok" in blob) return blob
  return privatePostMediaPath(blob.url) === upload.pathname && blob.pathname === upload.pathname ? { ok: true as const } : bad("missing")
}

async function verifyUpload(upload: Reservation, platform: string, carousel: boolean) {
  const type = carousel ? (isVideoMedia(upload.pathname) ? "video" : "image") : upload.post_type
  const spec = uploadSpec(platform, type, upload.pathname)
  if (!spec) return bad("format")
  return inspectStored(upload.pathname, spec, platform, type).catch((error: unknown) =>
    bad(error instanceof BlobNotFoundError ? "missing" : "failed"),
  )
}

async function finalized(db: Db, actor: Actor, accountId: string, uploads: Reservation[], carousel: boolean) {
  if (!uploads.some((upload) => upload.finalized_at)) return null
  const postId = uploads[0].post_id
  if (!postId && uploads.every((upload) => upload.finalized_at && !upload.post_id)) return bad("notFound")
  if (!postId || !uploads.every((upload) => upload.finalized_at && upload.post_id === postId)) return bad("used")
  const post = await getPost(db, actor.userId, accountId, postId)
  if (!post) return bad("notFound")
  if (!carousel) return post.type === "carousel" ? bad("used") : ready(postId)
  const sameComposition = post.type === "carousel" && post.media_urls.length === uploads.length &&
    post.media_urls.every((url, i) => new URL(url).pathname === `/${uploads[i].pathname}`)
  return sameComposition ? ready(postId) : bad("used")
}

async function finalizeUploads(db: Db, actor: Actor, accountId: string, ids: string[], carousel: boolean) {
  const platform = await account(db, actor, accountId)
  if (!platform) return bad("notFound")
  if (carousel && !supportsUploadCarousel(platform)) return bad("format")
  const uploads = await reservations(db, actor, accountId, ids)
  if (uploads.length !== ids.length) return bad("notFound")
  const already = await finalized(db, actor, accountId, uploads, carousel)
  if (already) return already
  if (uploads.some(expired)) return bad("notFound", undefined, uploads.filter(expired).map(({ id }) => ({ id, code: "notFound" })))

  const files = await Promise.all(uploads.map((upload) => verifyUpload(upload, platform, carousel)))
  const issues = files.flatMap((file, i) => file.ok ? [] : [{ id: uploads[i].id, code: file.code }])
  if (issues.length) return bad(issues[0].code, undefined, issues)
  const mediaUrls = files.flatMap((file) => file.ok ? [file.url] : [])
  return db.tx(async (tx) => {
    const current = await reservations(tx, actor, accountId, ids, true)
    if (current.length !== ids.length) return bad("notFound")
    const replay = await finalized(tx, actor, accountId, current, carousel)
    if (replay) return replay
    if (current.some(expired)) return bad("notFound")
    const type = carousel ? "carousel" : current[0].post_type
    const result = await createDraft(tx, actor, accountId, { type, mediaUrls }, { createdBy: "panel" })
    if (!result.ok) return bad("failed", result.message)
    const postId = result.post.id
    await tx.query("update post_uploads set post_id = $2, finalized_at = now() where id = any($1::uuid[])", [ids, postId])
    await audit(tx, actor, { action: "post.upload", targetType: "post", targetId: postId, after: { accountId, media: ids.length } })
    return ready(postId)
  })
}

export async function finishPostUpload(db: Db, actor: Actor, accountId: string, id: string) {
  if (!UUID.test(id)) return bad("notFound")
  return finalizeUploads(db, actor, accountId, [id.toLowerCase()], false)
}

/**
 * Hands the composer the media link of one stored upload after the same checks the draft flow
 * makes. The file is marked used so cleanup keeps it while it may belong to a post; a claimed
 * file that no post ever points to is still cleaned up later.
 */
export async function claimPostUpload(db: Db, actor: Actor, accountId: string, id: string) {
  const platform = await account(db, actor, accountId)
  if (!platform || !UUID.test(id)) return bad("notFound")
  const [upload] = await reservations(db, actor, accountId, [id.toLowerCase()])
  if (!upload) return bad("notFound")
  if (upload.finalized_at) return bad("used")
  if (expired(upload)) return bad("notFound")
  const file = await verifyUpload(upload, platform, false)
  if (!file.ok) return file
  const [claimed] = await db.query<{ id: string }>(
    "update post_uploads set finalized_at = now() where id = $1 and user_id = $2 and finalized_at is null returning id",
    [upload.id, actor.userId],
  )
  if (!claimed) return bad("used")
  await audit(db, actor, { action: "post.upload_claim", targetType: "post_upload", targetId: upload.id, after: { accountId } })
  return { ok: true as const, url: file.url, type: upload.post_type }
}

/**
 * Removes a file the owner took back out of the composer. The row goes first, so a claim racing
 * with this call finds nothing to attach; the blob goes after, and one that is already gone is
 * not an error. A file any post points to stays: publishing still needs it.
 */
export async function discardPostUpload(db: Db, actor: Actor, accountId: string, id: string) {
  const platform = await account(db, actor, accountId)
  if (!platform || !UUID.test(id)) return bad("notFound")
  const [upload] = await reservations(db, actor, accountId, [id.toLowerCase()])
  if (!upload) return bad("notFound")
  if (upload.post_id) return bad("used")
  const [used] = await db.query<{ n: number }>(
    `select count(*)::int n from social_posts p, jsonb_array_elements_text(p.media_urls) m
      where p.user_id = $1 and m.value like '%/' || $2`,
    [actor.userId, upload.pathname],
  )
  if (used.n > 0) return bad("used")
  const [removed] = await db.query<{ id: string }>(
    "delete from post_uploads where id = $1 and user_id = $2 and post_id is null returning id",
    [upload.id, actor.userId],
  )
  if (!removed) return bad("used")
  // A blob that storage already dropped is not a failure: the row was the thing to remove.
  try {
    await del([upload.pathname])
  } catch {
    /* already gone */
  }
  await audit(db, actor, { action: "post.upload_discard", targetType: "post_upload", targetId: upload.id, after: { accountId } })
  return { ok: true as const }
}

export async function finishPostCarousel(db: Db, actor: Actor, accountId: string, ids: string[]) {
  if (!Array.isArray(ids) || ids.length < CAROUSEL_MIN || ids.length > CAROUSEL_MAX) return bad("carouselCount")
  if (!ids.every((id) => typeof id === "string" && UUID.test(id))) return bad("notFound")
  const normalized = ids.map((id) => id.toLowerCase())
  if (new Set(normalized).size !== normalized.length) return bad("carouselCount")
  return finalizeUploads(db, actor, accountId, normalized, true)
}

export async function editUploadedDraft(db: Db, actor: Actor, accountId: string, postId: string, type: string, text: DraftText) {
  const platform = await account(db, actor, accountId)
  if (!platform || !UUID.test(postId)) return bad("notFound")
  const [upload] = await db.query<{ pathname: string }>(
    "select pathname from post_uploads where post_id = $1 and user_id = $2 and account_id = $3", [postId, actor.userId, accountId],
  )
  const post = upload && await getPost(db, actor.userId, accountId, postId)
  if (!post || post.status !== "draft") return bad("notFound")
  if (type !== post.type) {
    const spec = uploadSpec(platform, type, upload.pathname)
    if (!spec || post.type === "carousel") return bad("format")
    const check = await inspectStored(upload.pathname, spec, platform, type).catch(() => bad("failed"))
    if (!check.ok) return check
  }
  const input = validatePost({ ...text, type, mediaUrls: post.media_urls }, new Date(), platform)
  if (!input.ok) return bad("failed", input.message)
  return db.tx(async (tx) => {
    const [changed] = await tx.query(
      `update social_posts set type = $4, caption = $5, hashtags = $6, first_comment = $7, updated_at = now()
       where id = $1 and user_id = $2 and ig_account_id = $3 and status = 'draft'
         and date_trunc('milliseconds', updated_at) = $8 returning id`,
      [postId, actor.userId, accountId, type, input.value.caption, input.value.hashtags, input.value.firstComment, post.updated_at],
    )
    if (!changed) return bad("notFound")
    await audit(tx, actor, { action: "post.edit_draft", targetType: "post", targetId: postId, after: { accountId } })
    return { ok: true as const }
  })
}

export async function cleanupAbandonedPostUploads(db: Db) {
  if (!postUploadsEnabled()) return
  // Tokens expire after two hours and finalization after one day. Wait two days before cleanup.
  const expired = await db.query<{ id: string; pathname: string }>(
    `select id, pathname from post_uploads where finalized_at is null
     and created_at < now() - interval '2 days' order by created_at limit 20`,
  )
  // The composer claims a file as soon as it uploads; if the post was never written, the file
  // is kept for a week in case the owner comes back, then removed when no post points to it.
  const claimed = await db.query<{ id: string; pathname: string }>(
    `select u.id, u.pathname from post_uploads u
      where u.finalized_at is not null and u.post_id is null
        and u.created_at < now() - interval '7 days'
        and not exists (
          select 1 from social_posts p, jsonb_array_elements_text(p.media_urls) m
          where m.value like '%/' || u.pathname
        )
      order by u.created_at limit 20`,
  )
  const abandoned = [...expired, ...claimed]
  if (!abandoned.length) return
  await del(abandoned.map((row) => row.pathname))
  await db.query("delete from post_uploads where id = any($1::uuid[])", [abandoned.map((row) => row.id)])
}
