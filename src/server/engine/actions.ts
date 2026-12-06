// The "Actions" node: it changes the contact without sending anything. Every write stays
// inside the account of the run. If the owner deleted a field, renamed a stage or removed an
// option, that one action is skipped rather than breaking the conversation.

import type { Db } from "../db"
import { matchOption, tagName } from "../ai/contact-data"
import { ensureDeal, ensurePipeline, moveDeal } from "../crm"
import type { FlowAction } from "./graph"

type AccountRef = { id: string }
type FieldRow = { id: string; type: string; options: string[] | null }

export async function runActions(db: Db, account: AccountRef, contactId: string, items: FlowAction[]): Promise<string[]> {
  const applied: string[] = []
  for (const item of items) {
    try {
      if (await applyOne(db, account.id, contactId, item)) applied.push(item.kind)
    } catch {
      // see the note above: one bad action never stops the rest
    }
  }
  return applied
}

async function applyOne(db: Db, accountId: string, contactId: string, action: FlowAction): Promise<boolean> {
  switch (action.kind) {
    case "add_tag": {
      const name = tagName(action.tag)
      if (!name) return false

      await db.query(`insert into tags (ig_account_id, name) values ($1, $2) on conflict do nothing`, [accountId, name])
      const [tag] = await db.query<{ id: string }>(`select id from tags where ig_account_id = $1 and name = $2`, [accountId, name])
      if (!tag) return false

      // A flow adds the tag on purpose, so it also overrides an earlier manual removal.
      await db.query(`delete from contact_tags_removed where contact_id = $1 and tag_name = $2`, [contactId, name])
      await db.query(`insert into contact_tags (contact_id, tag_id, by_ai) values ($1, $2, false) on conflict do nothing`, [contactId, tag.id])
      return true
    }

    case "remove_tag": {
      const name = tagName(action.tag)
      if (!name) return false

      await db.query(
        `delete from contact_tags ct using tags t
          where ct.tag_id = t.id and t.ig_account_id = $1 and t.name = $2 and ct.contact_id = $3`,
        [accountId, name, contactId],
      )
      return true
    }

    case "set_field": {
      const [field] = await db.query<FieldRow>(`select id, type, options from custom_fields where ig_account_id = $1 and key = $2`, [
        accountId,
        action.field,
      ])
      if (!field) return false

      let value = action.value.replace(/\s+/g, " ").trim().slice(0, 200)
      if (!value) return false

      if (field.type === "choice") {
        const option = matchOption(field.options, value)
        if (!option) return false
        value = option
      }

      await db.query(
        `insert into contact_field_values (contact_id, field_id, value, by_ai) values ($1, $2, $3, false)
         on conflict (contact_id, field_id) do update set value = excluded.value, by_ai = false, updated_at = now()`,
        [contactId, field.id, value],
      )
      return true
    }

    case "move_stage": {
      // A card is created when the contact has none. "Lost" is never reached here because it
      // needs a reason; only the stages of this account's own funnel are considered.
      await ensureDeal(db, contactId)
      const pipeline = await ensurePipeline(db, accountId)
      const wanted = action.stage.trim().toLowerCase()
      const stage = pipeline.stages.find((candidate) => candidate.name.toLowerCase() === wanted && candidate.kind !== "lost")
      const [deal] = await db.query<{ id: string }>(
        `select id from crm_deals where contact_id = $1 order by (status = 'open') desc, updated_at desc limit 1`,
        [contactId],
      )
      if (!stage || !deal) return false

      const result = await moveDeal(db, { dealId: deal.id, accountIds: [accountId], stageId: stage.id, actor: { by: "system" } })
      return result.ok
    }
  }
}
