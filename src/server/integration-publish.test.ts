import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { encrypt } from "./crypto"
import { openDb, type Db } from "./db"
import {
  listIntegrationAccountMetrics,
  listIntegrationPostsByProvider,
  publishIntegrationPost,
  refreshGmbAccountMetrics,
  refreshIntegrationMetrics,
  refreshLinkedInPostMetrics,
} from "./integration-publish"

const KEY = randomBytes(32).toString("base64")
const LI_TOKEN = "LI_ACCESS_TOKEN_ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const GMB_TOKEN = "GMB_ACCESS_TOKEN_ABCDEFGHIJKLMNOPQRSTUVWXYZ"

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
}

type Call = { method: string; path: string; body: unknown }

function parseBody(body: BodyInit | null | undefined): unknown {
  if (typeof body !== "string") return undefined
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

function linkedinFetch(opts: {
  postError?: { status: number; message: string }
  postId?: string
  likes?: number
  comments?: number
  metricsStatus?: number
  refreshedToken?: string
} = {}) {
  const calls: Call[] = []
  const impl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? "GET"
    const marker = `${method} ${url.host}${url.pathname}`
    calls.push({ method, path: marker, body: parseBody(init?.body) })
    if (url.host === "www.linkedin.com" && url.pathname === "/oauth/v2/accessToken") {
      return json({ access_token: opts.refreshedToken ?? "LI_RENEWED_TOKEN", expires_in: 5_184_000 })
    }
    if (url.host === "api.linkedin.com" && url.pathname === "/v2/ugcPosts" && method === "POST") {
      if (opts.postError) return json({ message: opts.postError.message }, opts.postError.status)
      return json({}, 201, { "x-restli-id": opts.postId ?? "urn:li:share:777" })
    }
    if (url.host === "api.linkedin.com" && url.pathname.startsWith("/v2/socialActions/")) {
      if (opts.metricsStatus) return json({ message: "no metrics" }, opts.metricsStatus)
      return json({
        likesSummary: { totalLikes: opts.likes ?? 12 },
        commentsSummary: { aggregatedTotalComments: opts.comments ?? 3 },
      })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
  return { impl, calls }
}

function gmbFetch(opts: {
  postError?: { status: number; message: string }
  postName?: string
  searchUrl?: string
} = {}) {
  const calls: Call[] = []
  const impl = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? "GET"
    const marker = `${method} ${url.host}${url.pathname}`
    calls.push({ method, path: marker, body: parseBody(init?.body) })
    if (url.host === "oauth2.googleapis.com" && url.pathname === "/token") {
      return json({ access_token: "GMB_RENEWED_TOKEN", expires_in: 3_599 })
    }
    if (url.host === "mybusiness.googleapis.com" && url.pathname.endsWith("/localPosts") && method === "POST") {
      if (opts.postError) return json({ error: { message: opts.postError.message } }, opts.postError.status)
      return json({
        name: opts.postName ?? "accounts/1101/locations/2201/localPosts/999",
        searchUrl: opts.searchUrl ?? "https://g.page/r/abc/review",
      })
    }
    if (url.host === "businessprofileperformance.googleapis.com" && url.pathname.includes(":fetchMultiDailyMetricsTimeSeries")) {
      const series = (dailyMetric: string, values: string[]) => ({
        dailyMetric,
        timeSeries: { datedValues: values.map((value) => ({ value })) },
      })
      return json({
        multiDailyMetricTimeSeries: [
          {
            dailyMetricTimeSeries: [
              series("BUSINESS_IMPRESSIONS_DESKTOP_MAPS", ["10", "5"]),
              series("BUSINESS_IMPRESSIONS_MOBILE_SEARCH", ["20"]),
              series("WEBSITE_CLICKS", ["4", "1"]),
              series("CALL_CLICKS", ["2"]),
              series("BUSINESS_DIRECTION_REQUESTS", ["7"]),
              series("BUSINESS_CONVERSATIONS", ["1", "1"]),
            ],
          },
        ],
      })
    }
    return json({}, 404)
  }) as unknown as typeof fetch
  return { impl, calls }
}

// One PGlite instance for the whole file: every WASM instance costs tens of MB.
let shared: Db
let userSeq = 0
let accountSeq = 0

beforeAll(async () => {
  shared = await openDb({ pgliteDir: "memory://", url: "" })
})

beforeEach(async () => {
  await shared.query(`delete from integration_posts`)
  await shared.query(`delete from integration_accounts`)
})

