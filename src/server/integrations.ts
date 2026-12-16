// Stored connections for the non-Meta integrations (LinkedIn and Google Business Profile).
// Tokens are sealed with TOKEN_ENC_KEY; every query is scoped by user_id. Nothing here
// returns a token to the panel: the UI only sees IntegrationAccountView rows.

import type { Db } from "./db"
import { decrypt, encrypt } from "./crypto"
import { env } from "./env"
import { IntegrationError, type IntegrationProvider, type OAuthTokenSet } from "./integration-types"
import { integrationRegistry, GoogleMyBusinessProvider, LinkedInProvider } from "./integrationRegistry"
import type { LinkedInProfile } from "./linkedin"
import { safeDetail } from "./connect-threads"

export type IntegrationProviderId = "linkedin" | "gmb"
export type IntegrationStatus = "ok" | "expired" | "disconnected"
export type ConnectStep = "code" | "profile" | "locations"

export type IntegrationAccountView = {
  id: string
  provider: IntegrationProviderId
  external_id: string
  username: string
  profile_pic_url: string | null
  status: IntegrationStatus
  token_expires_at: Date
  scopes: string[]
  metadata: Record<string, unknown>
  created_at: Date
}

export type IntegrationAccountRow = IntegrationAccountView & {
  user_id: string
  access_token_enc: Uint8Array
  refresh_token_enc: Uint8Array | null
  updated_at: Date
}

export type ConnectIntegrationResult =
  | { ok: true; username: string; count: number; skipped: number }
  | {
      ok: false
      error: "exchange" | "profile" | "locations" | "taken" | "nolocations"
      step?: ConnectStep
      detail?: string
    }

export type IntegrationProviders = {
  linkedin?: LinkedInProvider
  gmb?: GoogleMyBusinessProvider
}

const LINKEDIN_TOKEN_SECONDS = 60 * 86_400
const GMB_TOKEN_SECONDS = 3_600
const REFRESH_AHEAD_DAYS = 7
const ACCESS_SAFETY_MS = 60_000

function defaultTokenSeconds(provider: IntegrationProviderId): number {
  return provider === "linkedin" ? LINKEDIN_TOKEN_SECONDS : GMB_TOKEN_SECONDS
}

function scopesOf(tokens: OAuthTokenSet, fallback: readonly string[]): string[] {
  const parsed = tokens.scope?.split(/[\s,]+/).filter(Boolean) ?? []
  return parsed.length ? [...new Set(parsed)] : [...fallback]
}

function safeLogDetail(e: unknown, secrets: string[]): string {
  return safeDetail(e, secrets.filter((s): s is string => typeof s === "string" && s.length > 0))
}

/** The provider for an account: the injected one (tests), a fetch-backed one, or the registry's. */
export function integrationProviderFor(
  id: IntegrationProviderId,
  providers?: IntegrationProviders,
  fetchImpl?: typeof fetch,
): IntegrationProvider<never, never> {
  const custom = providers?.[id]
  if (custom) return custom as unknown as IntegrationProvider<never, never>
  if (fetchImpl) {
    return (id === "linkedin" ? new LinkedInProvider({ fetchImpl }) : new GoogleMyBusinessProvider({ fetchImpl })) as unknown as IntegrationProvider<never, never>
  }
  return integrationRegistry.require(id)
}

async function upsertAccount(a: {
  db: Db
  userId: string
  provider: IntegrationProviderId
  externalId: string
  username: string
  profilePicUrl: string | null
  accessToken: string
  refreshToken?: string
  expiresIn: number
  scopes: string[]
  metadata: Record<string, unknown>
  encKey: string
}): Promise<boolean> {
  const rows = await a.db.query<{ id: string }>(
    `insert into integration_accounts
       (user_id, provider, external_id, username, profile_pic_url, access_token_enc, refresh_token_enc, token_expires_at, scopes, status, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8), $9, 'ok', $10::jsonb)
     on conflict (provider, external_id) do update set
       username = excluded.username,
       profile_pic_url = excluded.profile_pic_url,
       access_token_enc = excluded.access_token_enc,
       refresh_token_enc = coalesce(excluded.refresh_token_enc, integration_accounts.refresh_token_enc),
       token_expires_at = excluded.token_expires_at,
       scopes = excluded.scopes,
       status = 'ok',
       metadata = excluded.metadata,
       updated_at = now()
     where integration_accounts.user_id = excluded.user_id
     returning id`,
    [
      a.userId,
      a.provider,
      a.externalId,
      a.username,
      a.profilePicUrl,
      encrypt(a.accessToken, a.encKey),
      a.refreshToken ? encrypt(a.refreshToken, a.encKey) : null,
      a.expiresIn,
      a.scopes,
      JSON.stringify(a.metadata),
    ],
  )
  return rows.length > 0
}

