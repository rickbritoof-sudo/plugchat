"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { approvePost, createDraft, createDraftGroup, deletePost } from "@/server/posts-write"
import { cancelSchedule, scheduleFromPanel } from "@/server/posts-schedule"
import { secrets } from "@/server/config"
import { zoneParts, zonedToUtc } from "@/lib/timezone"
import { runPostQueue } from "@/server/worker"
import { setSwitch, SWITCH_MODULES, type SwitchModule } from "@/server/switches"
import { beginPostUpload, checkStoredPostUpload, claimPostUpload, discardPostUpload, editUploadedDraft, finishPostCarousel, finishPostUpload, type DraftText } from "@/server/post-uploads"

export type Result = { ok: true } | { ok: false; error: string; code?: string }

/** The owner on the page. Only the owner's own accounts are reachable. */
async function owner(accountId: string) {
  const user = await requireUser()
  const db = await getDb()
  const [acc] = await db.query<{ id: string }>(`select id from ig_accounts where id::text = $1 and user_id = $2`, [String(accountId).slice(0, 40), user.id])
  const actor: Actor = { userId: user.id, keyId: null, keyName: "panel" }
  return { db, actor, user, accountId: acc?.id ?? null }
}

const done = (r: { ok: true } | { ok: false; message: string; code?: string }): Result => {
  refresh()
  return r.ok ? { ok: true } : { ok: false, error: r.message, code: r.code }
}

/** What the panel typed: a wall clock (no offset) means the owner's zone; an ISO instant is kept. */
function toInstant(raw: string, timeZone: string): string | null {
  const text = String(raw ?? "").trim().slice(0, 40)
  if (!text) return null
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const at = new Date(text)
    return Number.isNaN(at.getTime()) ? null : at.toISOString()
  }
  return zonedToUtc(text, timeZone)?.toISOString() ?? null
}
const NOT_FOUND: Result = { ok: false, error: "not found" }

export async function createDraftAction(accountId: string, input: { type: string; mediaUrls: string; caption: string; hashtags: string; firstComment: string }, destinationIds: string[] = []): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const mediaUrls = String(input.mediaUrls ?? "").split(/\s+/).filter(Boolean).slice(0, 20)
  const body = { type: input.type, mediaUrls, caption: String(input.caption ?? "").slice(0, 5000), hashtags: String(input.hashtags ?? "").slice(0, 2000), firstComment: String(input.firstComment ?? "").slice(0, 5000) }
  const others = (Array.isArray(destinationIds) ? destinationIds : []).map((x) => String(x).slice(0, 40)).slice(0, 5)
  if (others.length) {
    // one draft per destination, each approved and published on its own
    const g = await createDraftGroup(db, actor, id, others, body, { createdBy: "panel" })
    if (g.ok) return done({ ok: true })
    const why = "destinations" in g ? g.destinations.filter((d) => !d.ok).map((d) => `${d.platform ?? d.accountId}: ${d.error}`).join(" · ") : ""
    return done({ ok: false, message: why || g.message })
  }
  const r = await createDraft(db, actor, id, body, { createdBy: "panel" })
  return done(r)
}

/**
 * The composer in one shot: creates the draft (one per destination), and, when the owner
 * chose a time, approves and schedules each of them. Approving here is the owner's own
 * click on "Schedule": it still never publishes by itself.
 */
export async function composePostAction(
  accountId: string,
  input: { type: string; mediaUrls: string; caption: string; hashtags: string; firstComment: string },
  destinationIds: string[] = [],
  scheduleAt?: string,
): Promise<Result> {
  const { db, actor, user, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const mediaUrls = String(input.mediaUrls ?? "").split(/\s+/).filter(Boolean).slice(0, 20)
  const body = {
    type: input.type,
    mediaUrls,
    caption: String(input.caption ?? "").slice(0, 5000),
    hashtags: String(input.hashtags ?? "").slice(0, 2000),
    firstComment: String(input.firstComment ?? "").slice(0, 5000),
  }
  const wanted = String(scheduleAt ?? "").trim().slice(0, 40)
  let when: Date | null = null
  if (wanted) {
    const iso = toInstant(wanted, user.timezone)
    if (!iso) return { ok: false, error: "invalid date and time" }
    when = new Date(iso)
    if (when.getTime() - Date.now() < 60_000) return { ok: false, error: "the time must be at least one minute ahead" }
  }
  const others = (Array.isArray(destinationIds) ? destinationIds : []).map((x) => String(x).slice(0, 40)).slice(0, 5)
  let created: { id: string; accountId: string }[]
  if (others.length) {
    const g = await createDraftGroup(db, actor, id, others, body, { createdBy: "panel" })
    if (!g.ok) {
      const why = "destinations" in g ? g.destinations.filter((d) => !d.ok).map((d) => `${d.platform ?? d.accountId}: ${d.error}`).join(" · ") : ""
      return done({ ok: false, message: why || g.message })
    }
    created = g.posts.map((p) => ({ id: p.id, accountId: p.accountId }))
  } else {
    const r = await createDraft(db, actor, id, body, { createdBy: "panel" })
    if (!r.ok) return done(r)
    created = [{ id: r.post.id, accountId: id }]
  }
  if (!when) return done({ ok: true })
  const at = when.toISOString()
  const failures: string[] = []
  for (const post of created) {
    const approved = await approvePost(db, actor, post.accountId, post.id)
    if (!approved.ok) {
      failures.push(approved.message)
      continue
    }
    const scheduled = await scheduleFromPanel(db, actor, post.accountId, post.id, "schedule", at)
    if (!scheduled.ok) failures.push(scheduled.message)
  }
  refresh()
  if (!failures.length) return { ok: true }
  const scheduled = created.length - failures.length
  return {
    ok: false,
    code: "partial",
    error: `${scheduled} of ${created.length} scheduled; the rest stay in the panel: ${failures.join(" · ")}`,
  }
}

/** The owner clicking Approve is the owner's yes. It does not publish. */
export async function approvePostAction(accountId: string, postId: string, reviewVersion?: number): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  return done(await approvePost(db, actor, id, String(postId).slice(0, 40), reviewVersion))
}