afterAll(async () => {
  await shared.query(`delete from integration_posts`)
  await shared.query(`delete from integration_accounts`)
})

async function newUser(): Promise<string> {
  const email = `pub${++userSeq}@example.com`
  const [user] = await shared.query<{ id: string }>(`insert into users (email, password_hash) values ($1, 'x') returning id`, [email])
  return user.id
}

async function seedAccount(
  userId: string,
  provider: "linkedin" | "gmb",
  opts: {
    accessToken?: string
    refreshToken?: string | null
    expiresInSeconds?: number
    status?: "ok" | "expired"
    metadata?: Record<string, unknown>
  } = {},
): Promise<string> {
  const n = ++accountSeq
  const externalId = provider === "linkedin" ? `li-${n}` : `accounts/1101/locations/${2200 + n}`
  const metadata =
    opts.metadata ??
    (provider === "linkedin"
      ? { memberId: `li-${n}`, authorUrn: `urn:li:person:li-${n}` }
      : { accountId: "1101", locationId: `${2200 + n}` })
  const accessToken = opts.accessToken ?? (provider === "linkedin" ? LI_TOKEN : GMB_TOKEN)
  const refreshToken = opts.refreshToken === undefined ? null : opts.refreshToken
  const [row] = await shared.query<{ id: string }>(
    `insert into integration_accounts
       (user_id, provider, external_id, username, access_token_enc, refresh_token_enc, token_expires_at, scopes, status, metadata)
     values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7), $8, $9, $10::jsonb)
     returning id`,
    [
      userId,
      provider,
      externalId,
      provider === "linkedin" ? `Member ${n}` : `Location ${n}`,
      encrypt(accessToken, KEY),
      refreshToken ? encrypt(refreshToken, KEY) : null,
      opts.expiresInSeconds ?? 3_600,
      provider === "linkedin" ? ["w_member_social"] : ["https://www.googleapis.com/auth/business.manage"],
      opts.status ?? "ok",
      JSON.stringify(metadata),
    ],
  )
  return row.id
}

describe("integration_posts migration", () => {
  it("creates the posts table and the account metrics columns", async () => {
    const cols = await shared.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'integration_posts' order by ordinal_position`,
    )
    expect(cols.map((c) => c.column_name)).toEqual(
      expect.arrayContaining(["integration_account_id", "provider", "body", "media_url", "external_id", "permalink", "status", "error", "metrics", "metrics_at"]),
    )
    const accountCols = await shared.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'integration_accounts'`,
    )
    expect(accountCols.map((c) => c.column_name)).toEqual(expect.arrayContaining(["metrics", "metrics_at"]))
  })
})

