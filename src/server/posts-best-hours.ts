// The owner's own history decides the suggested hours: no third-party benchmark, just the
// hours this account's posts actually went out (in the account's zone).

import type { Db } from "./db"
import { zoneParts } from "@/lib/timezone"

/**
 * The hours ("18:00") when this account's published posts most often went out. Empty until
 * there is enough history to mean something.
 */
export async function bestHours(db: Db, userId: string, accountId: string, timeZone: string, limit = 2): Promise<string[]> {
  const rows = await db.query<{ published_at: Date }>(
    `select published_at from social_posts
      where user_id = $1 and ig_account_id = $2 and status = 'published' and published_at is not null
      order by published_at desc limit 120`,
    [userId, accountId],
  )
  if (rows.length < 3) return []
  const counts = new Map<number, number>()
  for (const row of rows) {
    const hour = zoneParts(row.published_at, timeZone).hour
    counts.set(hour, (counts.get(hour) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, Math.max(1, Math.min(limit, 4)))
    .map(([hour]) => `${String(hour).padStart(2, "0")}:00`)
}
