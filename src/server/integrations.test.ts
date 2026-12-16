import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { decrypt } from "./crypto"
import { openDb, type Db } from "./db"
import { GoogleMyBusinessProvider } from "./google-my-business"
import {
  accessTokenFor,
  connectGmb,
  connectLinkedIn,
  disconnectIntegrationAccount,
  listIntegrationAccounts,
  refreshIntegrationTokens,
} from "./integrations"
import { LinkedInProvider } from "./linkedin"

const KEY = randomBytes(32).toString("base64")
const REDIRECT = "https://app.example/api/callback"

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

function linkedinFetch(opts: {
  exchangeOk?: boolean
  meOk?: boolean
  refreshedToken?: string
  refreshFails?: boolean
} = {}) {
  const calls: string[] = []
  const impl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`)
    if (url.host === "www.linkedin.com" && url.pathname === "/oauth/v2/accessToken") {
      const body = String(init?.body ?? "")
      if (body.includes("grant_type=refresh_token")) {
        if (opts.refreshFails) return json({ error: "invalid_grant", error_description: "Token expired" }, 400)
        return json({ access_token: opts.refreshedToken ?? "LI_ACCESS_2", expires_in: 5_184_000 })
      }
      if (opts.exchangeOk === false) return json({ error: "invalid_request", error_description: "bad code" }, 400)
      return json({ access_token: "LI_ACCESS_1", refresh_token: "LI_REFRESH_1", expires_in: 5_184_000, scope: "r_liteprofile w_member_social" })
    }
    if (url.host === "api.linkedin.com" && url.pathname === "/v2/me") {
      if (opts.meOk === false) return json({ message: "r_liteprofile missing" }, 403)
      return json({
        id: "abc123",
        localizedFirstName: "Ana",
        localizedLastName: "Souza",
        profilePicture: { "displayImage~": { elements: [{ identifiers: [{ identifier: "https://media.example/ana.jpg" }] }] } },
      })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
  return { impl, calls }
}

function gmbFetch(opts: { refreshFails?: boolean; noLocations?: boolean } = {}) {
  const calls: string[] = []
  const impl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    calls.push(`${init?.method ?? "GET"} ${url.host}${url.pathname}`)
    if (url.host === "oauth2.googleapis.com" && url.pathname === "/token") {
      const body = String(init?.body ?? "")
      if (body.includes("grant_type=refresh_token")) {
        if (opts.refreshFails) return json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400)
        return json({ access_token: "GMB_ACCESS_2", expires_in: 3_599 })
      }
      return json({ access_token: "GMB_ACCESS_1", refresh_token: "GMB_REFRESH_1", expires_in: 3_599, scope: "https://www.googleapis.com/auth/business.manage" })
    }
    if (url.host === "mybusinessaccountmanagement.googleapis.com" && url.pathname === "/v1/accounts") {
      return json({ accounts: [{ name: "accounts/1101", accountName: "Padaria Central" }] })
    }
    if (url.host === "mybusinessbusinessinformation.googleapis.com" && url.pathname === "/v1/accounts/1101/locations") {
      if (opts.noLocations) return json({ locations: [] })
      return json({
        locations: [
          {
            name: "locations/2201",
            title: "Padaria Centro",
            storefrontAddress: { addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP" },
          },
          { name: "locations/2202", title: "Padaria Sul" },
        ],
      })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
  return { impl, calls }
}

function linkedinProvider(impl: typeof fetch) {
  return new LinkedInProvider({ clientId: "cid", clientSecret: "secret", redirectUri: REDIRECT, fetchImpl: impl })
}

function gmbProvider(impl: typeof fetch) {
  return new GoogleMyBusinessProvider({ clientId: "cid", clientSecret: "secret", redirectUri: REDIRECT, fetchImpl: impl })
}

// One PGlite instance for the whole file: every WASM instance costs tens of MB and
// the test runner is not guaranteed much headroom.
let shared: Db
let userSeq = 0

beforeAll(async () => {
  shared = await openDb({ pgliteDir: "memory://", url: "" })
})

beforeEach(async () => {
  await shared.query(`delete from integration_accounts`)
})

afterAll(async () => {
  await shared.query(`delete from integration_accounts`)
})

async function newUser(): Promise<string> {
  const email = `user${++userSeq}@example.com`
  const [user] = await shared.query<{ id: string }>(`insert into users (email, password_hash) values ($1, 'x') returning id`, [email])
  return user.id
}

async function setup() {
  return { db: shared, userId: await newUser() }
}

describe("integration accounts migration", () => {
  it("creates the table with the provider and status constraints", async () => {
    const { db } = await setup()
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'integration_accounts' order by ordinal_position`,
    )
    expect(cols.map((c) => c.column_name)).toEqual(
      expect.arrayContaining([
        "user_id",
        "provider",
        "external_id",
        "access_token_enc",
        "refresh_token_enc",
        "token_expires_at",
        "scopes",
        "status",
        "metadata",
      ]),
    )
  })
})