/** Connects a LinkedIn member: code → tokens → /me → upsert. Never logs or returns a token. */
export async function connectLinkedIn(a: {
  db: Db
  userId: string
  provider: Pick<LinkedInProvider, "tokenExchange" | "getProfile">
  code: string
  redirectUri: string
  encKey: string
  log?: (m: string, d?: unknown) => void
}): Promise<ConnectIntegrationResult> {
  let tokens: OAuthTokenSet
  try {
    tokens = await a.provider.tokenExchange(a.code, a.redirectUri)
  } catch (e) {
    const detail = safeLogDetail(e, [a.code, env.linkedinClientSecret() ?? ""])
    a.log?.("[linkedin] token exchange failed", { redirectUri: a.redirectUri, detail })
    return { ok: false, error: "exchange", step: "code", detail }
  }
  const hide = [a.code, env.linkedinClientSecret() ?? "", tokens.access_token, tokens.refresh_token ?? ""]

  let profile: LinkedInProfile
  try {
    profile = await a.provider.getProfile(tokens.access_token)
  } catch (e) {
    const detail = safeLogDetail(e, hide)
    a.log?.("[linkedin] could not read the profile", { detail })
    return { ok: false, error: "profile", step: "profile", detail }
  }

  const saved = await upsertAccount({
    db: a.db,
    userId: a.userId,
    provider: "linkedin",
    externalId: profile.id,
    username: profile.name,
    profilePicUrl: profile.pictureUrl ?? null,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in ?? LINKEDIN_TOKEN_SECONDS,
    scopes: scopesOf(tokens, a.provider instanceof LinkedInProvider ? a.provider.scopes : ["r_liteprofile", "w_member_social", "r_organization_social"]),
    metadata: { memberId: profile.id, authorUrn: profile.urn },
    encKey: a.encKey,
  })
  if (!saved) return { ok: false, error: "taken" }
  return { ok: true, username: profile.name, count: 1, skipped: 0 }
}

/** Connects every location under the Google account: code → tokens → locations → upsert. */
export async function connectGmb(a: {
  db: Db
  userId: string
  provider: Pick<GoogleMyBusinessProvider, "tokenExchange" | "listLocations">
  code: string
  redirectUri: string
  encKey: string
  log?: (m: string, d?: unknown) => void
}): Promise<ConnectIntegrationResult> {
  let tokens: OAuthTokenSet
  try {
    tokens = await a.provider.tokenExchange(a.code, a.redirectUri)
  } catch (e) {
    const detail = safeLogDetail(e, [a.code, env.gmbClientSecret() ?? ""])
    a.log?.("[gmb] token exchange failed", { redirectUri: a.redirectUri, detail })
    return { ok: false, error: "exchange", step: "code", detail }
  }
  const hide = [a.code, env.gmbClientSecret() ?? "", tokens.access_token, tokens.refresh_token ?? ""]

  let locations: Awaited<ReturnType<Pick<GoogleMyBusinessProvider, "listLocations">["listLocations"]>>
  try {
    locations = await a.provider.listLocations(tokens.access_token)
  } catch (e) {
    const detail = safeLogDetail(e, hide)
    a.log?.("[gmb] could not list locations", { detail })
    return { ok: false, error: "locations", step: "locations", detail }
  }
  if (!locations.length) {
    a.log?.("[gmb] the Google account has no business locations", {})
    return { ok: false, error: "nolocations", step: "locations" }
  }

  const scopes = scopesOf(tokens, a.provider instanceof GoogleMyBusinessProvider ? a.provider.scopes : ["https://www.googleapis.com/auth/business.manage"])
  let saved = 0
  let skipped = 0
  let firstName = locations[0].title
  for (const location of locations) {
    const ok = await upsertAccount({
      db: a.db,
      userId: a.userId,
      provider: "gmb",
      externalId: `accounts/${location.accountId}/locations/${location.locationId}`,
      username: location.title,
      profilePicUrl: null,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in ?? GMB_TOKEN_SECONDS,
      scopes,
      metadata: {
        accountId: location.accountId,
        locationId: location.locationId,
        ...(location.address ? { address: location.address } : {}),
      },
      encKey: a.encKey,
    })
    if (ok) {
      if (saved === 0) firstName = location.title
      saved++
    } else skipped++
  }
  if (saved === 0 && skipped > 0) return { ok: false, error: "taken" }
  return { ok: true, username: firstName, count: saved, skipped }
}