describe("publishIntegrationPost: LinkedIn", () => {
  it("posts to UGC Posts, stores the row and builds the permalink from the restli id", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin")
    const { impl, calls } = linkedinFetch()
    const r = await publishIntegrationPost({
      db: shared,
      userId,
      accountId,
      body: "  Novidade no ar  ",
      linkUrl: "https://example.com/post",
      encKey: KEY,
      fetchImpl: impl,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.post.status).toBe("published")
    expect(r.post.body).toBe("Novidade no ar")
    expect(r.post.external_id).toBe("urn:li:share:777")
    expect(r.post.permalink).toBe("https://www.linkedin.com/feed/update/urn:li:share:777")
    expect(r.post.metrics.likes).toBeNull()

    const post = calls.find((c) => c.path === "POST api.linkedin.com/v2/ugcPosts")
    expect(post).toBeTruthy()
    expect(post!.body).toMatchObject({
      author: expect.stringMatching(/^urn:li:person:li-/),
      lifecycleState: "PUBLISHED",
      visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text: "Novidade no ar" },
          shareMediaCategory: "ARTICLE",
          media: [{ status: "READY", originalUrl: "https://example.com/post" }],
        },
      },
    })
  })

  it("rejects empty text, oversize text and images before calling the provider", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin")
    const { impl, calls } = linkedinFetch()
    const base = { db: shared, userId, accountId, encKey: KEY, fetchImpl: impl }

    expect(await publishIntegrationPost({ ...base, body: "   " })).toEqual({ ok: false, error: "empty" })
    const long = await publishIntegrationPost({ ...base, body: "x".repeat(3_001) })
    expect(long).toEqual({ ok: false, error: "tooLong", detail: "3000" })
    const image = await publishIntegrationPost({ ...base, body: "Oi", mediaUrl: "https://example.com/a.jpg" })
    expect(image).toEqual({ ok: false, error: "image" })
    expect(calls).toHaveLength(0)

    const rows = await shared.query(`select id from integration_posts where user_id = $1`, [userId])
    expect(rows).toHaveLength(0)
  })

  it("stores a failed row with the sanitized reason when LinkedIn refuses the post", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin", { accessToken: LI_TOKEN })
    const logs: unknown[] = []
    const { impl } = linkedinFetch({ postError: { status: 422, message: `rejected token ${LI_TOKEN}` } })
    const r = await publishIntegrationPost({
      db: shared,
      userId,
      accountId,
      body: "Texto recusado",
      encKey: KEY,
      fetchImpl: impl,
      log: (m, d) => logs.push([m, d]),
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error).toBe("provider")
    expect(r.detail).not.toContain(LI_TOKEN)
    expect(r.detail).toContain("***")

    const rows = await shared.query<{ status: string; error: string; external_id: string | null }>(
      `select status, error, external_id from integration_posts where user_id = $1`,
      [userId],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe("failed")
    expect(rows[0].external_id).toBeNull()
    expect(rows[0].error).not.toContain(LI_TOKEN)
    expect(logs).toHaveLength(1)
  })

  it("renews an almost expired token before publishing", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin", { expiresInSeconds: 30, refreshToken: "LI_REFRESH" })
    const { impl, calls } = linkedinFetch({ refreshedToken: "LI_FRESH_TOKEN" })
    const { LinkedInProvider } = await import("./linkedin")
    const providers = {
      linkedin: new LinkedInProvider({ clientId: "cid", clientSecret: "csec", redirectUri: "https://app.example/cb", fetchImpl: impl }),
    }
    const r = await publishIntegrationPost({
      db: shared,
      userId,
      accountId,
      body: "Renovado",
      encKey: KEY,
      fetchImpl: impl,
      providers,
    })
    expect(r.ok).toBe(true)
    expect(calls[0].path).toBe("POST www.linkedin.com/oauth/v2/accessToken")
    const auth = calls.find((c) => c.path === "POST api.linkedin.com/v2/ugcPosts")
    expect(auth).toBeTruthy()
    expect((auth!.body as { author: string }).author).toBe(`urn:li:person:${(await shared.query<{ external_id: string }>(`select external_id from integration_accounts where id = $1`, [accountId]))[0].external_id}`)
  })

  it("returns expired without a row when the connection is already expired", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin", { status: "expired" })
    const { impl, calls } = linkedinFetch()
    const r = await publishIntegrationPost({ db: shared, userId, accountId, body: "Oi", encKey: KEY, fetchImpl: impl })
    expect(r).toEqual({ ok: false, error: "expired" })
    expect(calls).toHaveLength(0)
    const rows = await shared.query(`select id from integration_posts where user_id = $1`, [userId])
    expect(rows).toHaveLength(0)
  })

  it("does not let one owner publish through another owner's account", async () => {
    const owner = await newUser()
    const intruder = await newUser()
    const accountId = await seedAccount(owner, "linkedin")
    const { impl, calls } = linkedinFetch()
    const r = await publishIntegrationPost({ db: shared, userId: intruder, accountId, body: "Oi", encKey: KEY, fetchImpl: impl })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error).toBe("provider")
    expect(calls).toHaveLength(0)
  })
})

