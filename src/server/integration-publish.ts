// Publishing and metrics for the non-Meta integrations.
//
// LinkedIn keeps one row per post in integration_posts because UGC Posts reports likes
// and comments per post; Google Business Profile publishes Local Posts, so the row records
// what went out and the location-level performance numbers live on integration_accounts.
//
// Every query is scoped by user_id. The access token only exists inside this module:
// accessTokenFor renews it when needed and the provider receives it directly.

import type { Db } from "./db"
import { safeDetail } from "./connect-threads"
import { IntegrationError, emptyMetrics, numberOrNull, type IntegrationMetrics } from "./integration-types"
import {
  accessTokenFor,
  integrationProviderFor,
  type IntegrationAccountView,
  type IntegrationProviderId,
  type IntegrationProviders,
} from "./integrations"
import { GoogleMyBusinessProvider, LinkedInProvider } from "./integrationRegistry"
import type { LinkedInVisibility } from "./linkedin"
import { LINKEDIN_MAX_POST_CHARS } from "./linkedin"
import { GMB_MAX_SUMMARY_CHARS } from "./google-my-business"

/** Only posts and locations touched in this window keep getting polled. */
const METRICS_MAX_AGE_DAYS = 30
/** A post or location is re-read at most once per this many hours. */
const METRICS_EVERY_HOURS = 6
const DEFAULT_METRICS_LIMIT = 25
const MAX_METRICS_LIMIT = 200
const MAX_BODY_INPUT = 6_000
const MAX_URL_INPUT = 2_000

export type IntegrationPostStatus = "published" | "failed"

export type IntegrationPostView = {
  id: string
  provider: IntegrationProviderId
  account_id: string
  body: string
  media_url: string | null
  external_id: string | null
  permalink: string | null
  status: IntegrationPostStatus
  error: string | null
  metrics: IntegrationMetrics
  metrics_at: Date | null
  created_at: Date
  published_at: Date | null
}

type IntegrationPostRow = {
  id: string
  integration_account_id: string
  provider: IntegrationProviderId
  body: string
  media_url: string | null
  external_id: string | null
  permalink: string | null
  status: IntegrationPostStatus
  error: string | null
  metrics: unknown
  metrics_at: Date | null
  created_at: Date
  published_at: Date | null
}

const POST_COLUMNS = `id, integration_account_id, provider, body, media_url, external_id, permalink, status, error, metrics, metrics_at, created_at, published_at`

function metricsFrom(value: unknown): IntegrationMetrics {
  const out = emptyMetrics()
  if (!value || typeof value !== "object" || Array.isArray(value)) return out
  const src = value as Record<string, unknown>
  for (const key of Object.keys(out) as (keyof IntegrationMetrics)[]) {
    out[key] = numberOrNull(src[key])
  }
  return out
}

function postView(row: IntegrationPostRow): IntegrationPostView {
  return {
    id: row.id,
    provider: row.provider,
    account_id: row.integration_account_id,
    body: row.body,
    media_url: row.media_url,
    external_id: row.external_id,
    permalink: row.permalink,
    status: row.status,
    error: row.error,
    metrics: metricsFrom(row.metrics),
    metrics_at: row.metrics_at,
    created_at: row.created_at,
    published_at: row.published_at,
  }
}

export type PublishIntegrationError = "empty" | "tooLong" | "image" | "expired" | "provider"

export type PublishIntegrationResult =
  | { ok: true; post: IntegrationPostView }
  | { ok: false; error: PublishIntegrationError; detail?: string }

function stringMeta(metadata: Record<string, unknown>, key: string): string {
  const value = metadata?.[key]
  return typeof value === "string" ? value.trim() : ""
}

/**
 * Publishes text through a connected account: accessTokenFor → provider.postContent → row.
 * A provider refusal leaves a row with status = 'failed' and the sanitized reason, so the
 * panel shows what happened; input errors and an expired connection leave no row behind.
 */
