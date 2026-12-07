// Posts panel, phase 4: scheduling. The owner approves a post, then it is scheduled for a date
// and time (America/Sao_Paulo when no offset is given). The worker (runCycle, also run by
// /api/cron) publishes due posts through publishNow, so it follows exactly the same rules as a
// click: the owner's approval and the account's switches are checked again at that moment.
//   - never early: only posts whose scheduled time has come
//   - publishing switch (or posts switch) off at that moment: the post stays 'scheduled', never
//     'failed', and goes out after the owner turns it on
//   - a failed attempt is retried by the worker at most 2 more times (3 attempts), 5 minutes
//     apart, then it stays 'failed' with Meta's reason for the owner to decide
//   - Meta's rate limit or a Reel still processing are not failures: the post waits

import type { Db } from "./db"
import { audit, type Actor } from "./coordinator-agents"
import { publishesVia } from "./instagram-publish"
import { canPublishToPage } from "./facebook-publish"
import { canPublishToThreads } from "./threads-publish"
import { publishNow, type PublishDeps } from "./posts-publish"
import { POST_SWITCHES_ON, publishGate } from "./switches"
import { getPost, postView, type PostRow } from "./social-posts"

export const MAX_AUTO_ATTEMPTS = 3
export const RETRY_AFTER_MINUTES = 5
const SP_OFFSET = "-03:00" // America/Sao_Paulo has had no daylight saving time since 2019

export type WriteError = { ok: false; status: number; code: string; message: string }
const bad = (message: string, code = "validation", status = 422): WriteError => ({ ok: false, status, code, message })

/** "2026-12-10T15:00" means 15:00 in Brasília; with Z or an offset it is taken as written. */
export function parseScheduledAt(raw: unknown, now: Date, leadMs = 0): { ok: true; at: Date } | WriteError {
  if (typeof raw !== "string" || !raw.trim()) return bad("scheduledAt is required: a date and time like 2026-12-10T15:00:00-03:00 (Brasília time when no offset is given)")
  const s = raw.trim()
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(s)
  if (!hasZone && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) return bad("scheduledAt is a date and time like 2026-12-10T15:00:00-03:00")
  const d = new Date(hasZone ? s : `${s.length === 16 ? `${s}:00` : s}${SP_OFFSET}`)
  if (Number.isNaN(d.getTime())) return bad("scheduledAt is not a valid date and time")
  if (leadMs && !hasZone && new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16) !== s.slice(0, 16)) {
    return bad("scheduledAt is not a valid date and time")
  }
  if (d.getTime() <= now.getTime()) return bad("scheduledAt must be in the future")
  if (d.getTime() - now.getTime() < leadMs) return bad("scheduledAt must be at least one minute in the future", "schedule_lead_time")
  return { ok: true, at: d }
}

const view = (p: PostRow) => ({ accountId: p.ig_account_id, status: p.status, scheduledAt: p.scheduled_at?.toISOString() ?? null })

/** approved (or failed after an approval) -> scheduled. Needs the owner's approval and the switches ON now. */
export async function schedulePost(db: Db, actor: Actor, accountId: string, postId: string, raw: unknown, now = new Date()) {
  return writeSchedule(db, actor, accountId, postId, "schedule", now, raw)
}

export async function scheduleFromPanel(db: Db, actor: Actor, accountId: string, postId: string, operation: ScheduleOperation, raw?: unknown, now = new Date()) {
  return writeSchedule(db, actor, accountId, postId, operation, now, raw, 60_000)
}

export type ScheduleOperation = "schedule" | "reschedule" | "queue_now"