describe("publishIntegrationPost: Google Business Profile", () => {
  it("posts a local post with photo and CTA and keeps the search URL as permalink", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "gmb", { metadata: { accountId: "1101", locationId: "2201" } })
    const { impl, calls } = gmbFetch()
    const r = await publishIntegrationPost({
      db: shared,
      userId,
      accountId,
      body: "Promoção de inverno",
      mediaUrl: "https://example.com/foto.jpg",
      linkUrl: "https://example.com/promo",
      language: "pt-BR",
      encKey: KEY,
      fetchImpl: impl,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.post.provider).toBe("gmb")
    expect(r.post.external_id).toBe("accounts/1101/locations/2201/localPosts/999")
    expect(r.post.permalink).toBe("https://g.page/r/abc/review")
    expect(r.post.media_url).toBe("https://example.com/foto.jpg")

    const post = calls.find((c) => c.method === "POST" && c.path.endsWith("/localPosts"))
    expect(post?.path).toBe("POST mybusiness.googleapis.com/v4/accounts/1101/locations/2201/localPosts")
    expect(post?.body).toMatchObject({
      languageCode: "pt-BR",
      topicType: "STANDARD",
      summary: "Promoção de inverno",
      media: [{ mediaFormat: "PHOTO", sourceUrl: "https://example.com/foto.jpg" }],
      callToAction: { actionType: "LEARN_MORE", url: "https://example.com/promo" },
    })
  })

  it("enforces the GMB summary limit and records provider failures", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "gmb", { metadata: { accountId: "1101", locationId: "2201" } })
    const { impl } = gmbFetch({ postError: { status: 403, message: "The caller does not have permission" } })
    const base = { db: shared, userId, accountId, encKey: KEY, fetchImpl: impl }

    expect(await publishIntegrationPost({ ...base, body: "y".repeat(1_501) })).toEqual({
      ok: false,
      error: "tooLong",
      detail: "1500",
    })
    const r = await publishIntegrationPost({ ...base, body: "Oi" })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error).toBe("provider")
    expect(r.detail).toContain("permission")
    const rows = await shared.query<{ status: string }>(`select status from integration_posts where user_id = $1`, [userId])
    expect(rows.map((x) => x.status)).toEqual(["failed"])
  })

  it("refuses to publish when the stored location metadata is missing", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "gmb", { metadata: { address: "Rua A" } })
    const { impl, calls } = gmbFetch()
    const r = await publishIntegrationPost({ db: shared, userId, accountId, body: "Oi", encKey: KEY, fetchImpl: impl })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error).toBe("provider")
    expect(r.detail).toContain("metadata")
    expect(calls).toHaveLength(0)
  })
})

describe("listIntegrationPostsByProvider", () => {
  it("groups by account, keeps the newest ones per account and hides other owners", async () => {
    const userId = await newUser()
    const other = await newUser()
    const a1 = await seedAccount(userId, "linkedin")
    const a2 = await seedAccount(userId, "linkedin")
    const foreign = await seedAccount(other, "linkedin")
    for (let i = 1; i <= 4; i++) {
      await publishIntegrationPost({ db: shared, userId, accountId: a1, body: `a1-${i}`, encKey: KEY, fetchImpl: linkedinFetch().impl })
    }
    await publishIntegrationPost({ db: shared, userId, accountId: a2, body: "a2-1", encKey: KEY, fetchImpl: linkedinFetch().impl })
    await publishIntegrationPost({ db: shared, userId: other, accountId: foreign, body: "foreign", encKey: KEY, fetchImpl: linkedinFetch().impl })

    const grouped = await listIntegrationPostsByProvider(shared, userId, "linkedin", 3)
    expect(grouped.get(a1)?.map((p) => p.body)).toHaveLength(3)
    expect(grouped.get(a2)?.map((p) => p.body)).toEqual(["a2-1"])
    expect(grouped.has(foreign)).toBe(false)
    expect(await listIntegrationPostsByProvider(shared, userId, "gmb")).toEqual(new Map())
  })
})

describe("refreshLinkedInPostMetrics", () => {
  it("stores likes and comments, and a second pass inside the window skips the same posts", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin")
    const first = await publishIntegrationPost({ db: shared, userId, accountId, body: "Um", encKey: KEY, fetchImpl: linkedinFetch().impl })
    expect(first.ok).toBe(true)
    const { impl, calls } = linkedinFetch({ likes: 41, comments: 7 })
    const pass = await refreshLinkedInPostMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(pass).toEqual({ updated: 1, failed: 0 })
    expect(calls.some((c) => c.method === "GET" && c.path.startsWith("GET api.linkedin.com/v2/socialActions/"))).toBe(true)

    const [row] = await shared.query<{ metrics: { likes: number; comments: number }; metrics_at: Date | null }>(
      `select metrics, metrics_at from integration_posts where user_id = $1`,
      [userId],
    )
    expect(row.metrics.likes).toBe(41)
    expect(row.metrics.comments).toBe(7)
    expect(row.metrics_at).not.toBeNull()

    const again = await refreshLinkedInPostMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(again).toEqual({ updated: 0, failed: 0 })
  })

  it("skips failed posts and posts older than the recency window", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "linkedin")
    await shared.query(
      `insert into integration_posts (user_id, integration_account_id, provider, body, status, error)
       values ($1, $2, 'linkedin', 'falhou', 'failed', 'recusado')`,
      [userId, accountId],
    )
    await shared.query(
      `insert into integration_posts (user_id, integration_account_id, provider, body, external_id, status, created_at, published_at)
       values ($1, $2, 'linkedin', 'antigo', 'urn:li:share:1', 'published', now() - interval '45 days', now() - interval '45 days')`,
      [userId, accountId],
    )
    const { impl, calls } = linkedinFetch()
    const pass = await refreshLinkedInPostMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(pass).toEqual({ updated: 0, failed: 0 })
    expect(calls).toHaveLength(0)
  })

  it("counts failures without throwing when a token or the metrics call fails", async () => {
    const userId = await newUser()
    const okAccount = await seedAccount(userId, "linkedin")
    const expiredAccount = await seedAccount(userId, "linkedin")
    await publishIntegrationPost({ db: shared, userId, accountId: okAccount, body: "Um", encKey: KEY, fetchImpl: linkedinFetch().impl })
    await publishIntegrationPost({ db: shared, userId, accountId: okAccount, body: "Dois", encKey: KEY, fetchImpl: linkedinFetch().impl })
    await shared.query(`update integration_accounts set status = 'expired' where id = $1`, [expiredAccount])
    await shared.query(
      `insert into integration_posts (user_id, integration_account_id, provider, body, external_id, status)
       values ($1, $2, 'linkedin', 'expirado', 'urn:li:share:9', 'published')`,
      [userId, expiredAccount],
    )
    const logs: unknown[] = []
    const { impl } = linkedinFetch({ metricsStatus: 500 })
    const pass = await refreshLinkedInPostMetrics({ db: shared, encKey: KEY, fetchImpl: impl, log: (m, d) => logs.push([m, d]) })
    expect(pass).toEqual({ updated: 0, failed: 2 })
    expect(logs).toHaveLength(2)
  })
})