/** Accounts shown in the panel: never selects the token columns. */
export async function listIntegrationAccounts(db: Db, userId: string, provider?: IntegrationProviderId): Promise<IntegrationAccountView[]> {
  const base = `select id, provider, external_id, username, profile_pic_url, status, token_expires_at, scopes, metadata, created_at
     from integration_accounts where user_id = $1 and status <> 'disconnected'`
  if (provider) {
    return db.query<IntegrationAccountView>(`${base} and provider = $2 order by created_at, id`, [userId, provider])
  }
  return db.query<IntegrationAccountView>(`${base} order by provider, created_at, id`, [userId])
}

/** Deletes the connection and its sealed tokens; scoped to the owner (and provider when given). */
export async function disconnectIntegrationAccount(db: Db, userId: string, accountId: string, provider?: IntegrationProviderId): Promise<boolean> {
  const id = String(accountId ?? "").slice(0, 40)
  if (!id) return false
  const rows = provider
    ? await db.query<{ id: string }>(`delete from integration_accounts where id::text = $1 and user_id = $2 and provider = $3 returning id`, [id, userId, provider])
    : await db.query<{ id: string }>(`delete from integration_accounts where id::text = $1 and user_id = $2 returning id`, [id, userId])
  return rows.length > 0
}

/** Renews tokens that expire within seven days. Rows without a refresh token are marked expired. */
export async function refreshIntegrationTokens(a: {
  db: Db
  encKey: string
  log?: (m: string, d?: unknown) => void
  fetchImpl?: typeof fetch
  providers?: IntegrationProviders
}): Promise<{ renewed: number; expired: number }> {
  const due = await a.db.query<IntegrationAccountRow>(
    `select id, user_id, provider, external_id, username, profile_pic_url, status, token_expires_at, scopes, metadata, created_at, updated_at, access_token_enc, refresh_token_enc
     from integration_accounts
     where status = 'ok' and token_expires_at < now() + make_interval(days => $1)
     order by token_expires_at`,
    [REFRESH_AHEAD_DAYS],
  )
  let renewed = 0
  let expired = 0
  for (const row of due) {
    if (row.provider !== "linkedin" && row.provider !== "gmb") continue
    if (!row.refresh_token_enc) {
      await a.db.query(`update integration_accounts set status = 'expired', updated_at = now() where id = $1`, [row.id])
      expired++
      a.log?.("[integrations] token expired without refresh token", { provider: row.provider, account: row.username })
      continue
    }
    const refreshSecret = decrypt(row.refresh_token_enc, a.encKey)
    try {
      const provider = integrationProviderFor(row.provider, a.providers, a.fetchImpl)
      const refreshed = await provider.refreshToken(refreshSecret)
      const refreshEnc = refreshed.refresh_token ? encrypt(refreshed.refresh_token, a.encKey) : row.refresh_token_enc
      const nextScopes = refreshed.scope?.split(/[\s,]+/).filter(Boolean)
      await a.db.query(
        `update integration_accounts
         set access_token_enc = $2, refresh_token_enc = $3, token_expires_at = now() + make_interval(secs => $4),
             scopes = $5, status = 'ok', updated_at = now()
         where id = $1`,
        [
          row.id,
          encrypt(refreshed.access_token, a.encKey),
          refreshEnc,
          refreshed.expires_in ?? defaultTokenSeconds(row.provider),
          nextScopes?.length ? [...new Set(nextScopes)] : row.scopes,
        ],
      )
      renewed++
      a.log?.("[integrations] token renewed", { provider: row.provider, account: row.username })
    } catch (e) {
      const fatal = e instanceof IntegrationError && (e.status === 400 || e.status === 401 || e.status === 403)
      if (fatal) {
        await a.db.query(`update integration_accounts set status = 'expired', updated_at = now() where id = $1`, [row.id])
        expired++
      }
      a.log?.("[integrations] could not renew token", {
        provider: row.provider,
        account: row.username,
        error: safeLogDetail(e, [refreshSecret, env.linkedinClientSecret() ?? "", env.gmbClientSecret() ?? ""]),
      })
    }
  }
  return { renewed, expired }
}

