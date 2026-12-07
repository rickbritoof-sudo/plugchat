// Per-account switches. The owner decides what each connected account may do:
//
//   automation     comment and DM automations fire (off: they stay saved, they do not fire)
//   posts          approved posts may be published or scheduled
//   ads            the Coordinator may operate this account's ads
//   like_comments  like public comments on a Facebook Page (opt-in, hourly cap)
//   publishing     master switch: nothing is published (post, Reel or ad) while it is off
//
// A switch is never inferred: with no row, automation and ads keep working, while posts,
// publishing and like_comments are off.

import type { Db } from "./db"
import { audit, type Actor } from "./coordinator-agents"

export const SWITCH_MODULES = ["automation", "posts", "ads", "publishing", "like_comments"] as const
export type SwitchModule = (typeof SWITCH_MODULES)[number]

/** What a missing row means for each module. */
export const SWITCH_DEFAULT: Record<SwitchModule, boolean> = {
  automation: true,
  ads: true,
  posts: false,
  publishing: false,
  like_comments: false,
}

export type SwitchState = { enabled: boolean; set: boolean }

/** Every module with its value and whether the owner ever set it. */
export async function getSwitches(db: Db, accountId: string): Promise<Record<SwitchModule, SwitchState>> {
  const rows = await db.query<{ module: SwitchModule; enabled: boolean }>(`select module, enabled from account_switches where ig_account_id = $1`, [
    accountId,
  ])

  const state = {} as Record<SwitchModule, SwitchState>
  for (const key of SWITCH_MODULES) {
    const row = rows.find((candidate) => candidate.module === key)
    state[key] = { enabled: row ? row.enabled : SWITCH_DEFAULT[key], set: Boolean(row) }
  }
  return state
}

/** A module's value without loading the others. */
export async function isOn(db: Db, accountId: string, moduleName: SwitchModule): Promise<boolean> {
  const [row] = await db.query<{ enabled: boolean }>(`select enabled from account_switches where ig_account_id = $1 and module = $2`, [
    accountId,
    moduleName,
  ])
  return row ? row.enabled : SWITCH_DEFAULT[moduleName]
}

/** Writes a switch and records who changed it, from what to what. `actor.keyName` is "panel" for the owner. */
export async function setSwitch(
  db: Db,
  actor: Actor,
  accountId: string,
  moduleName: SwitchModule,
  enabled: boolean,
): Promise<{ before: boolean; after: boolean }> {
  const before = await isOn(db, accountId, moduleName)

  await db.query(
    `insert into account_switches (ig_account_id, module, enabled) values ($1, $2, $3)
     on conflict (ig_account_id, module) do update set enabled = excluded.enabled, updated_at = now()`,
    [accountId, moduleName, enabled],
  )

  await audit(db, actor, {
    action: "switch.set",
    targetType: "switch",
    targetId: `${accountId}:${moduleName}`,
    before: { enabled: before },
    after: { enabled },
    confirmed: true,
  })

  return { before, after: enabled }
}

export type Gate = { code: "publishing_disabled" | "posts_disabled"; message: string }

// Both switches default to off. Use this predicate when selecting or claiming social_posts.
export const POST_SWITCHES_ON = `(select count(*) from account_switches
  where ig_account_id = social_posts.ig_account_id and enabled and module in ('publishing', 'posts')) = 2`

/**
 * Checked before any call to Meta that publishes something. null means allowed; the item's
 * own approval is a separate check. A post needs the posts module too; an ad only needs
 * the master switch.
 */
export async function publishGate(db: Db, accountId: string, kind: "post" | "ad"): Promise<Gate | null> {
  if (!(await isOn(db, accountId, "publishing"))) {
    return {
      code: "publishing_disabled",
      message: "publishing is turned off for this account: the owner turns it on in the dashboard (nothing was sent)",
    }
  }
  if (kind === "post" && !(await isOn(db, accountId, "posts"))) {
    return {
      code: "posts_disabled",
      message: "the posts module is turned off for this account: the owner turns it on in the dashboard (nothing was sent)",
    }
  }
  return null
}

export type AdGate = { code: "ads_disabled" | "publishing_disabled"; message: string }

/**
 * The switches of the account an ad account is linked to. An ad account with no link has no
 * switches to read and is therefore not blocked (link it in Anúncios to control it).
 * `publishes` means turning something on or raising spend, which also needs the master switch.
 */
export async function adGate(db: Db, userId: string, adAccountId: string, publishes: boolean): Promise<AdGate | null> {
  const [adAccount] = await db.query<{ ig_account_id: string | null }>(
    `select ig_account_id from meta_ad_accounts where id = $1 and user_id = $2`,
    [adAccountId, userId],
  )
  if (!adAccount?.ig_account_id) return null

  if (!(await isOn(db, adAccount.ig_account_id, "ads"))) {
    return {
      code: "ads_disabled",
      message: "the ads module is turned off for the account this ad account is linked to: the owner turns it on in the dashboard (nothing was sent)",
    }
  }

  if (publishes) {
    const gate = await publishGate(db, adAccount.ig_account_id, "ad")
    if (gate) return { code: "publishing_disabled", message: gate.message }
  }
  return null
}