export async function publishIntegrationPost(a: {
  db: Db
  userId: string
  accountId: string
  body: string
  linkUrl?: string
  mediaUrl?: string
  language?: string
  visibility?: LinkedInVisibility
  encKey: string
  fetchImpl?: typeof fetch
  providers?: IntegrationProviders
  log?: (m: string, d?: unknown) => void
}): Promise<PublishIntegrationResult> {
  const body = String(a.body ?? "").trim().slice(0, MAX_BODY_INPUT)
  if (!body) return { ok: false, error: "empty" }
  const linkUrl = String(a.linkUrl ?? "").trim().slice(0, MAX_URL_INPUT)
  const mediaUrl = String(a.mediaUrl ?? "").trim().slice(0, MAX_URL_INPUT)

  let token: string
  let account: IntegrationAccountView
  try {
    ;({ token, account } = await accessTokenFor({
      db: a.db,
      userId: a.userId,
      accountId: a.accountId,
      encKey: a.encKey,
      fetchImpl: a.fetchImpl,
      providers: a.providers,
    }))
  } catch (e) {
    const expired = e instanceof IntegrationError && e.status === 401
    return expired
      ? { ok: false, error: "expired" }
      : { ok: false, error: "provider", detail: safeDetail(e, []) }
  }

  const provider = integrationProviderFor(account.provider, a.providers, a.fetchImpl)
  let published: { id: string; url?: string }

  try {
    if (account.provider === "linkedin") {
      if (mediaUrl) return { ok: false, error: "image" }
      if (body.length > LINKEDIN_MAX_POST_CHARS) return { ok: false, error: "tooLong", detail: String(LINKEDIN_MAX_POST_CHARS) }
      const authorUrn = stringMeta(account.metadata, "authorUrn") || `urn:li:person:${account.external_id}`
      const linkedin = provider as unknown as LinkedInProvider
      published = await linkedin.postContent(token, {
        text: body,
        authorUrn,
        ...(a.visibility ? { visibility: a.visibility } : {}),
        ...(linkUrl ? { articleUrl: linkUrl } : {}),
      })
    } else {
      if (body.length > GMB_MAX_SUMMARY_CHARS) return { ok: false, error: "tooLong", detail: String(GMB_MAX_SUMMARY_CHARS) }
      const accountId = stringMeta(account.metadata, "accountId")
      const locationId = stringMeta(account.metadata, "locationId")
      if (!accountId || !locationId) {
        return { ok: false, error: "provider", detail: "location metadata missing; reconnect the account" }
      }
      const gmb = provider as unknown as GoogleMyBusinessProvider
      published = await gmb.postContent(token, {
        accountId,
        locationId,
        summary: body,
        ...(a.language?.trim() ? { languageCode: a.language.trim() } : {}),
        ...(mediaUrl ? { media: [{ mediaFormat: "PHOTO" as const, sourceUrl: mediaUrl }] } : {}),
        ...(linkUrl ? { callToAction: { actionType: "LEARN_MORE", url: linkUrl } } : {}),
      })
    }
  } catch (e) {
    const detail = safeDetail(e, [token])
    const expired = e instanceof IntegrationError && e.status === 401
    a.log?.("[integrations] publish failed", { provider: account.provider, account: account.username, detail })
    await a.db.query(
      `insert into integration_posts (user_id, integration_account_id, provider, body, media_url, status, error)
       values ($1, $2, $3, $4, $5, 'failed', $6)`,
      [a.userId, account.id, account.provider, body, mediaUrl || null, detail],
    )
    return expired ? { ok: false, error: "expired", detail } : { ok: false, error: "provider", detail }
  }

  const permalink =
    published.url?.trim() || (account.provider === "linkedin" ? `https://www.linkedin.com/feed/update/${published.id}` : null)
  const [row] = await a.db.query<IntegrationPostRow>(
    `insert into integration_posts
       (user_id, integration_account_id, provider, body, media_url, external_id, permalink, status, published_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'published', now())
     returning ${POST_COLUMNS}`,
    [a.userId, account.id, account.provider, body, mediaUrl || null, published.id, permalink],
  )
  return { ok: true, post: postView(row) }
}

/** Recent posts of every account of one provider, newest first, grouped by account id. */
export async function listIntegrationPostsByProvider(
  db: Db,
  userId: string,
  provider: IntegrationProviderId,
  perAccount = 3,
): Promise<Map<string, IntegrationPostView[]>> {
  const take = Math.min(Math.max(Math.trunc(perAccount), 1), 20)
  const rows = await db.query<IntegrationPostRow & { rn: string | number }>(
    `select ${POST_COLUMNS.split(", ").map((c) => `p.${c}`).join(", ")}, p.rn from (
       select ${POST_COLUMNS}, row_number() over (partition by integration_account_id order by created_at desc, id desc) as rn
       from integration_posts
       where user_id = $1 and provider = $2
     ) p where p.rn <= $3 order by p.created_at desc, p.id desc`,
    [userId, provider, take],
  )
  const out = new Map<string, IntegrationPostView[]>()
  for (const row of rows) {
    const view = postView(row)
    const list = out.get(view.account_id)
    if (list) list.push(view)
    else out.set(view.account_id, [view])
  }
  return out
}

export type IntegrationMetricsResult = { updated: number; failed: number }

type MetricsRefreshOptions = {
  db: Db
  encKey: string
  limit?: number
  maxAgeDays?: number
  everyHours?: number
  fetchImpl?: typeof fetch
  providers?: IntegrationProviders
  log?: (m: string, d?: unknown) => void
}

function clampLimit(limit: number | undefined): number {
  const n = Math.trunc(limit ?? DEFAULT_METRICS_LIMIT)
  if (!Number.isFinite(n)) return DEFAULT_METRICS_LIMIT
  return Math.min(Math.max(n, 1), MAX_METRICS_LIMIT)
}