/** Returns a usable access token for a stored account, renewing it when it is about to expire. */
export async function accessTokenFor(a: {
  db: Db
  userId: string
  accountId: string
  encKey: string
  fetchImpl?: typeof fetch
  providers?: IntegrationProviders
}): Promise<{ token: string; account: IntegrationAccountView }> {
  const id = String(a.accountId ?? "").slice(0, 40)
  const [row] = await a.db.query<IntegrationAccountRow>(
    `select id, user_id, provider, external_id, username, profile_pic_url, status, token_expires_at, scopes, metadata, created_at, updated_at, access_token_enc, refresh_token_enc
     from integration_accounts where id::text = $1 and user_id = $2 and status <> 'disconnected'`,
    [id, a.userId],
  )
  if (!row) throw new IntegrationError("integration account not found", "integration")
  const account: IntegrationAccountView = {
    id: row.id,
    provider: row.provider,
    external_id: row.external_id,
    username: row.username,
    profile_pic_url: row.profile_pic_url,
    status: row.status,
    token_expires_at: row.token_expires_at,
    scopes: row.scopes,
    metadata: row.metadata,
    created_at: row.created_at,
  }
  if (row.status !== "ok") throw new IntegrationError("integration account expired: reconnect it", row.provider, 401)

  const expiresAt = new Date(row.token_expires_at).getTime()
  if (Number.isFinite(expiresAt) && expiresAt > Date.now() + ACCESS_SAFETY_MS) {
    return { token: decrypt(row.access_token_enc, a.encKey), account }
  }
  if (!row.refresh_token_enc) {
    await a.db.query(`update integration_accounts set status = 'expired', updated_at = now() where id = $1`, [row.id])
    throw new IntegrationError("integration account expired: reconnect it", row.provider, 401)
  }
  const refreshSecret = decrypt(row.refresh_token_enc, a.encKey)
  try {
    const provider = integrationProviderFor(row.provider, a.providers, a.fetchImpl)
    const refreshed = await provider.refreshToken(refreshSecret)
    const refreshEnc = refreshed.refresh_token ? encrypt(refreshed.refresh_token, a.encKey) : row.refresh_token_enc
    const nextScopes = refreshed.scope?.split(/[\s,]+/).filter(Boolean)
    const scopes = nextScopes?.length ? [...new Set(nextScopes)] : row.scopes
    await a.db.query(
      `update integration_accounts
       set access_token_enc = $2, refresh_token_enc = $3, token_expires_at = now() + make_interval(secs => $4),
           scopes = $5, status = 'ok', updated_at = now()
       where id = $1`,
      [row.id, encrypt(refreshed.access_token, a.encKey), refreshEnc, refreshed.expires_in ?? defaultTokenSeconds(row.provider), scopes],
    )
    return { token: refreshed.access_token, account: { ...account, scopes, status: "ok" } }
  } catch (e) {
    const fatal = e instanceof IntegrationError && (e.status === 400 || e.status === 401 || e.status === 403)
    if (fatal) await a.db.query(`update integration_accounts set status = 'expired', updated_at = now() where id = $1`, [row.id])
    throw e
  }
}