async function writeSchedule(db: Db, actor: Actor, accountId: string, postId: string, operation: ScheduleOperation, now: Date, raw: unknown, leadMs = 0) {
  const p = await getPost(db, actor.userId, accountId, postId)
  if (!p) return bad("post not found", "not_found", 404)
  if (p.status === "published") return bad("this post is already published", "invalid_state", 409)
  if (p.status === "scheduled" && operation === "schedule") return bad("this post is already scheduled: cancel the schedule first (POST .../cancel-schedule)", "invalid_state", 409)
  const states = operation === "reschedule" ? ["scheduled"] : operation === "queue_now" ? ["approved", "failed", "scheduled"] : ["approved", "failed"]
  if (!p.approved_at || (operation === "schedule" && !states.includes(p.status))) return bad("scheduling needs the owner's approval of this post first (POST .../approve)", "not_approved")
  if (!states.includes(p.status)) return bad("this post cannot be scheduled in its current state", "invalid_state", 409)
  if (operation === "reschedule" && p.container_id?.startsWith("fb:") && p.container_id.endsWith(":done")) {
    return bad("Facebook is already processing this post", "post_processing", 409)
  }
  const t = operation === "queue_now" ? { ok: true as const, at: now } : parseScheduledAt(raw ?? p.scheduled_at?.toISOString(), now, leadMs)
  if (!t.ok) return t
  const gate = await publishGate(db, accountId, "post")
  if (gate) return bad(gate.message, gate.code)
  const [acc] = await db.query<{ platform: string; scopes: string[] }>(`select platform, scopes from ig_accounts where id = $1 and user_id = $2`, [accountId, actor.userId])
  if (!acc || (!publishesVia(acc.platform) && acc.platform !== "threads")) return bad("this account kind does not publish posts", "unsupported_platform")
  if (acc.platform === "facebook" && !canPublishToPage(acc.scopes)) return bad("this Page has no permission to publish: the owner reconnects it and keeps pages_manage_posts ticked", "missing_permission")
  if (acc.platform === "threads" && !canPublishToThreads(acc.scopes)) return bad("this Threads profile has no permission to publish (threads_content_publish): the owner reconnects it and accepts every permission", "missing_permission")
  return db.tx(async (tx) => {
    const [done] = await tx.query<{ id: string }>(
      `update social_posts set status = 'scheduled', scheduled_at = $4, attempts = 0, error = null, updated_at = now()
       where id = $1 and user_id = $2 and ig_account_id = $3 and status = $5 and approved_at is not null
         and date_trunc('milliseconds', updated_at) = $6 and ${POST_SWITCHES_ON} returning id`,
      [postId, actor.userId, accountId, t.at, p.status, p.updated_at],
    )
    if (!done) {
      const currentGate = await publishGate(tx, accountId, "post")
      return currentGate ? bad(currentGate.message, currentGate.code) : bad("the post changed a moment ago: read it again", "invalid_state", 409)
    }
    const after = (await getPost(tx, actor.userId, accountId, postId))!
    await audit(tx, actor, { action: `post.${operation}`, targetType: "post", targetId: postId, before: view(p), after: view(after), confirmed: true })
    return { ok: true as const, post: postView(after) }
  })
}

/** scheduled -> approved. The draft and its approval stay. */
export async function cancelSchedule(db: Db, actor: Actor, accountId: string, postId: string) {
  const p = await getPost(db, actor.userId, accountId, postId)
  if (!p) return bad("post not found", "not_found", 404)
  if (p.status !== "scheduled") return bad(`only a scheduled post has a schedule to cancel (this post is ${p.status})`, "invalid_state", 409)
  if (p.container_id?.startsWith("fb:") && p.container_id.endsWith(":done")) {
    return bad("Facebook is already processing this post", "post_processing", 409)
  }
  return db.tx(async (tx) => {
    const [done] = await tx.query<{ id: string }>(
      `update social_posts set status = 'approved', scheduled_at = null, updated_at = now()
       where id = $1 and user_id = $2 and ig_account_id = $3 and status = 'scheduled'
         and date_trunc('milliseconds', updated_at) = $4 returning id`,
      [postId, actor.userId, accountId, p.updated_at],
    )
    if (!done) return bad("the post changed a moment ago (it may be publishing now): read it again", "invalid_state", 409)
    const after = (await getPost(tx, actor.userId, accountId, postId))!
    await audit(tx, actor, { action: "post.cancel_schedule", targetType: "post", targetId: postId, before: view(p), after: view(after), confirmed: true })
    return { ok: true as const, post: postView(after) }
  })
}

/**
 * Called by the worker every cycle. Publishes due scheduled posts in the order of their
 * scheduled time, one account's switches at a time. Returns how many were handled.
 */
export async function runScheduledPosts(d: PublishDeps, limit = 5, postId?: string): Promise<number> {
  const { db } = d
  const now = (d.now ?? (() => new Date()))()
  const due = await db.query<{ id: string; user_id: string; ig_account_id: string; scheduled_at: Date; updated_at: Date }>(
    `select id, user_id, ig_account_id, scheduled_at, updated_at from social_posts
     where status = 'scheduled' and approved_at is not null and scheduled_at <= $1
       and (error is null or updated_at < $1::timestamptz - make_interval(mins => $2))
       and ${POST_SWITCHES_ON}
       and ($4::uuid is null or id = $4)
     order by scheduled_at, created_at, id limit $3`,
    [now, RETRY_AFTER_MINUTES, limit, postId ?? null],
  )
  let n = 0
  for (const p of due) {
    const actor: Actor = { userId: p.user_id, keyId: null, keyName: "scheduler" }
    const r = await publishNow(d, actor, p.ig_account_id, p.id, { at: p.scheduled_at, revision: p.updated_at, selectedAt: now })
    n++
    if (r.body.ok || !["meta_error", "meta_login_expired"].includes(r.body.error.code)) continue
    // a failure: try again later unless it already used its attempts
    const cur = await getPost(db, p.user_id, p.ig_account_id, p.id)
    if (cur?.status === "failed" && cur.attempts < MAX_AUTO_ATTEMPTS) {
      await db.query(`update social_posts set status = 'scheduled', updated_at = $2
        where id = $1 and status = 'failed' and date_trunc('milliseconds', updated_at) = $3`, [p.id, now, cur.updated_at])
    }
  }
  return n
}