/** Reads likes and comments for recent LinkedIn posts (one token lookup per account). */
export async function refreshLinkedInPostMetrics(a: MetricsRefreshOptions): Promise<IntegrationMetricsResult> {
  const limit = clampLimit(a.limit)
  const rows = await a.db.query<{ id: string; account_id: string; user_id: string; external_id: string }>(
    `select p.id, p.integration_account_id as account_id, ac.user_id, p.external_id
     from integration_posts p
     join integration_accounts ac on ac.id = p.integration_account_id
     where p.provider = 'linkedin' and p.status = 'published' and p.external_id is not null
       and ac.status = 'ok'
       and p.created_at > now() - make_interval(days => $1)
       and (p.metrics_at is null or p.metrics_at < now() - make_interval(hours => $2))
     order by p.metrics_at asc nulls first, p.created_at desc
     limit $3`,
    [a.maxAgeDays ?? METRICS_MAX_AGE_DAYS, a.everyHours ?? METRICS_EVERY_HOURS, limit],
  )
  const tokens = new Map<string, Promise<{ token: string }>>()
  const tokenFor = (userId: string, accountId: string) => {
    const key = `${userId}:${accountId}`
    let pending = tokens.get(key)
    if (!pending) {
      pending = accessTokenFor({
        db: a.db,
        userId,
        accountId,
        encKey: a.encKey,
        fetchImpl: a.fetchImpl,
        providers: a.providers,
      })
      tokens.set(key, pending)
    }
    return pending
  }

  let updated = 0
  let failed = 0
  const provider = integrationProviderFor("linkedin", a.providers, a.fetchImpl) as unknown as LinkedInProvider
  for (const row of rows) {
    try {
      const { token } = await tokenFor(row.user_id, row.account_id)
      const metrics = await provider.getMetrics(token, { postUrn: row.external_id })
      await a.db.query(
        `update integration_posts set metrics = $2::jsonb, metrics_at = now() where id = $1 and user_id = $3`,
        [row.id, JSON.stringify(metrics), row.user_id],
      )
      updated++
    } catch (e) {
      failed++
      a.log?.("[integrations] could not read LinkedIn post metrics", { detail: safeDetail(e, []) })
    }
  }
  return { updated, failed }
}

/** Reads 30-day performance for Google Business Profile locations that are due. */
export async function refreshGmbAccountMetrics(a: MetricsRefreshOptions): Promise<IntegrationMetricsResult> {
  const limit = clampLimit(a.limit)
  const rows = await a.db.query<{ id: string; user_id: string; metadata: Record<string, unknown> }>(
    `select id, user_id, metadata from integration_accounts
     where provider = 'gmb' and status = 'ok'
       and (metrics_at is null or metrics_at < now() - make_interval(hours => $1))
     order by metrics_at asc nulls first, created_at
     limit $2`,
    [a.everyHours ?? METRICS_EVERY_HOURS, limit],
  )
  const provider = integrationProviderFor("gmb", a.providers, a.fetchImpl) as unknown as GoogleMyBusinessProvider
  let updated = 0
  let failed = 0
  for (const row of rows) {
    const locationId = stringMeta(row.metadata ?? {}, "locationId")
    if (!locationId) {
      failed++
      continue
    }
    try {
      const { token } = await accessTokenFor({
        db: a.db,
        userId: row.user_id,
        accountId: row.id,
        encKey: a.encKey,
        fetchImpl: a.fetchImpl,
        providers: a.providers,
      })
      const metrics = await provider.getMetrics(token, { locationId })
      await a.db.query(
        `update integration_accounts set metrics = $2::jsonb, metrics_at = now(), updated_at = now() where id = $1 and user_id = $3`,
        [row.id, JSON.stringify(metrics), row.user_id],
      )
      updated++
    } catch (e) {
      failed++
      a.log?.("[integrations] could not read GMB metrics", { detail: safeDetail(e, []) })
    }
  }
  return { updated, failed }
}

/** One pass over both providers, called from the worker's hourly refresh. */
export async function refreshIntegrationMetrics(
  a: MetricsRefreshOptions,
): Promise<{ linkedin: IntegrationMetricsResult; gmb: IntegrationMetricsResult }> {
  const linkedin = await refreshLinkedInPostMetrics(a)
  const gmb = await refreshGmbAccountMetrics(a)
  return { linkedin, gmb }
}

/** Stored location performance for the panel, keyed by account id. Never selects tokens. */
export async function listIntegrationAccountMetrics(
  db: Db,
  userId: string,
  provider: IntegrationProviderId,
): Promise<Map<string, { metrics: IntegrationMetrics; metrics_at: Date | null }>> {
  const rows = await db.query<{ id: string; metrics: unknown; metrics_at: Date | null }>(
    `select id, metrics, metrics_at from integration_accounts where user_id = $1 and provider = $2`,
    [userId, provider],
  )
  const out = new Map<string, { metrics: IntegrationMetrics; metrics_at: Date | null }>()
  for (const row of rows) out.set(row.id, { metrics: metricsFrom(row.metrics), metrics_at: row.metrics_at })
  return out
}
