import { issueSignedToken, presignUrl } from "@vercel/blob"
import { privatePostMediaPath } from "@/lib/post-upload"
import type { Db } from "./db"

const MINUTE = 60_000
export const MEDIA_PREVIEW_TTL = 5 * MINUTE
export const MEDIA_PUBLISH_TTL = 60 * MINUTE

export async function signPrivateMedia(url: string, ttl: number) {
  const pathname = privatePostMediaPath(url)
  if (!pathname) throw new Error("private post media is unavailable")
  const validUntil = Date.now() + ttl
  const token = await issueSignedToken({ pathname, operations: ["get"], validUntil, abortSignal: AbortSignal.timeout(10_000) })
  const { presignedUrl } = await presignUrl(token, { pathname, operation: "get", access: "private", validUntil })
  if (new URL(presignedUrl).origin !== new URL(url).origin) throw new Error("private post media is unavailable")
  return presignedUrl
}

/**
 * The first private upload in the list that this owner does not actually have, or null when
 * every one of them is theirs. Called before a post is written, so a link copied from another
 * account is refused at that moment instead of failing much later, inside publishing. A row is
 * enough: the upload-finalizing flow writes the draft before it marks its own rows finalized,
 * and asking storage for a signature still requires a finalized one.
 */
export async function unownedPrivateMedia(db: Db, userId: string, urls: string[]): Promise<number | null> {
  const paths = urls.map(privatePostMediaPath)
  const wanted = [...new Set(paths.filter((path): path is string => Boolean(path)))]
  if (!wanted.length) return null
  const uploads = await db.query<{ pathname: string }>(
    "select pathname from post_uploads where user_id = $1 and pathname = any($2::text[])",
    [userId, wanted],
  )
  const owned = new Set(uploads.map(({ pathname }) => pathname))
  const index = paths.findIndex((path) => path && !owned.has(path))
  return index < 0 ? null : index
}

/**
 * Existing link-based posts bypass Blob. Sign only private uploads that belong to this owner:
 * a duplicate, a second destination or a post written right after the upload reuses the same
 * file, so the check is on the owner, not on one post.
 */
export async function signPostMedia(
  db: Db, userId: string, post: { id: string; ig_account_id: string; media_urls: string[] }, ttl: number,
) {
  const paths = post.media_urls.map(privatePostMediaPath)
  if (!paths.some(Boolean)) return post.media_urls
  const wanted = [...new Set(paths.filter((path): path is string => Boolean(path)))]
  const uploads = await db.query<{ pathname: string }>(
    "select pathname from post_uploads where user_id = $1 and finalized_at is not null and pathname = any($2::text[])",
    [userId, wanted],
  )
  const owned = new Set(uploads.map(({ pathname }) => pathname))
  if (paths.some((path) => path && !owned.has(path))) throw new Error("private post media is unavailable")
  return Promise.all(post.media_urls.map((url, i) => paths[i] ? signPrivateMedia(url, ttl) : url))
}
