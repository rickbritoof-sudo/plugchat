// The automation engine. It drains `webhook_events` and moves each contact through a graph.
//
//   comment → pick the trigger → create contact and run → private reply
//   tap     → open the 24 h window → follow the graph
//   follow  → ask Meta → yes/no branch
//
// Every event is claimed (marked done) before any work, so it is handled at most once.
// Sends are idempotent through the run's optimistic advance and the database constraints.

import type { Db } from "../db"
import { channelFor, matchedKeyword, recordOrigin } from "../contact-origin"
import { decrypt } from "../crypto"
import { isOn } from "../switches"
import { IgError, type IgRecipient, type InstagramClient } from "../instagram"
import { matchesKeyword, normalizeKeyword } from "@/lib/keywords"
import type { AiClient } from "../ai/openrouter"
import { answerDm, onEcho } from "../ai/dm"
import { queueCommentReply } from "../ai/comments"
import { seedDefaultFields } from "../ai/contact-data"
import type { LeadField } from "@/lib/wizard"
import { LEAD_FIELD_KEY, parseLead, type Lead } from "./lead"
import { evaluateCondition } from "./conditions"
import { runActions } from "./actions"
import { isSkip, parseAnswer } from "./answer"
import { LIMITS } from "@/lib/message"
import {
  type CollectNode,
  type Graph,
  type SendMessageNode,
  END_NODE,
  findNode,
  nextAfterTap,
  parseInputPayload,
  parsePayload,
  toIgMessage,
  waitsForTap,
} from "./graph"

