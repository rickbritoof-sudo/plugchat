import { beforeEach, describe, expect, it } from "vitest"
import { openDb, type Db } from "./db"
import { bestHours } from "./posts-best-hours"

describe("best hours", () => {
  let db: Db
  let userId: string
  let accountId: string

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    ;[{ id: userId }] = await db.query<{ id: string }>(`insert into users (email, password_hash) values ('dona@x.com', 'x') returning id`)
    ;[{ id: accountId }] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at, platform)
       values ($1, 'ig-a', 'rick', 'x', now() + interval '60 days', 'instagram_fb') returning id`,
      [userId],
    )
  })

  const published = (at: string, account = accountId) =>
    db.query(
      `insert into social_posts (user_id, ig_account_id, type, media_urls, caption, hashtags, status, published_at, created_by)
       values ($1, $2, 'image', '[]'::jsonb, 'x', '', 'published', $3, 'panel')`,
      [userId, account, new Date(at)],
    )

  it("says nothing until there is enough history", async () => {
    await published("2026-12-01T21:00:00Z") // 18:00 in São Paulo
    await published("2026-12-02T21:00:00Z")
    expect(await bestHours(db, userId, accountId, "America/Sao_Paulo")).toEqual([])
  })

  it("picks the hours this account actually posts at, in its own zone", async () => {
    for (const day of ["01", "02", "03", "04"]) await published(`2026-12-${day}T21:00:00Z`) // 18:00
    for (const day of ["05", "06"]) await published(`2026-12-${day}T15:00:00Z`) // 12:00
    await published("2026-12-07T12:00:00Z") // 09:00
    expect(await bestHours(db, userId, accountId, "America/Sao_Paulo")).toEqual(["18:00", "12:00"])
  })

  it("never mixes another account's posts", async () => {
    const [{ id: other }] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at, platform)
       values ($1, 'ig-b', 'outra', 'x', now() + interval '60 days', 'instagram_fb') returning id`,
      [userId],
    )
    for (const day of ["01", "02", "03"]) await published(`2026-12-${day}T12:00:00Z`, other)
    expect(await bestHours(db, userId, accountId, "America/Sao_Paulo")).toEqual([])
  })
})