describe("refreshGmbAccountMetrics", () => {
  it("stores 30-day location numbers and exposes them to the panel without tokens", async () => {
    const userId = await newUser()
    const accountId = await seedAccount(userId, "gmb", { metadata: { accountId: "1101", locationId: "2201" } })
    const { impl, calls } = gmbFetch()
    const pass = await refreshGmbAccountMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(pass).toEqual({ updated: 1, failed: 0 })
    expect(calls[0].path).toContain("businessprofileperformance.googleapis.com/v1/locations/2201:fetchMultiDailyMetricsTimeSeries")

    const metrics = await listIntegrationAccountMetrics(shared, userId, "gmb")
    const stored = metrics.get(accountId)
    expect(stored?.metrics_at).not.toBeNull()
    expect(stored?.metrics.impressions).toBe(35)
    expect(stored?.metrics.clicks).toBe(5)
    expect(stored?.metrics.calls).toBe(2)
    expect(stored?.metrics.directionRequests).toBe(7)
    expect(stored?.metrics.messages).toBe(2)
    expect(stored?.metrics.likes).toBeNull()

    const again = await refreshGmbAccountMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(again).toEqual({ updated: 0, failed: 0 })
  })

  it("skips locations without metadata and counts them as failed", async () => {
    const userId = await newUser()
    await seedAccount(userId, "gmb", { metadata: { accountId: "1101" } })
    const { impl, calls } = gmbFetch()
    const pass = await refreshGmbAccountMetrics({ db: shared, encKey: KEY, fetchImpl: impl })
    expect(pass).toEqual({ updated: 0, failed: 1 })
    expect(calls).toHaveLength(0)
  })
})

describe("refreshIntegrationMetrics", () => {
  it("runs both providers in one pass", async () => {
    const userId = await newUser()
    const li = await seedAccount(userId, "linkedin")
    await seedAccount(userId, "gmb", { metadata: { accountId: "1101", locationId: "2201" } })
    await publishIntegrationPost({ db: shared, userId, accountId: li, body: "Um", encKey: KEY, fetchImpl: linkedinFetch().impl })
    const liFetch = linkedinFetch({ likes: 5, comments: 1 })
    const gmb = gmbFetch()
    const providers = {
      linkedin: new (await import("./linkedin")).LinkedInProvider({ clientId: "c", clientSecret: "s", redirectUri: "https://app.example/cb", fetchImpl: liFetch.impl }),
      gmb: new (await import("./google-my-business")).GoogleMyBusinessProvider({ clientId: "c", clientSecret: "s", redirectUri: "https://app.example/cb", fetchImpl: gmb.impl }),
    }
    const result = await refreshIntegrationMetrics({ db: shared, encKey: KEY, limit: 10, providers })
    expect(result).toEqual({ linkedin: { updated: 1, failed: 0 }, gmb: { updated: 1, failed: 0 } })
  })
})
