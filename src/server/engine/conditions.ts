// The facts a "Condition" node may ask about. Every answer comes from the database, inside
// the account that owns the run, so tags and contacts of another account never count.

import type { Db } from "../db"
import { inOfficeHours } from "../ai/schedule"
import { userTimezone } from "../ai/dm"
import { LEAD_FIELD_KEY } from "./lead"
import type { Condition } from "./graph"

type AccountRef = { id: string; user_id?: string }

const exists = async (db: Db, sql: string, params: unknown[]): Promise<boolean> => {
  const [row] = await db.query<{ n: number }>(sql, params)
  return row.n > 0
}

export async function evaluateCondition(
  db: Db,
  condition: Condition,
  account: AccountRef,
  contactId: string,
  now = new Date(),
): Promise<boolean> {
  switch (condition.kind) {
    case "has_field":
      return exists(
        db,
        `select count(*)::int n from contact_field_values v
           join custom_fields f on f.id = v.field_id
          where v.contact_id = $1 and f.key = $2 and btrim(v.value) <> ''`,
        [contactId, LEAD_FIELD_KEY[condition.field].key],
      )

    case "has_tag":
      return exists(
        db,
        `select count(*)::int n from contact_tags ct
           join tags t on t.id = ct.tag_id
          where ct.contact_id = $1 and t.ig_account_id = $2 and lower(t.name) = lower($3)`,
        [contactId, account.id, condition.tag.trim()],
      )

    case "origin": {
      const [contact] = await db.query<{ source_channel: string | null }>(
        `select source_channel from contacts where id = $1 and ig_account_id = $2`,
        [contactId, account.id],
      )
      return Boolean(contact?.source_channel && condition.channels.includes(contact.source_channel))
    }

    case "office_hours": {
      const timezone = account.user_id ? await userTimezone(db, account.user_id) : "UTC"
      return inOfficeHours({ mode: "inside", days: condition.days, start: condition.start, end: condition.end }, now, timezone)
    }
  }
}