export type EngineDeps = {
  db: Db
  ig: InstagramClient
  /** Facebook Pages. Absent in tests, where everything goes through `ig`. */
  fb?: InstagramClient
  /** WhatsApp numbers. */
  wa?: InstagramClient
  /** Instagram accounts signed in with the unified login (Page token). */
  igfb?: InstagramClient
  /** OpenRouter client for the assistant. Without it the AI simply never answers. */
  ai?: AiClient
  encKey: string
  now?: () => Date
  log?: (msg: string, data?: unknown) => void
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const CONVERSATION_WINDOW = 24 * HOUR
const COMMENT_REPLY_WINDOW = 7 * 24 * HOUR

/** Delays before retrying a send that failed for a reason that fixes itself. */
const RETRY_MINUTES = [1, 3, 10, 20, 30, 45]

/** How many likes a Page may receive per hour before the engine backs off. */
export const LIKES_PER_HOUR = 60

const PROFILE_PIC_MAX_AGE = "3 days"

type Platform = "instagram" | "facebook" | "instagram_fb" | "whatsapp"

type AccountRow = {
  id: string
  ig_user_id: string
  username: string
  access_token_enc: Uint8Array
  status: string
  platform?: Platform
  user_id?: string
}

type ContactRow = { id: string; igsid: string; last_inbound_at: Date | null }

type FlowRun = {
  id: string
  contact_id: string
  automation_id: string
  version_id: string
  comment_event_id: string | null
  current_node: string | null
  status: string
  attempts?: number
  vars: {
    loops?: Record<string, number>
    lead_asks?: number
    extra?: string
    extra_asks?: number
    skipped?: string[]
    consent?: boolean
    consent_asks?: number
  }
}

type TriggerRow = {
  id: string
  automation_id: string
  post_scope: "specific" | "any" | "next"
  media_id: string | null
  media_ids: string[]
  public_replies: string[]
  keywords_include: string[]
  keywords_exclude: string[]
  match: "any" | "contains" | "exact"
  armed_at: Date | null
}

type RunContext = EngineDeps & { account: AccountRow; token: string; graph: Graph; contact: ContactRow; run: FlowRun }

type CommentValue = {
  id: string
  text?: string
  from?: { id?: string; username?: string }
  media?: { id?: string }
  parent_id?: string
}

type MessagingEvent = {
  sender: { id: string }
  timestamp?: number
  postback?: { payload?: string; title?: string; mid?: string }
  message?: {
    mid?: string
    text?: string
    quick_reply?: { payload?: string }
    reply_to?: { story?: { id?: string; url?: string }; mid?: string }
    attachments?: { type?: string; payload?: { url?: string } }[]
  }
}

const uniqueViolation = (error: unknown) => (error as { code?: string })?.code === "23505"

/** Picks the client that talks to the network of `account`; `ig` is the fallback. */
function clientFor(deps: EngineDeps, account: AccountRow): EngineDeps {
  switch (account.platform) {
    case "facebook":
      return deps.fb ? { ...deps, ig: deps.fb } : deps
    case "instagram_fb":
      return deps.igfb ? { ...deps, ig: deps.igfb } : deps
    case "whatsapp":
      return deps.wa ? { ...deps, ig: deps.wa } : deps
    default:
      return deps
  }
}

/** Meta usage limits, 5xx answers, network errors and timeouts are worth retrying. */
function retryable(error: unknown): boolean {
  if (!(error instanceof IgError)) return true
  if (error.status >= 500) return true
  return error.code !== undefined && [1, 2, 4, 17, 32, 341, 613].includes(error.code)
}

// ---------------------------------------------------------------------------
// Event queue

export async function processPending(deps: EngineDeps, limit = 25): Promise<number> {
  let handled = 0
  while (handled < limit) {
    const [event] = await deps.db.query<{ id: string; field: string; ig_user_id: string; payload: unknown }>(
      `update webhook_events set status = 'done', processed_at = now()
       where id = (select id from webhook_events where status = 'pending'
                   order by received_at limit 1 for update skip locked)
       returning id, field, ig_user_id, payload`,
    )
    if (!event) break

    deps.log?.("event", { field: event.field, id: event.id })
    try {
      await handleEvent(deps, event)
    } catch (error) {
      deps.log?.("event failed", { id: event.id, error: String(error) })
      await deps.db.query(`update webhook_events set status = 'failed', error = $2 where id = $1`, [event.id, String(error)])
    }
    handled++
  }
  return handled
}

async function handleEvent(base: EngineDeps, event: { id: string; field: string; ig_user_id: string; payload: unknown }): Promise<void> {
  const [account] = await base.db.query<AccountRow>(
    `select id, ig_user_id, username, access_token_enc, status, platform, user_id from ig_accounts where ig_user_id = $1`,
    [event.ig_user_id],
  )
  if (!account || account.status !== "ok") {
    await base.db.query(`update webhook_events set status = 'ignored', error = 'unknown or inactive account' where id = $1`, [event.id])
    return
  }

  const deps = clientFor(base, account)
  const token = decrypt(account.access_token_enc, deps.encKey)
  const platform = account.platform ?? "instagram"

  if (event.field === "comments") {
    const comment = event.payload as CommentValue
    await handleComment(deps, account, token, comment)
    // An Instagram comment carries the author's IGSID, which can be used for the photo;
    // a Page comment id cannot.
    if (comment.from?.id && platform !== "facebook") await refreshProfilePhoto(deps, account, token, comment.from.id)
    return
  }

  if (event.field === "echo") {
    await onEcho(deps.db, account, event.payload as Parameters<typeof onEcho>[2])
    return
  }

  const inbound = event.payload as MessagingEvent
  const finish = async (work: Promise<unknown>) => {
    await work
    await refreshProfilePhoto(deps, account, token, inbound.sender.id)
  }

  if (inbound.postback) {
    await finish(handleTap(deps, account, token, inbound.sender.id, inbound.postback.payload, inbound.postback.title))
    return
  }
  if (inbound.message?.quick_reply) {
    await finish(handleTap(deps, account, token, inbound.sender.id, inbound.message.quick_reply.payload, inbound.message.text))
    return
  }
  if (inbound.message) await finish(handleInboundText(deps, account, inbound))
}

// ---------------------------------------------------------------------------
// Profile photos

/**
 * Refreshes a contact's photo when it is missing or old (Meta's links expire). Best effort:
 * the attempt is stamped first, so a failing call is not repeated on every message.
 */
async function refreshProfilePhoto(deps: EngineDeps, account: AccountRow, token: string, igsid: string): Promise<void> {
  try {
    const fetchPhoto = deps.ig.getProfilePic
    if (!fetchPhoto) return

    const [contact] = await deps.db.query<{ id: string }>(
      `select id from contacts
        where ig_account_id = $1 and igsid = $2
          and (profile_pic_at is null or profile_pic_at < now() - $3::interval)`,
      [account.id, igsid, PROFILE_PIC_MAX_AGE],
    )
    if (!contact) return

    await deps.db.query(`update contacts set profile_pic_at = now() where id = $1`, [contact.id])
    const url = await fetchPhoto.call(deps.ig, token, igsid)
    if (url) await deps.db.query(`update contacts set profile_pic_url = $2 where id = $1`, [contact.id, url.slice(0, 2000)])
  } catch (error) {
    deps.log?.("profile photo failed", { contact: igsid, error: String(error) })
  }
}

/** Photos for contacts that never had one, newest conversations first, a few per cycle. */
export async function backfillProfilePics(base: EngineDeps, limit = 12): Promise<number> {
  const rows = await base.db.query<{ igsid: string } & AccountRow>(
    `select c.igsid, a.id, a.ig_user_id, a.username, a.access_token_enc, a.status, a.platform, a.user_id
       from contacts c join ig_accounts a on a.id = c.ig_account_id
      where c.profile_pic_at is null and a.status = 'ok' and a.platform in ('instagram', 'instagram_fb')
      order by c.last_message_at desc nulls last limit $1`,
    [limit],
  )

  for (const row of rows) {
    const account: AccountRow = {
      id: row.id,
      ig_user_id: row.ig_user_id,
      username: row.username,
      access_token_enc: row.access_token_enc,
      status: row.status,
      platform: row.platform,
      user_id: row.user_id,
    }
    const deps = clientFor(base, account)
    await refreshProfilePhoto(deps, account, decrypt(account.access_token_enc, deps.encKey), row.igsid)
  }
  return rows.length
}

// ---------------------------------------------------------------------------
// Comments

/**
 * Likes a Page comment when the owner turned `like_comments` on (off by default) and the
 * automation module is on. Instagram has no such feature; there it is a no-op.
 */
async function maybeLikeComment(deps: EngineDeps, account: AccountRow, token: string, eventId: string, commentId: string): Promise<void> {
  if (account.platform !== "facebook" || !deps.ig.likeComment) return

  const { db } = deps
  if (!(await isOn(db, account.id, "like_comments")) || !(await isOn(db, account.id, "automation"))) return

  const [{ n }] = await db.query<{ n: number }>(
    `select count(*)::int as n from comment_events where ig_account_id = $1 and liked_at > now() - interval '1 hour'`,
    [account.id],
  )
  if (n >= LIKES_PER_HOUR) {
    await db.query(`update comment_events set like_error = 'hourly cap reached' where id = $1`, [eventId])
    return
  }

  try {
    await deps.ig.likeComment(token, commentId)
    await db.query(`update comment_events set liked_at = now() where id = $1`, [eventId])
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await db.query(`update comment_events set like_error = $2 where id = $1`, [eventId, message.slice(0, 300)])
  }
}

async function handleComment(deps: EngineDeps, account: AccountRow, token: string, comment: CommentValue): Promise<void> {
  const { db } = deps
  const igsid = comment.from?.id
  const mediaId = comment.media?.id
  if (!igsid || !mediaId) return
  if (igsid === account.ig_user_id) return // our own comments and public replies

  const [seen] = await db.query<{ id: string }>(
    `insert into comment_events (ig_account_id, comment_id, media_id, igsid, username, text, commented_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (ig_account_id, comment_id) do nothing returning id`,
    [account.id, comment.id, mediaId, igsid, comment.from?.username ?? null, comment.text ?? ""],
  )
  if (!seen) return // a retried delivery

  // Automations off: they stay saved, they just do not fire. The AI's public replies are
  // a different module and keep working.
  if (!(await isOn(db, account.id, "automation"))) {
    await db.query(`update comment_events set status = 'ignored' where id = $1`, [seen.id])
    await queueCommentReply(db, account.id, seen.id, deps.now?.())
    return
  }

  await maybeLikeComment(deps, account, token, seen.id, comment.id)

  const trigger = await pickTrigger(deps, account, token, mediaId, comment.text ?? "")
  if (!trigger) {
    await db.query(`update comment_events set status = 'ignored' where id = $1`, [seen.id])
    await queueCommentReply(db, account.id, seen.id, deps.now?.())
    return
  }

  const [automation] = await db.query<{ live_version_id: string; graph: Graph }>(
    `select a.live_version_id, v.graph from automations a
       join automation_versions v on v.id = a.live_version_id
      where a.id = $1 and a.status = 'live'`,
    [trigger.automation_id],
  )
  if (!automation) {
    await db.query(`update comment_events set status = 'ignored' where id = $1`, [seen.id])
    return
  }

  const contact = await upsertContact(db, account.id, igsid, comment.from?.username)
  await recordOrigin(db, contact.id, {
    channel: channelFor(account.platform ?? "instagram", "comment"),
    postId: mediaId,
    keyword: trigger.match === "any" ? null : matchedKeyword(trigger.keywords_include, comment.text ?? ""),
  })

  try {
    await db.query(`update comment_events set status = 'matched', trigger_id = $2, contact_id = $3 where id = $1`, [seen.id, trigger.id, contact.id])
  } catch (error) {
    if (!uniqueViolation(error)) throw error
    // This person was already answered on this post by this trigger.
    await db.query(
      `update comment_events set status = 'ignored', contact_id = $2, error = '{"reason":"already answered on this post"}' where id = $1`,
      [seen.id, contact.id],
    )
    return
  }

  // A run of this automation that was still open is replaced by the new one.
  await db.query(
    `update flow_runs set status = 'cancelled', finished_at = now()
      where contact_id = $1 and automation_id = $2 and status in ('running','waiting')`,
    [contact.id, trigger.automation_id],
  )

  const [run] = await db.query<FlowRun>(
    `insert into flow_runs (contact_id, automation_id, version_id, comment_event_id)
     values ($1, $2, $3, $4) returning *`,
    [contact.id, trigger.automation_id, automation.live_version_id, seen.id],
  )

  await addEvent(db, run, "triggered")
  await advance({ ...deps, account, token, graph: automation.graph, contact, run }, automation.graph.start, null)
  await replyInPublic(deps, token, seen.id, comment.id, trigger, run)
}

/** A random public reply under the comment, only after the DM went out. Failures never stop the flow. */
async function replyInPublic(deps: EngineDeps, token: string, eventId: string, commentId: string, trigger: TriggerRow, run: FlowRun): Promise<void> {
  if (!trigger.public_replies.length) return

  const [comment] = await deps.db.query<{ status: string }>(`select status from comment_events where id = $1`, [eventId])
  if (comment?.status !== "replied") return

  const text = trigger.public_replies[Math.floor(Math.random() * trigger.public_replies.length)]
  try {
    const result = await deps.ig.replyToComment(token, commentId, text)
    await deps.db.query(`update comment_events set public_reply_id = $2 where id = $1`, [eventId, result.id])
    await addEvent(deps.db, run, "public_replied")
  } catch (error) {
    deps.log?.("public reply failed", { comment: commentId, error: String(error) })
  }
}

/**
 * Priority between triggers that could fire on the same comment. Lower wins:
 *   1. triggers tied to a post ("specific" or "next") beat "any post";
 *   2. one with keywords beats one that accepts every comment;
 *   3. otherwise the oldest.
 * Only one trigger fires per comment, so nobody gets two DMs.
 */
export function triggerRank(trigger: Pick<TriggerRow, "post_scope" | "match" | "keywords_include">): number {
  const tiedToPost = trigger.post_scope !== "any" ? 0 : 1
  const hasKeywords = trigger.match !== "any" && trigger.keywords_include.length > 0 ? 0 : 1
  return tiedToPost * 2 + hasKeywords
}

/** Firing and priority use the same comparison, so they can never disagree. */
export function textMatches(trigger: Pick<TriggerRow, "match" | "keywords_include" | "keywords_exclude">, text: string): boolean {
  if (trigger.keywords_exclude.some((word) => matchesKeyword(text, word))) return false
  if (trigger.match === "any" || trigger.keywords_include.length === 0) return true
  return trigger.keywords_include.some((word) => matchesKeyword(text, word))
}

async function pickTrigger(deps: EngineDeps, account: AccountRow, token: string, mediaId: string, text: string): Promise<TriggerRow | null> {
  // Paused, stopped and unpublished automations are not even considered, so they never
  // shadow another one.
  const rows = await deps.db.query<TriggerRow>(
    `select t.* from triggers t join automations a on a.id = t.automation_id
      where t.ig_account_id = $1 and t.type = 'comment' and t.is_active and a.status = 'live'
        and a.live_version_id is not null
      order by t.created_at, t.id`,
    [account.id],
  )

  // A stable sort keeps the query order (oldest first) inside the same rank.
  const ordered = rows.filter((trigger) => textMatches(trigger, text)).sort((a, b) => triggerRank(a) - triggerRank(b))

  for (const trigger of ordered) {
    if (trigger.post_scope === "specific" && !trigger.media_ids.includes(mediaId)) continue

    if (trigger.post_scope === "next") {
      if (trigger.media_id && trigger.media_id !== mediaId) continue
      if (!trigger.media_id) {
        // Instagram does not announce new posts: the first comment on one assigns it.
        const media = await deps.ig.getMedia(token, mediaId).catch(() => null)
        if (!media || !trigger.armed_at || new Date(media.timestamp) <= trigger.armed_at) continue
        await deps.db.query(`update triggers set media_id = $2 where id = $1 and media_id is null`, [trigger.id, mediaId])
      }
    }

    return trigger
  }
  return null
}

// ---------------------------------------------------------------------------
// Button taps and incoming messages

/** What kind of message arrived, how it is stored and how the assistant treats it. */
export function classifyInbound(message: MessagingEvent["message"]): { kind: "text" | "story_reply" | "story_mention" | "media"; body: Record<string, unknown> } {
  const text = message?.text ?? ""
  const attachments = message?.attachments ?? []

  const mention = attachments.find((attachment) => attachment.type === "story_mention")
  if (mention) return { kind: "story_mention", body: { text, story: { url: mention.payload?.url ?? null } } }

  if (message?.reply_to?.story) {
    return {
      kind: "story_reply",
      body: { text, story: { id: message.reply_to.story.id ?? null, url: message.reply_to.story.url ?? null } },
    }
  }

  if (attachments.length && !text) {
    return {
      kind: "media",
      body: { text, attachments: attachments.map((attachment) => ({ type: attachment.type ?? "file", url: attachment.payload?.url ?? null })) },
    }
  }

  return { kind: "text", body: { text } }
}

async function handleTap(deps: EngineDeps, account: AccountRow, token: string, sender: string, payload: string | undefined, title: string | undefined): Promise<void> {
  const { db } = deps
  const parsed = parsePayload(payload)

  if (parsed && account.platform === "facebook") await linkMessengerId(db, account, parsed.runId, sender)

  const contact = await upsertContact(db, account.id, sender, undefined, { inbound: true })
  await recordOrigin(db, contact.id, { channel: channelFor(account.platform ?? "instagram", "dm") })
  await db.query(`insert into messages (contact_id, direction, kind, body) values ($1, 'in', 'postback', $2)`, [
    contact.id,
    JSON.stringify({ payload, title }),
  ])

  // A quick reply that answered a collect question counts as the person typing the option.
  const answered = parseInputPayload(payload)
  if (answered && title) {
    if (!(await isOn(db, account.id, "automation"))) return
    const [run] = await db.query<{ id: string }>(`select id from flow_runs where id = $1 and contact_id = $2`, [answered.runId, contact.id])
    if (run) await continueCollect(deps, account, contact, title)
    return
  }

  if (!parsed) return
  if (!(await isOn(db, account.id, "automation"))) return // off: the tap is stored, nothing moves

  const [run] = await db.query<FlowRun>(`select * from flow_runs where id = $1 and contact_id = $2`, [parsed.runId, contact.id])
  if (!run || run.status !== "waiting") return // not this person's, or a repeated tap

  const [version] = await db.query<{ graph: Graph }>(`select graph from automation_versions where id = $1`, [run.version_id])
  const node = findNode(version.graph, run.current_node)
  if (!node || node.type !== "send_message") return

  const tap = nextAfterTap(node, parsed.buttonId)
  if (!tap.found) return

  const [claimed] = await db.query<FlowRun>(
    `update flow_runs set status = 'running', waiting_for = null where id = $1 and status = 'waiting' returning *`,
    [run.id],
  )
  if (!claimed) return

  if (node.private_reply) await addEvent(db, claimed, "opened")

  const context: RunContext = { ...deps, account, token, graph: version.graph, contact, run: claimed }
  if (tap.next) await advance(context, tap.next, claimed.current_node)
  else await finishRun(db, claimed.id, "done")
}

/**
 * Facebook only. A commenter's Page id is not their Messenger id, so the contact created
 * from the comment cannot receive DMs. Their first tap carries the run id, which lets us
 * move the run (and the comment) to the Messenger contact, or rename the comment contact.
 */
async function linkMessengerId(db: Db, account: AccountRow, runId: string, psid: string): Promise<void> {
  const [row] = await db.query<{ contact_id: string; igsid: string; last_inbound_at: Date | null }>(
    `select r.contact_id, c.igsid, c.last_inbound_at from flow_runs r join contacts c on c.id = r.contact_id
      where r.id = $1 and c.ig_account_id = $2 and r.status = 'waiting'`,
    [runId, account.id],
  )
  if (!row || row.igsid === psid || row.last_inbound_at) return

  const [existing] = await db.query<{ id: string }>(`select id from contacts where ig_account_id = $1 and igsid = $2`, [account.id, psid])
  try {
    if (existing) {
      await db.query(`update flow_runs set contact_id = $2 where id = $1`, [runId, existing.id])
      await db.query(`update comment_events set contact_id = $2 where contact_id = $1`, [row.contact_id, existing.id])
    } else {
      await db.query(`update contacts set igsid = $2 where id = $1`, [row.contact_id, psid])
    }
  } catch (error) {
    if (!uniqueViolation(error)) throw error
  }
}

async function handleInboundText(deps: EngineDeps, account: AccountRow, event: MessagingEvent): Promise<void> {
  const contact = await upsertContact(deps.db, account.id, event.sender.id, undefined, { inbound: true })
  const { kind, body } = classifyInbound(event.message)
  const fromStory = kind === "story_reply" || kind === "story_mention"

  await recordOrigin(deps.db, contact.id, {
    channel: channelFor(account.platform ?? "instagram", fromStory ? "story" : "dm"),
    postId: kind === "story_reply" ? ((body.story as { id?: string | null } | undefined)?.id ?? null) : null,
  })

  await deps.db.query(`insert into messages (contact_id, direction, mid, kind, body) values ($1, 'in', $2, $3, $4) on conflict do nothing`, [
    contact.id,
    event.message?.mid ?? null,
    kind,
    JSON.stringify(body),
  ])

  const text = event.message?.text ?? ""

  // A flow waiting for data takes the answer first, and the AI does not answer it.
  if (kind === "text" && text.trim() && (await isOn(deps.db, account.id, "automation")) && (await continueCollect(deps, account, contact, text))) return

  // A voice message is transcribed by the assistant (see ai/audio.ts).
  const audioUrl = kind === "media" ? event.message?.attachments?.find((attachment) => attachment.type === "audio")?.payload?.url : undefined
  const ai = deps.ai
  if (!ai || !account.user_id || !((kind !== "media" && (text || kind === "story_mention")) || audioUrl)) return

  const token = decrypt(account.access_token_enc, deps.encKey)
  const assistantAccount = { id: account.id, ig_user_id: account.ig_user_id, user_id: account.user_id }
  await answerDm({ ...deps, ai }, assistantAccount, token, contact.id, text, kind === "media" ? "text" : kind, { audioUrl })
}

// ---------------------------------------------------------------------------
// Graph execution

async function advance(context: RunContext, startId: string, expectedNode: string | null): Promise<void> {
  const { db } = context
  let currentId: string | undefined = startId
  let expected = expectedNode

  for (let guard = 0; currentId && guard < 25; guard++) {
    if (currentId === END_NODE) break // the flow ends deliberately, with no final DM
    const node = findNode(context.graph, currentId)
    if (!node) {
      await failRun(context, `nodo inexistente: ${currentId}`)
      return
    }

    // Optimistic advance: if another process already moved the run, this one stops here.
    const [moved] = await db.query<FlowRun>(
      `update flow_runs set current_node = $2
        where id = $1 and status = 'running' and current_node is not distinct from $3
        returning *`,
      [context.run.id, node.id, expected],
    )
    if (!moved) return

    context.run = moved
    expected = node.id

    // The path through the flow feeds the "where people stop" report.
    await db.query(`insert into flow_run_steps (run_id, automation_id, version_id, node_id) values ($1, $2, $3, $4)`, [
      moved.id,
      moved.automation_id,
      moved.version_id,
      node.id,
    ])

    if (node.type === "check_follow") {
      const follows = await checkFollow(context)
      if (follows) await addEvent(db, context.run, "followed")
      currentId = follows ? node.yes : node.no
      continue
    }

    if (node.type === "condition") {
      const truth = await evaluateCondition(db, node.condition, context.account, context.contact.id)
      currentId = truth ? node.yes : node.no
      continue
    }

    if (node.type === "actions") {
      await runActions(db, context.account, context.contact.id, node.items)
      currentId = node.next
      continue
    }

    if (node.type === "collect") {
      // Ask only for what the contact does not have yet.
      const missing = await missingLead(db, context.contact.id, node.fields)
      if (!missing.length) {
        // Name, phone and e-mail are there; the extra questions come one at a time.
        if (await askNext(context, node, [])) return
        currentId = node.next
        continue
      }

      const sent = await send(context, { id: node.id, type: "send_message", text: node.text })
      if (!sent) return
      const vars = { ...context.run.vars, lead_asks: 1 }
      await db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
      return
    }

    // send_message. Without max_loops it repeats forever, as in "until they follow".
    const loops = context.run.vars.loops?.[node.id] ?? 0
    if (node.max_loops && loops >= node.max_loops) {
      currentId = node.on_max
      continue
    }

    const sent = await send(context, node)
    if (!sent) return

    if (node.handoff) {
      // The person asked for the team: the assistant stops answering this conversation.
      await db.query(
        `update contacts set ai_mode = 'human', ai_handoff_reason = 'button', ai_handoff_at = now(), inbox_status = 'open' where id = $1`,
        [context.contact.id],
      )
    }

    // Counted after a successful send, so a retry does not use up an ask.
    if (node.max_loops) {
      const vars = { ...context.run.vars, loops: { ...context.run.vars.loops, [node.id]: loops + 1 } }
      await db.query(`update flow_runs set vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
      context.run.vars = vars
    }

    if (waitsForTap(node)) {
      await db.query(`update flow_runs set status = 'waiting', waiting_for = 'button' where id = $1`, [context.run.id])
      return
    }

    currentId = node.next
  }

  await finishRun(db, context.run.id, "done")
}

// ---------------------------------------------------------------------------
// Lead capture

/** The requested data the contact still does not have. */
async function missingLead(db: Db, contactId: string, fields: LeadField[]): Promise<LeadField[]> {
  const rows = await db.query<{ key: string }>(
    `select f.key from contact_field_values v join custom_fields f on f.id = v.field_id
      where v.contact_id = $1 and btrim(v.value) <> ''`,
    [contactId],
  )
  const present = new Set(rows.map((row) => row.key))
  return fields.filter((field) => !present.has(LEAD_FIELD_KEY[field].key))
}

async function saveLead(db: Db, accountId: string, contactId: string, lead: Lead): Promise<void> {
  if (Object.keys(lead).length) await seedDefaultFields(db, accountId)

  for (const [field, value] of Object.entries(lead) as [LeadField, string][]) {
    const { key, label } = LEAD_FIELD_KEY[field]
    await db.query(`insert into custom_fields (ig_account_id, key, label, type) values ($1, $2, $3, $4) on conflict do nothing`, [
      accountId,
      key,
      label,
      field === "email" ? "email" : "text",
    ])

    const [custom] = await db.query<{ id: string }>(`select id from custom_fields where ig_account_id = $1 and key = $2`, [accountId, key])
    if (!custom) continue

    // The person typed it, so it is never marked as guessed by the AI.
    await db.query(
      `insert into contact_field_values (contact_id, field_id, value, by_ai) values ($1, $2, $3, false)
       on conflict (contact_id, field_id) do update set value = excluded.value, by_ai = false, updated_at = now()`,
      [contactId, custom.id, value.slice(0, 200)],
    )
  }
}

/**
 * The person's text while a flow waits for data. Returns true when a flow took it. With
 * everything given, the flow moves on; with something missing it asks again up to the
 * node's limit, and after that hands the conversation to a person without sending the
 * material.
 */
async function continueCollect(deps: EngineDeps, account: AccountRow, contact: ContactRow, text: string): Promise<boolean> {
  const { db } = deps
  const [run] = await db.query<FlowRun>(
    `select * from flow_runs where contact_id = $1 and status = 'waiting' and waiting_for = 'input' order by started_at desc limit 1`,
    [contact.id],
  )
  if (!run) return false

  const [version] = await db.query<{ graph: Graph }>(`select graph from automation_versions where id = $1`, [run.version_id])
  const node = version && findNode(version.graph, run.current_node)
  if (!node || node.type !== "collect") return false

  const [claimed] = await db.query<FlowRun>(
    `update flow_runs set status = 'running', waiting_for = null where id = $1 and status = 'waiting' returning *`,
    [run.id],
  )
  if (!claimed) return true

  const token = decrypt(account.access_token_enc, deps.encKey)
  const context: RunContext = { ...deps, account, token, graph: version.graph, contact, run: claimed }

  if (claimed.vars.consent) {
    await continueConsent(context, node, text)
    return true
  }
  if (claimed.vars.extra) {
    await continueExtra(context, node, text)
    return true
  }

  await saveLead(db, account.id, contact.id, parseLead(text, node.fields))
  const missing = await missingLead(db, contact.id, node.fields)
  if (!missing.length) {
    if (node.fields.length) await addEvent(db, claimed, "lead_captured")
    if (await askNext(context, node, [])) return true
    await advance(context, node.next, node.id)
    return true
  }

  const asks = Number(claimed.vars.lead_asks ?? 1)
  if (asks >= node.max_asks) {
    // Still missing after the last reminder: a person continues from here.
    await db.query(
      `update contacts set ai_mode = 'human', ai_handoff_reason = 'lead_incomplete', ai_handoff_at = now(), inbox_status = 'open' where id = $1`,
      [contact.id],
    )
    await finishRun(db, claimed.id, "done", "lead data incomplete")
    return true
  }

  const retry = node.retry_text.replace("{missing}", missing.map((field) => node.labels[field]).join(", "))
  if (!(await send(context, { id: node.id, type: "send_message", text: retry }))) return true

  const vars = { ...claimed.vars, lead_asks: asks + 1 }
  await db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [claimed.id, JSON.stringify(vars)])
  return true
}

/** After name/phone/e-mail: the e-mail consent question first, then the extra questions. */
async function askNext(context: RunContext, node: CollectNode, skipped: string[]): Promise<boolean> {
  if (await askConsent(context, node, 1)) return true
  return askNextExtra(context, node, skipped)
}

/** Asks "can I e-mail you?" once, only when there is an address not answered about yet. */
async function askConsent(context: RunContext, node: CollectNode, asks: number): Promise<boolean> {
  if (!node.email_consent || !node.fields.includes("email")) return false

  const [contact] = await context.db.query<{ email: string | null; email_status: string }>(
    `select email, email_status from contacts where id = $1`,
    [context.contact.id],
  )
  if (!contact?.email || contact.email_status !== "captured") return false

  const question: SendMessageNode = {
    id: node.id,
    type: "send_message",
    text: node.email_consent.ask,
    quick_replies: [
      { id: "yes", title: node.email_consent.yes.slice(0, LIMITS.quickReplyTitle) },
      { id: "no", title: node.email_consent.no.slice(0, LIMITS.quickReplyTitle) },
    ],
    input: true,
  }
  if (!(await send(context, question))) return true

  const vars = { ...context.run.vars, consent: true, consent_asks: asks }
  await context.db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
  return true
}

/** Yes, no, or unclear: unclear is asked once more and then treated as no. */
async function continueConsent(context: RunContext, node: CollectNode, text: string): Promise<void> {
  const { db } = context
  const consent = node.email_consent
  const word = normalizeKeyword(text)
  const yes = Boolean(consent) && (word === normalizeKeyword(consent!.yes) || ["sim", "s", "yes", "y", "si", "pode", "claro", "quero"].includes(word))
  const no = Boolean(consent) && (word === normalizeKeyword(consent!.no) || ["nao", "n", "no", "agora nao", "nao quero"].includes(word))
  const asks = Number(context.run.vars.consent_asks ?? 1)

  if (!yes && !no && consent && asks < 2) {
    const vars = { ...context.run.vars, consent_asks: asks + 1 }
    context.run.vars = vars
    const again: SendMessageNode = {
      id: node.id,
      type: "send_message",
      text: consent.ask,
      quick_replies: [
        { id: "yes", title: consent.yes },
        { id: "no", title: consent.no },
      ],
      input: true,
    }
    if (!(await send(context, again))) return
    await db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
    return
  }

  // Only an explicit yes is consent; anything else is recorded as a no.
  await db.query(`update contacts set email_status = $2, email_status_at = now() where id = $1 and email_status = 'captured'`, [
    context.contact.id,
    yes ? "opted_in" : "declined",
  ])

  const vars = { ...context.run.vars, consent: undefined, consent_asks: undefined }
  await db.query(`update flow_runs set vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
  context.run.vars = vars

  if (await askNextExtra(context, node, context.run.vars.skipped ?? [])) return
  await advance(context, node.next, node.id)
}

/** The next extra question the contact has not answered, if any. */
async function pendingExtra(context: RunContext, node: CollectNode, skipped: string[]) {
  for (const extra of node.extras ?? []) {
    if (skipped.includes(extra.field)) continue

    const [definition] = await context.db.query<{ id: string; key: string; label: string; type: string; options: string[] | null }>(
      `select id, key, label, type, options from custom_fields where ig_account_id = $1 and key = $2`,
      [context.account.id, extra.field],
    )
    if (!definition) continue // the owner deleted the field: skip the question

    const [answered] = await context.db.query(
      `select 1 from contact_field_values where contact_id = $1 and field_id = $2 and btrim(value) <> ''`,
      [context.contact.id, definition.id],
    )
    if (!answered) return { extra, definition }
  }
  return null
}

/**
 * Asks the next extra question and waits. Returns true when the run stopped (a question
 * went out, or a failed send is already handled); false when there is nothing left.
 */
async function askNextExtra(context: RunContext, node: CollectNode, skipped: string[], asks = 1): Promise<boolean> {
  const next = await pendingExtra(context, node, skipped)
  if (!next) return false

  const { extra, definition } = next
  const quickReplies: { id: string; title: string }[] = []
  if (definition.type === "choice") {
    ;(definition.options ?? []).slice(0, 10).forEach((option, index) => {
      quickReplies.push({ id: `o${index}`, title: option.slice(0, LIMITS.quickReplyTitle) })
    })
  }
  if (extra.optional) quickReplies.push({ id: "skip", title: (node.skip_label || "Pular").slice(0, LIMITS.quickReplyTitle) })

  const question: SendMessageNode = {
    id: node.id,
    type: "send_message",
    text: extra.ask.trim() || `${definition.label}?`,
    ...(quickReplies.length ? { quick_replies: quickReplies, input: true } : {}),
  }
  if (!(await send(context, question))) return true

  const vars = { ...context.run.vars, extra: extra.field, extra_asks: asks, skipped }
  await context.db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
  return true
}

/** Saves, skips or asks again an extra answer; at the limit a person takes over. */
async function continueExtra(context: RunContext, node: CollectNode, text: string): Promise<void> {
  const { db } = context
  const key = String(context.run.vars.extra)
  const skipped = context.run.vars.skipped ?? []
  const extra = node.extras?.find((candidate) => candidate.field === key)

  const [definition] = await db.query<{ id: string; type: string; options: string[] | null }>(
    `select id, type, options from custom_fields where ig_account_id = $1 and key = $2`,
    [context.account.id, key],
  )

  const goOn = async (skippedNow: string[]) => {
    const vars = { ...context.run.vars, extra: undefined, extra_asks: undefined, skipped: skippedNow }
    await db.query(`update flow_runs set vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
    context.run.vars = vars

    if (await askNextExtra(context, node, skippedNow)) return
    await addEvent(db, context.run, "lead_captured")
    await advance(context, node.next, node.id)
  }

  if (!extra || !definition) return goOn(skipped) // the question no longer exists
  if (extra.optional && isSkip(text, node.skip_label)) return goOn([...skipped, key])

  const value = parseAnswer(definition, text)
  if (value) {
    // Typed by the person, so never marked as an AI guess.
    await db.query(
      `insert into contact_field_values (contact_id, field_id, value, by_ai) values ($1, $2, $3, false)
       on conflict (contact_id, field_id) do update set value = excluded.value, by_ai = false, updated_at = now()`,
      [context.contact.id, definition.id, value],
    )
    return goOn(skipped)
  }

  const asks = Number(context.run.vars.extra_asks ?? 1)
  if (asks >= node.max_asks) {
    await db.query(
      `update contacts set ai_mode = 'human', ai_handoff_reason = 'lead_incomplete', ai_handoff_at = now(), inbox_status = 'open' where id = $1`,
      [context.contact.id],
    )
    await finishRun(db, context.run.id, "done", "lead data incomplete")
    return
  }

  const [field] = await db.query<{ label: string }>(`select label from custom_fields where id = $1`, [definition.id])
  const label = field?.label ?? key
  const retry = (node.retry_text || "{missing}").replace("{missing}", label)
  if (!(await send(context, { id: node.id, type: "send_message", text: retry }))) return

  const vars = { ...context.run.vars, extra_asks: asks + 1 }
  await db.query(`update flow_runs set status = 'waiting', waiting_for = 'input', vars = $2 where id = $1`, [context.run.id, JSON.stringify(vars)])
}

// ---------------------------------------------------------------------------
// Sending

async function send(context: RunContext, node: SendMessageNode): Promise<boolean> {
  const { db, ig } = context
  const now = (context.now ?? (() => new Date()))()

  let recipient: IgRecipient
  if (node.private_reply) {
    const [comment] = await db.query<{ comment_id: string; created_at: Date }>(
      `select comment_id, created_at from comment_events where id = $1`,
      [context.run.comment_event_id],
    )
    if (!comment) return failRun(context, "private reply without a comment")
    if (now.getTime() - comment.created_at.getTime() > COMMENT_REPLY_WINDOW) {
      return expireRun(context, "more than 7 days have passed since the comment")
    }
    recipient = { comment_id: comment.comment_id }
  } else {
    const [contact] = await db.query<ContactRow>(`select id, igsid, last_inbound_at from contacts where id = $1`, [context.contact.id])
    if (!contact.last_inbound_at || now.getTime() - contact.last_inbound_at.getTime() > CONVERSATION_WINDOW) {
      return expireRun(context, "the 24 h window is closed")
    }
    recipient = { id: contact.igsid }
  }

  const profileUrl = context.account.platform === "facebook" ? `https://www.facebook.com/${context.account.ig_user_id}` : undefined
  const message = toIgMessage(node, context.run.id, context.account.username, profileUrl)

  try {
    const result = await ig.sendMessage(context.token, context.account.ig_user_id, recipient, message)

    await db.query(
      `insert into messages (contact_id, direction, mid, kind, body, sent_by, run_id)
       values ($1, 'out', $2, $3, $4, 'bot', $5) on conflict do nothing`,
      [context.contact.id, result.message_id ?? null, node.private_reply ? "private_reply" : "template", JSON.stringify(message), context.run.id],
    )
    await db.query(`update contacts set last_message_at = now() where id = $1`, [context.contact.id])

    if (node.private_reply) {
      await db.query(`update comment_events set status = 'replied', private_reply_mid = $2 where id = $1`, [
        context.run.comment_event_id,
        result.message_id ?? null,
      ])
    }

    if (context.run.attempts) {
      await db.query(`update flow_runs set attempts = 0, error = null where id = $1`, [context.run.id])
      context.run.attempts = 0
    }

    if (node.step) await addEvent(db, context.run, node.step)
    context.log?.("sent", { node: node.id, to: node.private_reply ? "comentario" : "dm", mid: result.message_id })
    return true
  } catch (error) {
    const detail = error instanceof IgError ? { message: error.message, code: error.code, status: error.status } : { message: String(error) }
    const attempts = context.run.attempts ?? 0

    // A Meta limit, a brief outage or the network: retry later instead of losing the person.
    if (retryable(error) && attempts < RETRY_MINUTES.length) {
      const resumeAt = new Date(now.getTime() + RETRY_MINUTES[attempts] * MINUTE)
      await db.query(
        `update flow_runs set status = 'waiting', waiting_for = 'time', resume_at = $2, attempts = attempts + 1, error = $3 where id = $1`,
        [context.run.id, resumeAt, JSON.stringify({ ...detail, retry: attempts + 1 })],
      )
      context.log?.("send postponed", {
        run: context.run.id,
        node: node.id,
        retry: attempts + 1,
        at: resumeAt.toISOString(),
        error: detail.message,
      })
      return false
    }

    await db.query(
      `insert into messages (contact_id, direction, kind, body, sent_by, run_id, error) values ($1, 'out', $2, $3, 'bot', $4, $5)`,
      [context.contact.id, node.private_reply ? "private_reply" : "template", JSON.stringify(message), context.run.id, JSON.stringify(detail)],
    )
    if (node.private_reply) {
      await db.query(`update comment_events set status = 'failed', error = $2 where id = $1`, [context.run.comment_event_id, JSON.stringify(detail)])
    }
    if (error instanceof IgError && error.tokenInvalid) {
      await db.query(`update ig_accounts set status = 'expired' where id = $1`, [context.account.id])
    }

    await addEvent(db, context.run, "failed")
    return failRun(context, detail.message)
  }
}

async function checkFollow(context: RunContext): Promise<boolean> {
  try {
    const profile = await context.ig.getProfile(context.token, context.contact.igsid)
    const follows = Boolean(profile.is_user_follow_business)
    await context.db.query(
      `update contacts set follows_business = $2, follows_checked_at = now(),
         username = coalesce($3, username), name = coalesce($4, name) where id = $1`,
      [context.contact.id, follows, profile.username ?? null, profile.name ?? null],
    )
    return follows
  } catch (error) {
    // Unchecked is treated as "does not follow": the retry limit prevents an endless loop.
    context.log?.("follow check failed", { contact: context.contact.id, error: String(error) })
    return false
  }
}

// ---------------------------------------------------------------------------
// Helpers

async function upsertContact(db: Db, accountId: string, igsid: string, username?: string, options: { inbound?: boolean } = {}): Promise<ContactRow> {
  const inbound = Boolean(options.inbound)
  const [contact] = await db.query<ContactRow>(
    `insert into contacts (ig_account_id, igsid, username, opted_in, last_inbound_at)
     values ($1, $2, $3, $4, case when $4 then now() end)
     on conflict (ig_account_id, igsid) do update set
       username = coalesce(excluded.username, contacts.username),
       opted_in = contacts.opted_in or excluded.opted_in,
       last_inbound_at = case when $4 then now() else contacts.last_inbound_at end,
       last_message_at = case when $4 then now() else contacts.last_message_at end,
       unread_count = contacts.unread_count + case when $4 then 1 else 0 end,
       inbox_status = case when $4 then 'open' else contacts.inbox_status end
     returning id, igsid, last_inbound_at`,
    [accountId, igsid, username ?? null, inbound],
  )
  return contact
}

async function addEvent(db: Db, run: FlowRun, step: string): Promise<void> {
  await db.query(`insert into automation_events (automation_id, contact_id, run_id, step) values ($1, $2, $3, $4)`, [
    run.automation_id,
    run.contact_id,
    run.id,
    step,
  ])
}

async function finishRun(db: Db, runId: string, status: "done" | "expired" | "failed", error?: string): Promise<void> {
  await db.query(`update flow_runs set status = $2, finished_at = now(), waiting_for = null, error = $3 where id = $1`, [
    runId,
    status,
    error ? JSON.stringify({ message: error }) : null,
  ])
}

async function failRun(context: RunContext, reason: string): Promise<false> {
  context.log?.("run failed", { run: context.run.id, why: reason })
  await finishRun(context.db, context.run.id, "failed", reason)
  return false
}

async function expireRun(context: RunContext, reason: string): Promise<false> {
  await finishRun(context.db, context.run.id, "expired", reason)
  return false
}

// ---------------------------------------------------------------------------
// Scheduled work

/** Runs whose postponed send is due: they resume at the same node. */
export async function resumeDueRuns(deps: EngineDeps, limit = 10): Promise<number> {
  const { db } = deps
  const now = (deps.now ?? (() => new Date()))()
  let resumed = 0

  while (resumed < limit) {
    const [run] = await db.query<FlowRun>(
      `update flow_runs set status = 'running', waiting_for = null, resume_at = null
       where id = (select id from flow_runs
                    where status = 'waiting' and waiting_for = 'time' and resume_at <= $1
                      and not exists (select 1 from contacts c join account_switches s on s.ig_account_id = c.ig_account_id
                                      where c.id = flow_runs.contact_id and s.module = 'automation' and not s.enabled)
                    order by resume_at limit 1 for update skip locked)
       returning *`,
      [now],
    )
    if (!run) break

    try {
      const [row] = await db.query<AccountRow & { graph: Graph; contact_igsid: string; last_inbound_at: Date | null }>(
        `select a.id, a.ig_user_id, a.username, a.access_token_enc, a.status, a.platform, a.user_id, v.graph,
                c.igsid as contact_igsid, c.last_inbound_at
           from contacts c join ig_accounts a on a.id = c.ig_account_id
           join automation_versions v on v.id = $2
          where c.id = $1`,
        [run.contact_id, run.version_id],
      )
      if (!row || row.status !== "ok") {
        await finishRun(db, run.id, "failed", "unknown or inactive account")
        resumed++
        continue
      }

      const account: AccountRow = {
        id: row.id,
        ig_user_id: row.ig_user_id,
        username: row.username,
        access_token_enc: row.access_token_enc,
        status: row.status,
        platform: row.platform,
        user_id: row.user_id,
      }
      const scoped = clientFor(deps, account)
      const token = decrypt(account.access_token_enc, deps.encKey)
      const contact: ContactRow = { id: run.contact_id, igsid: row.contact_igsid, last_inbound_at: row.last_inbound_at }

      deps.log?.("retry", { run: run.id, node: run.current_node, attempt: run.attempts })
      await advance({ ...scoped, account, token, graph: row.graph, contact, run }, run.current_node ?? row.graph.start, run.current_node)
      await publicReplyAfterRetry(scoped, token, run)
    } catch (error) {
      deps.log?.("retry failed", { run: run.id, error: String(error) })
      await finishRun(db, run.id, "failed", String(error))
    }
    resumed++
  }
  return resumed
}

/** When a retried first DM went out, the public reply that was waiting is sent now. */
async function publicReplyAfterRetry(deps: EngineDeps, token: string, run: FlowRun): Promise<void> {
  if (!run.comment_event_id) return

  const [comment] = await deps.db.query<{ comment_id: string; status: string; public_reply_id: string | null; trigger_id: string | null }>(
    `select comment_id, status, public_reply_id, trigger_id from comment_events where id = $1`,
    [run.comment_event_id],
  )
  if (!comment || comment.status !== "replied" || comment.public_reply_id || !comment.trigger_id) return

  const [already] = await deps.db.query(`select 1 from automation_events where run_id = $1 and step = 'public_replied'`, [run.id])
  if (already) return

  const [trigger] = await deps.db.query<TriggerRow>(`select * from triggers where id = $1`, [comment.trigger_id])
  if (trigger) await replyInPublic(deps, token, run.comment_event_id, comment.comment_id, trigger, run)
}

/** Runs waiting for a tap or an answer whose window has closed. Runs every 10 minutes. */
export async function expireStaleRuns(db: Db): Promise<number> {
  const rows = await db.query(
    `update flow_runs r set status = 'expired', finished_at = now(), waiting_for = null,
       error = '{"message":"the window closed while waiting for a tap"}'
     from contacts c
     where c.id = r.contact_id and r.status = 'waiting' and r.waiting_for in ('button', 'input')
       and r.started_at < now() - interval '7 days'
       and (c.last_inbound_at is null or c.last_inbound_at < now() - interval '24 hours')
     returning r.id`,
  )
  return rows.length
}