describe("connect LinkedIn", () => {
  it("stores the profile and both tokens encrypted, with the /me metadata", async () => {
    const { db, userId } = await setup()
    const { impl } = linkedinFetch()
    const r = await connectLinkedIn({ db, userId, provider: linkedinProvider(impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    expect(r).toEqual({ ok: true, username: "Ana Souza", count: 1, skipped: 0 })

    const [row] = await db.query<{
      provider: string
      external_id: string
      username: string
      profile_pic_url: string
      access_token_enc: Uint8Array
      refresh_token_enc: Uint8Array
      scopes: string[]
      metadata: Record<string, unknown>
    }>(`select provider, external_id, username, profile_pic_url, access_token_enc, refresh_token_enc, scopes, metadata from integration_accounts where provider = 'linkedin'`)
    expect(row).toMatchObject({
      provider: "linkedin",
      external_id: "abc123",
      username: "Ana Souza",
      profile_pic_url: "https://media.example/ana.jpg",
      scopes: ["r_liteprofile", "w_member_social"],
      metadata: { memberId: "abc123", authorUrn: "urn:li:person:abc123" },
    })
    expect(decrypt(row.access_token_enc, KEY)).toBe("LI_ACCESS_1")
    expect(decrypt(row.refresh_token_enc, KEY)).toBe("LI_REFRESH_1")

    const listed = await listIntegrationAccounts(db, userId, "linkedin")
    expect(listed).toHaveLength(1)
    expect(listed[0]).not.toHaveProperty("access_token_enc")
    expect(listed[0]).not.toHaveProperty("refresh_token_enc")
    expect(listed[0]).not.toHaveProperty("user_id")
  })

  it("reconnecting the same member updates the row instead of duplicating", async () => {
    const { db, userId } = await setup()
    const first = linkedinProvider(linkedinFetch({ refreshedToken: "unused" }).impl)
    await connectLinkedIn({ db, userId, provider: first, code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    const second = linkedinProvider(linkedinFetch().impl)
    const r = await connectLinkedIn({ db, userId, provider: second, code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    expect(r.ok).toBe(true)
    expect(await db.query(`select 1 from integration_accounts where provider = 'linkedin'`)).toHaveLength(1)
  })

  it("a member already held by another user is reported as taken", async () => {
    const { db, userId } = await setup()
    await connectLinkedIn({ db, userId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    const otherId = await newUser()
    const r = await connectLinkedIn({ db, userId: otherId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    expect(r).toEqual({ ok: false, error: "taken" })
    expect(await listIntegrationAccounts(db, otherId)).toHaveLength(0)
  })

  it("failure steps are reported and nothing is written", async () => {
    const { db, userId } = await setup()
    const badCode = await connectLinkedIn({
      db,
      userId,
      provider: linkedinProvider(linkedinFetch({ exchangeOk: false }).impl),
      code: "CODE",
      redirectUri: REDIRECT,
      encKey: KEY,
    })
    expect(badCode).toMatchObject({ ok: false, error: "exchange", step: "code", detail: "bad code" })
    const badProfile = await connectLinkedIn({
      db,
      userId,
      provider: linkedinProvider(linkedinFetch({ meOk: false }).impl),
      code: "CODE",
      redirectUri: REDIRECT,
      encKey: KEY,
    })
    expect(badProfile).toMatchObject({ ok: false, error: "profile", step: "profile", detail: "r_liteprofile missing" })
    expect(await db.query(`select 1 from integration_accounts`)).toHaveLength(0)
  })
})

describe("connect Google Business Profile", () => {
  it("stores one account per location with accountId, locationId and address", async () => {
    const { db, userId } = await setup()
    const { impl, calls } = gmbFetch()
    const r = await connectGmb({ db, userId, provider: gmbProvider(impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    expect(r).toEqual({ ok: true, username: "Padaria Centro", count: 2, skipped: 0 })
    expect(calls).toContain("GET mybusinessbusinessinformation.googleapis.com/v1/accounts/1101/locations")

    const rows = await db.query<{
      external_id: string
      username: string
      access_token_enc: Uint8Array
      refresh_token_enc: Uint8Array
      metadata: Record<string, unknown>
    }>(`select external_id, username, access_token_enc, refresh_token_enc, metadata from integration_accounts where provider = 'gmb' order by external_id`)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      external_id: "accounts/1101/locations/2201",
      username: "Padaria Centro",
      metadata: {
        accountId: "1101",
        locationId: "2201",
        address: "Rua A, 10 - São Paulo, SP",
      },
    })
    expect(rows[1]).toMatchObject({
      external_id: "accounts/1101/locations/2202",
      username: "Padaria Sul",
      metadata: { accountId: "1101", locationId: "2202" },
    })
    expect(decrypt(rows[0].access_token_enc, KEY)).toBe("GMB_ACCESS_1")
    expect(decrypt(rows[0].refresh_token_enc, KEY)).toBe("GMB_REFRESH_1")
  })

  it("reports an account without locations", async () => {
    const { db, userId } = await setup()
    const { impl } = gmbFetch({ noLocations: true })
    const r = await connectGmb({ db, userId, provider: gmbProvider(impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    expect(r).toEqual({ ok: false, error: "nolocations", step: "locations" })
    expect(await db.query(`select 1 from integration_accounts`)).toHaveLength(0)
  })
})

describe("disconnect and renewal", () => {
  it("disconnect deletes the row and never another user's", async () => {
    const { db, userId } = await setup()
    await connectLinkedIn({ db, userId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    const [account] = await listIntegrationAccounts(db, userId)
    expect(await disconnectIntegrationAccount(db, "00000000-0000-0000-0000-000000000000", account.id)).toBe(false)
    expect(await disconnectIntegrationAccount(db, userId, account.id, "gmb")).toBe(false)
    expect(await disconnectIntegrationAccount(db, userId, account.id)).toBe(true)
    expect(await db.query(`select 1 from integration_accounts`)).toHaveLength(0)
  })

  it("renews tokens that expire within seven days and keeps the old refresh token when none is returned", async () => {
    const { db, userId } = await setup()
    await connectLinkedIn({ db, userId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    await db.query(`update integration_accounts set token_expires_at = now() + interval '2 days' where provider = 'linkedin'`)
    const refresh = linkedinFetch({ refreshedToken: "LI_ACCESS_2" })
    const result = await refreshIntegrationTokens({ db, encKey: KEY, providers: { linkedin: linkedinProvider(refresh.impl) } })
    expect(result).toEqual({ renewed: 1, expired: 0 })

    const [row] = await db.query<{ access_token_enc: Uint8Array; refresh_token_enc: Uint8Array; status: string; token_expires_at: Date }>(
      `select access_token_enc, refresh_token_enc, status, token_expires_at from integration_accounts where provider = 'linkedin'`,
    )
    expect(row.status).toBe("ok")
    expect(decrypt(row.access_token_enc, KEY)).toBe("LI_ACCESS_2")
    expect(decrypt(row.refresh_token_enc, KEY)).toBe("LI_REFRESH_1")
    expect(new Date(row.token_expires_at).getTime()).toBeGreaterThan(Date.now() + 30 * 86_400_000)
  })

  it("marks expired when there is no refresh token or the provider rejects it", async () => {
    const { db, userId } = await setup()
    await connectGmb({ db, userId, provider: gmbProvider(gmbFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    // Two location rows share the same access token expiration.
    await db.query(`update integration_accounts set token_expires_at = now() + interval '1 hour', refresh_token_enc = null where provider = 'gmb'`)
    const none = await refreshIntegrationTokens({ db, encKey: KEY, providers: { gmb: gmbProvider(gmbFetch().impl) } })
    expect(none).toEqual({ renewed: 0, expired: 2 })
    expect((await db.query<{ status: string }>(`select status from integration_accounts`)).every((r) => r.status === "expired")).toBe(true)

    await connectGmb({ db, userId, provider: gmbProvider(gmbFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    await db.query(`update integration_accounts set token_expires_at = now() + interval '1 hour' where provider = 'gmb'`)
    const rejected = gmbFetch({ refreshFails: true })
    const failed = await refreshIntegrationTokens({ db, encKey: KEY, providers: { gmb: gmbProvider(rejected.impl) } })
    // Already-renewed rows from the second connect are far from expiring; only the two due rows are attempted.
    expect(failed.expired).toBe(2)
  })

  it("accessTokenFor returns the stored token when valid and renews it when about to expire", async () => {
    const { db, userId } = await setup()
    await connectLinkedIn({ db, userId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    const [account] = await listIntegrationAccounts(db, userId)
    const fresh = await accessTokenFor({ db, userId, accountId: account.id, encKey: KEY, providers: { linkedin: linkedinProvider(linkedinFetch({ refreshedToken: "SHOULD_NOT_USE" }).impl) } })
    expect(fresh.token).toBe("LI_ACCESS_1")

    await db.query(`update integration_accounts set token_expires_at = now() + interval '30 seconds' where id = $1`, [account.id])
    const renewed = await accessTokenFor({
      db,
      userId,
      accountId: account.id,
      encKey: KEY,
      providers: { linkedin: linkedinProvider(linkedinFetch({ refreshedToken: "LI_ACCESS_3" }).impl) },
    })
    expect(renewed.token).toBe("LI_ACCESS_3")
    const [row] = await db.query<{ access_token_enc: Uint8Array }>(`select access_token_enc from integration_accounts where id = $1`, [account.id])
    expect(decrypt(row.access_token_enc, KEY)).toBe("LI_ACCESS_3")
  })

  it("accessTokenFor refuses another user's or an expired account", async () => {
    const { db, userId } = await setup()
    await connectLinkedIn({ db, userId, provider: linkedinProvider(linkedinFetch().impl), code: "CODE", redirectUri: REDIRECT, encKey: KEY })
    const [account] = await listIntegrationAccounts(db, userId)
    const otherId = await newUser()
    await expect(accessTokenFor({ db, userId: otherId, accountId: account.id, encKey: KEY })).rejects.toThrow("not found")

    await db.query(`update integration_accounts set status = 'expired' where id = $1`, [account.id])
    await expect(accessTokenFor({ db, userId, accountId: account.id, encKey: KEY })).rejects.toThrow("expired")
  })
})
