// Turns a Meta webhook body into one row per useful event. Meta retries deliveries, so each
// row carries a key that makes the database ignore a second copy of the same event.

import type { Db } from "../db"

export type IngestItem = { dedupe_key: string; ig_user_id: string; field: string; payload: unknown }

type Change = { field?: string; value?: { id?: string } & FeedValue }
type Messaging = {
  sender?: { id?: string }
  recipient?: { id?: string }
  timestamp?: number
  message?: { mid?: string; is_echo?: boolean }
  postback?: { mid?: string; payload?: string }
  read?: unknown
}
type Entry = { id?: string; time?: number; changes?: Change[]; messaging?: Messaging[] }

/** A Page "feed" change. Only a newly added comment becomes an event. */
type FeedValue = {
  item?: string
  verb?: string
  comment_id?: string
  post_id?: string
  parent_id?: string
  message?: string
  from?: { id?: string; name?: string }
}

const isNewComment = (v: FeedValue | undefined): v is FeedValue & { comment_id: string; post_id: string } =>
  v?.item === "comment" && v.verb === "add" && Boolean(v.comment_id && v.post_id)

/** Comment events share one shape on both networks, so the engine needs no branch. */
function commentFromFeed(v: FeedValue & { comment_id: string; post_id: string }): unknown {
  return {
    id: v.comment_id,
    text: v.message ?? "",
    from: { id: v.from?.id, username: v.from?.name },
    media: { id: v.post_id },
    parent_id: v.parent_id && v.parent_id !== v.post_id ? v.parent_id : undefined,
  }
}

function messagingItems(ig: string, m: Messaging): IngestItem[] {
  if (m.read) return []

  // Copies of what the business sent, whether from Plugchat or from the Meta app.
  if (m.message?.is_echo) {
    return m.message.mid ? [{ dedupe_key: `echo:${m.message.mid}`, ig_user_id: ig, field: "echo", payload: m }] : []
  }

  if (m.postback) {
    const key = m.postback.mid ?? `${m.sender?.id}:${m.timestamp}:${m.postback.payload}`
    return [{ dedupe_key: `postback:${key}`, ig_user_id: ig, field: "messaging_postbacks", payload: m }]
  }

  if (m.message?.mid) return [{ dedupe_key: `mid:${m.message.mid}`, ig_user_id: ig, field: "messages", payload: m }]
  return []
}

export function toIngestItems(body: unknown): IngestItem[] {
  const entries = ((body as { entry?: Entry[] } | null)?.entry ?? []) as Entry[]
  const items: IngestItem[] = []

  for (const entry of entries) {
    const ig = String(entry.id ?? "")
    if (!ig) continue

    for (const change of entry.changes ?? []) {
      const value = change.value
      if (change.field === "comments" && value?.id) {
        items.push({ dedupe_key: `comment:${value.id}`, ig_user_id: ig, field: "comments", payload: value })
      }
      if (change.field === "feed" && isNewComment(value)) {
        items.push({ dedupe_key: `comment:${value.comment_id}`, ig_user_id: ig, field: "comments", payload: commentFromFeed(value) })
      }
    }

    for (const event of entry.messaging ?? []) items.push(...messagingItems(ig, event))
  }

  return items
}

/** Stores only what is new and reports how many rows were added. */
export async function ingest(db: Db, items: IngestItem[]): Promise<number> {
  let added = 0
  for (const item of items) {
    const rows = await db.query(
      `insert into webhook_events (dedupe_key, ig_user_id, field, payload)
       values ($1, $2, $3, $4) on conflict (dedupe_key) do nothing returning id`,
      [item.dedupe_key, item.ig_user_id, item.field, JSON.stringify(item.payload)],
    )
    added += rows.length
  }
  return added
}