export async function deletePostAction(accountId: string, postId: string): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  return done(await deletePost(db, actor, id, String(postId).slice(0, 40)))
}

export async function setSwitchAction(accountId: string, module: string, enabled: boolean): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id || !(SWITCH_MODULES as readonly string[]).includes(module)) return NOT_FOUND
  await setSwitch(db, actor, id, module as SwitchModule, Boolean(enabled))
  refresh()
  return { ok: true }
}

/** The owner's explicit request takes the post to the same queue as a scheduled post. */
export async function publishPostAction(accountId: string, postId: string): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const r = await scheduleFromPanel(db, actor, id, String(postId).slice(0, 40), "queue_now")
  if (r.ok) after(async () => await runPostQueue(db, await secrets.tokenEncKey(), r.post.id))
  return done(r)
}

/** The owner schedules a post they approved. The date field means a wall clock in the owner's zone. */
export async function schedulePostAction(accountId: string, postId: string, at: string): Promise<Result> {
  const { db, actor, user, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const iso = toInstant(at, user.timezone)
  if (!iso) return { ok: false, error: "invalid date and time" }
  return done(await scheduleFromPanel(db, actor, id, String(postId).slice(0, 40), "schedule", iso))
}

export async function reschedulePostAction(accountId: string, postId: string, at: string): Promise<Result> {
  const { db, actor, user, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const iso = toInstant(at, user.timezone)
  if (!iso) return { ok: false, error: "invalid date and time" }
  return done(await scheduleFromPanel(db, actor, id, String(postId).slice(0, 40), "reschedule", iso))
}

/**
 * The owner dragged a scheduled post to another day: keep the hour they chose and change
 * only the date, in the account's zone. Nothing is published.
 */
export async function moveScheduledPostAction(accountId: string, postId: string, dayKey: string): Promise<Result> {
  const { db, actor, user, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(dayKey)) ? String(dayKey) : ""
  if (!day) return { ok: false, error: "invalid date" }
  const [row] = await db.query<{ scheduled_at: Date | null }>(
    `select scheduled_at from social_posts where id::text = $1 and user_id = $2 and ig_account_id = $3 and status = 'scheduled'`,
    [String(postId).slice(0, 40), user.id, id],
  )
  if (!row?.scheduled_at) return { ok: false, error: "only a scheduled post can be moved" }
  const wall = zoneParts(row.scheduled_at, user.timezone)
  const at = zonedToUtc(`${day}T${String(wall.hour).padStart(2, "0")}:${String(wall.minute).padStart(2, "0")}`, user.timezone)
  if (!at) return { ok: false, error: "invalid date and time" }
  return done(await scheduleFromPanel(db, actor, id, String(postId).slice(0, 40), "reschedule", at.toISOString()))
}

export async function cancelScheduleAction(accountId: string, postId: string): Promise<Result> {
  const { db, actor, accountId: id } = await owner(accountId)
  if (!id) return NOT_FOUND
  return done(await cancelSchedule(db, actor, id, String(postId).slice(0, 40)))
}

export async function beginPostUploadAction(accountId: string, name: string, type: string, size: number) {
  const { db, actor } = await owner(accountId)
  return beginPostUpload(db, actor, accountId, name, type, size)
}

export async function finishPostUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await owner(accountId)
  return finishPostUpload(db, actor, accountId, uploadId)
}

export async function claimPostUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await owner(accountId)
  return claimPostUpload(db, actor, accountId, uploadId)
}

export async function discardPostUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await owner(accountId)
  return discardPostUpload(db, actor, accountId, uploadId)
}

export async function checkStoredPostUploadAction(accountId: string, uploadId: string) {
  const { db, actor } = await owner(accountId)
  return checkStoredPostUpload(db, actor, accountId, uploadId)
}

export async function finishPostCarouselAction(accountId: string, uploadIds: string[]) {
  const { db, actor } = await owner(accountId)
  return finishPostCarousel(db, actor, accountId, uploadIds)
}

export async function editUploadedDraftAction(accountId: string, postId: string, type: string, fields: DraftText) {
  const { db, actor } = await owner(accountId)
  const result = await editUploadedDraft(db, actor, accountId, postId, type, fields)
  if (result.ok) refresh()
  return result
}
