import { describe, expect, it } from "vitest"
import { listContactsWithData } from "./contact-fields"
import { openDb } from "./db"
import { inboxCounts, listConversations, type InboxFilters } from "./inbox"

describe("workspace lists", () => {
  it("paginates contacts and conversations within the user's accounts", async () => {
    const db = await openDb({ pgliteDir: "memory://", url: "" })
    const [owner, other] = await db.query<{ id: string }>(
      `insert into users (email, password_hash) values ('owner@example.test', 'test'), ('other@example.test', 'test') returning id`,
    )
    const [main, second, unrelated] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, 'main', 'main', decode('00', 'hex'), now()),
              ($1, 'second', 'second', decode('00', 'hex'), now()),
              ($2, 'unrelated', 'unrelated', decode('00', 'hex'), now())
       returning id`,
      [owner.id, other.id],
    )
    await db.query(
      `insert into contacts (ig_account_id, igsid, username, last_message_at, unread_count)
       values ($1, '1', 'maria', '2026-01-01', 1),
              ($1, '2', 'ana', '2026-01-03', 0),
              ($2, '3', 'bia', '2026-01-02', 1),
              ($3, '4', 'lia', '2026-01-04', 1)`,
      [main.id, second.id, unrelated.id],
    )

    const filters: InboxFilters = { folder: "all", status: "open", unread: false, sort: "new", q: "" }
    const firstPage = await listConversations(owner.id, filters, 2, db)
    const secondPage = await listConversations(owner.id, { ...filters, offset: 2 }, 2, db)
    const filtered = await listConversations(owner.id, { ...filters, accountId: second.id }, 2, db)
    expect(firstPage.map((row) => row.username)).toEqual(["ana", "bia"])
    expect(secondPage.map((row) => row.username)).toEqual(["maria"])
    expect(filtered.map((row) => row.account_id)).toEqual([second.id])
    expect(await listConversations(owner.id, { ...filters, accountId: unrelated.id }, 2, db)).toEqual([])
    expect(await inboxCounts(owner.id, db, second.id)).toMatchObject({ open: 1, unread: 1 })

    const contacts = await listContactsWithData(db, owner.id, { q: "a", limit: 2, offset: 2 })
    expect(contacts.map((row) => row.username)).toEqual(["maria"])
  })
})
