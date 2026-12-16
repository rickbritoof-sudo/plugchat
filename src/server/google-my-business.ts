// Google Business Profile (Google Meu Negócio / GMB) provider: OAuth 2.0,
// Local Posts publishing and the Business Profile Performance metrics endpoint.

import { env } from "./env"
import {
  IntegrationError,
  apiErrorCode,
  apiErrorText,
  emptyMetrics,
  numberOrNull,
  readJsonObject,
  requireConfig,
  tokenSetFromJson,
  type IntegrationMetrics,
  type IntegrationPostResult,
  type IntegrationProvider,
  type OAuthTokenSet,
} from "./integration-types"

export const GMB_SCOPES = ["https://www.googleapis.com/auth/business.manage"] as const
export const GMB_MAX_SUMMARY_CHARS = 1_500
export const GMB_IMPRESSION_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
] as const
export const GMB_DEFAULT_METRICS = [
  ...GMB_IMPRESSION_METRICS,
  "WEBSITE_CLICKS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "BUSINESS_CONVERSATIONS",
] as const

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const TOKEN_URL = "https://oauth2.googleapis.com/token"
const API_BASE = "https://mybusiness.googleapis.com/v4"
const ACCOUNTS_BASE = "https://mybusinessaccountmanagement.googleapis.com/v1"
const INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1"
const PERFORMANCE_BASE = "https://businessprofileperformance.googleapis.com/v1"
const REQUEST_TIMEOUT_MS = 20_000
const MAX_PAGES = 10

export type GmbLocation = {
  accountId: string
  locationId: string
  title: string
  address?: string
}

type GmbAccountsResponse = {
  accounts?: { name?: unknown; accountName?: unknown }[]
  nextPageToken?: unknown
}

type GmbStorefrontAddress = { addressLines?: unknown; locality?: unknown; administrativeArea?: unknown }

type GmbLocationsResponse = {
  locations?: {
    name?: unknown
    title?: unknown
    storefrontAddress?: GmbStorefrontAddress
  }[]
  nextPageToken?: unknown
}

function addressText(value: GmbStorefrontAddress | undefined): string | undefined {
  if (!value) return undefined
  const lines = Array.isArray(value.addressLines) ? value.addressLines.filter((line): line is string => typeof line === "string" && line.trim() !== "").map((line) => line.trim()) : []
  const locality = typeof value.locality === "string" ? value.locality.trim() : ""
  const area = typeof value.administrativeArea === "string" ? value.administrativeArea.trim() : ""
  const tail = [locality, area].filter(Boolean).join(", ")
  const parts = [...lines, tail].filter(Boolean)
  return parts.length ? parts.join(" - ") : undefined
}

export type GMBDate = { year: number; month: number; day: number }
export type GMBTime = { hours?: number; minutes?: number; seconds?: number; nanos?: number }

export type GoogleMyBusinessPostInput = {
  accountId: string
  locationId: string
  summary: string
  languageCode?: string
  topicType?: "STANDARD" | "EVENT" | "OFFER" | "ALERT" | string
  callToAction?: { actionType: string; url?: string }
  media?: { mediaFormat?: "PHOTO" | "VIDEO"; sourceUrl: string }[]
  event?: { title: string; startDate: GMBDate; endDate?: GMBDate; startTime?: GMBTime; endTime?: GMBTime }
  offer?: { couponCode?: string; redeemOnlineUrl?: string; termsConditions?: string }
  alertType?: string
  labels?: string[]
}

export type GoogleMyBusinessMetricsInput = {
  locationId: string
  /** Inclusive range; defaults to the last 30 days (UTC). Strings use YYYY-MM-DD. */
  startDate?: GMBDate | string
  endDate?: GMBDate | string
  metrics?: readonly string[]
}

export type GoogleMyBusinessProviderOptions = {
  clientId?: string
  clientSecret?: string
  redirectUri?: string
  scopes?: readonly string[]
  fetchImpl?: typeof fetch
}

type DailyMetricSeries = {
  dailyMetric?: unknown
  timeSeries?: { datedValues?: { value?: unknown }[] }
}

type MetricsResponse = {
  multiDailyMetricTimeSeries?: {
    dailyMetricTimeSeries?: DailyMetricSeries[]
    dailyMetric?: unknown
    timeSeries?: { datedValues?: { value?: unknown }[] }
  }[]
}

function parseDate(value: GMBDate | string | undefined, fallback: Date, provider: string): GMBDate {
  if (value === undefined) {
    return { year: fallback.getUTCFullYear(), month: fallback.getUTCMonth() + 1, day: fallback.getUTCDate() }
  }
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
    if (!match) throw new IntegrationError(`Invalid GMB date: ${value}`, provider)
    const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
    if (date.month < 1 || date.month > 12 || date.day < 1 || date.day > 31) {
      throw new IntegrationError(`Invalid GMB date: ${value}`, provider)
    }
    return date
  }
  return value
}

function idFromPath(value: string, prefix: "accounts/" | "locations/"): string {
  const trimmed = value.trim()
  return trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed
}

export class GoogleMyBusinessProvider implements IntegrationProvider<GoogleMyBusinessPostInput, GoogleMyBusinessMetricsInput> {
  readonly id = "gmb"
  readonly name = "Google Meu Negócio"
  readonly aliases = ["google-my-business", "google_my_business", "google-business-profile"] as const
  readonly scopes: readonly string[]
  private readonly options: GoogleMyBusinessProviderOptions
  private readonly fetchImpl: typeof fetch

  constructor(options: GoogleMyBusinessProviderOptions = {}) {
    this.options = options
    this.scopes = options.scopes ?? GMB_SCOPES
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private clientId(): string {
    return requireConfig(this.options.clientId ?? env.gmbClientId(), "GMB_CLIENT_ID", this.id)
  }

  private clientSecret(): string {
    return requireConfig(this.options.clientSecret ?? env.gmbClientSecret(), "GMB_CLIENT_SECRET", this.id)
  }

  private redirectUri(override?: string): string {
    return requireConfig(
      override ?? this.options.redirectUri ?? env.gmbRedirectUri() ?? `${env.publicUrl()}/api/gmb/callback`,
      "GMB_REDIRECT_URI",
      this.id,
    )
  }

  authUrl(state: string, redirectUri?: string): string {
    const clientId = this.clientId()
    const redirect = this.redirectUri(redirectUri)
    if (!state.trim()) throw new IntegrationError("OAuth state is required", this.id)
    const url = new URL(AUTH_URL)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("client_id", clientId)
    url.searchParams.set("redirect_uri", redirect)
    url.searchParams.set("scope", this.scopes.join(" "))
    url.searchParams.set("state", state)
    url.searchParams.set("access_type", "offline")
    url.searchParams.set("prompt", "consent")
    url.searchParams.set("include_granted_scopes", "true")
    return url.toString()
  }

  private async tokenRequest(params: Record<string, string>, fallbackRefreshToken?: string): Promise<OAuthTokenSet> {
    const res = await this.fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const json = await readJsonObject(res)
    const accessToken = typeof json.access_token === "string" ? json.access_token.trim() : ""
    if (!res.ok || !accessToken || typeof json.error === "string") {
      throw new IntegrationError(apiErrorText(json, res.status), this.id, res.status, apiErrorCode(json), json)
    }
    return tokenSetFromJson(json, accessToken, fallbackRefreshToken)
  }

  tokenExchange(code: string, redirectUri?: string): Promise<OAuthTokenSet> {
    const value = requireConfig(code, "GMB authorization code", this.id)
    return this.tokenRequest({
      grant_type: "authorization_code",
      code: value,
      redirect_uri: this.redirectUri(redirectUri),
      client_id: this.clientId(),
      client_secret: this.clientSecret(),
    })
  }

  refreshToken(refreshToken: string): Promise<OAuthTokenSet> {
    const value = requireConfig(refreshToken, "GMB refresh token", this.id)
    return this.tokenRequest(
      {
        grant_type: "refresh_token",
        refresh_token: value,
        client_id: this.clientId(),
        client_secret: this.clientSecret(),
      },
      value,
    )
  }

  private async apiCall<T>(
    token: string,
    method: "GET" | "POST",
    url: string,
    body?: unknown,
  ): Promise<{ json: T; res: Response }> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    if (body !== undefined) headers["Content-Type"] = "application/json"
    const res = await this.fetchImpl(new URL(url), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const json = await readJsonObject(res)
    if (!res.ok) {
      throw new IntegrationError(apiErrorText(json, res.status), this.id, res.status, apiErrorCode(json), json)
    }
    return { json: json as T, res }
  }

  /**
   * Lists every location under the Google account that owns the token. A connection
   * stores one account row per location because Local Posts and metrics are per location.
   */
  async listLocations(accessToken: string): Promise<GmbLocation[]> {
    const token = requireConfig(accessToken, "GMB access token", this.id)
    const accounts: { name: string; accountName?: string }[] = []
    let accountPageToken = ""
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(`${ACCOUNTS_BASE}/accounts`)
      url.searchParams.set("pageSize", "20")
      if (accountPageToken) url.searchParams.set("pageToken", accountPageToken)
      const { json } = await this.apiCall<GmbAccountsResponse>(token, "GET", url.toString())
      for (const account of json.accounts ?? []) {
        const name = typeof account?.name === "string" ? account.name.trim() : ""
        if (!name.startsWith("accounts/") || !name.slice("accounts/".length).trim()) continue
        accounts.push({ name, ...(typeof account.accountName === "string" && account.accountName.trim() ? { accountName: account.accountName.trim() } : {}) })
      }
      const next = typeof json.nextPageToken === "string" ? json.nextPageToken.trim() : ""
      if (!next || next === accountPageToken) break
      accountPageToken = next
    }

    const locations: GmbLocation[] = []
    const seen = new Set<string>()
    for (const account of accounts) {
      const accountId = account.name.slice("accounts/".length)
      let locationPageToken = ""
      for (let page = 0; page < MAX_PAGES; page++) {
        const url = new URL(`${INFO_BASE}/${account.name}/locations`)
        url.searchParams.set("readMask", "name,title,storefrontAddress")
        url.searchParams.set("pageSize", "100")
        if (locationPageToken) url.searchParams.set("pageToken", locationPageToken)
        const { json } = await this.apiCall<GmbLocationsResponse>(token, "GET", url.toString())
        for (const location of json.locations ?? []) {
          const name = typeof location?.name === "string" ? location.name.trim() : ""
          if (!name.startsWith("locations/")) continue
          const locationId = name.slice("locations/".length)
          if (!locationId) continue
          const key = `${accountId}:${locationId}`
          if (seen.has(key)) continue
          seen.add(key)
          const title = typeof location.title === "string" && location.title.trim() ? location.title.trim() : account.accountName || locationId
          const address = addressText(location.storefrontAddress)
          locations.push(address ? { accountId, locationId, title, address } : { accountId, locationId, title })
        }
        const next = typeof json.nextPageToken === "string" ? json.nextPageToken.trim() : ""
        if (!next || next === locationPageToken) break
        locationPageToken = next
      }
    }
    return locations
  }

  async postContent(accessToken: string, input: GoogleMyBusinessPostInput): Promise<IntegrationPostResult> {
    const token = requireConfig(accessToken, "GMB access token", this.id)
    const accountId = requireConfig(idFromPath(input.accountId, "accounts/"), "GMB account id", this.id)
    const locationId = requireConfig(idFromPath(input.locationId, "locations/"), "GMB location id", this.id)
    const summary = input.summary.trim()
    if (!summary) throw new IntegrationError("GMB local post summary is required", this.id)
    if (summary.length > GMB_MAX_SUMMARY_CHARS) {
      throw new IntegrationError(`GMB local post summary exceeds ${GMB_MAX_SUMMARY_CHARS} characters`, this.id)
    }

    const body: Record<string, unknown> = {
      languageCode: input.languageCode?.trim() || "pt-BR",
      topicType: input.topicType?.trim() || "STANDARD",
      summary,
    }
    if (input.callToAction) {
      body.callToAction = {
        actionType: input.callToAction.actionType,
        ...(input.callToAction.url?.trim() ? { url: input.callToAction.url.trim() } : {}),
      }
    }
    if (input.media?.length) {
      body.media = input.media.map((m) => ({ mediaFormat: m.mediaFormat ?? "PHOTO", sourceUrl: m.sourceUrl }))
    }
    if (input.event) body.event = input.event
    if (input.offer) body.offer = input.offer
    if (input.alertType?.trim()) body.alertType = input.alertType.trim()
    if (input.labels?.length) body.labels = input.labels

    const url = `${API_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId)}/localPosts`
    const { json, res } = await this.apiCall<{ name?: unknown; searchUrl?: unknown }>(token, "POST", url, body)
    const name = typeof json.name === "string" ? json.name : ""
    if (!name) throw new IntegrationError("GMB did not return the local post name", this.id, res.status, undefined, json)
    return typeof json.searchUrl === "string" ? { id: name, url: json.searchUrl } : { id: name }
  }

  async getMetrics(accessToken: string, input: GoogleMyBusinessMetricsInput): Promise<IntegrationMetrics> {
    const token = requireConfig(accessToken, "GMB access token", this.id)
    const locationId = requireConfig(idFromPath(input.locationId, "locations/"), "GMB location id", this.id)
    const now = new Date()
    const endDefault = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const startDefault = new Date(endDefault.getTime() - 29 * 86_400_000)
    const start = parseDate(input.startDate, startDefault, this.id)
    const end = parseDate(input.endDate, endDefault, this.id)

    const url = new URL(`${PERFORMANCE_BASE}/locations/${encodeURIComponent(locationId)}:fetchMultiDailyMetricsTimeSeries`)
    for (const metric of input.metrics?.length ? input.metrics : GMB_DEFAULT_METRICS) {
      url.searchParams.append("dailyMetrics", metric)
    }
    url.searchParams.set("dailyRange.start_date.year", String(start.year))
    url.searchParams.set("dailyRange.start_date.month", String(start.month))
    url.searchParams.set("dailyRange.start_date.day", String(start.day))
    url.searchParams.set("dailyRange.end_date.year", String(end.year))
    url.searchParams.set("dailyRange.end_date.month", String(end.month))
    url.searchParams.set("dailyRange.end_date.day", String(end.day))

    const { json } = await this.apiCall<MetricsResponse>(token, "GET", url.toString())
    const totals = new Map<string, number>()
    const seen = new Set<string>()
    for (const item of json.multiDailyMetricTimeSeries ?? []) {
      const seriesList: DailyMetricSeries[] = Array.isArray(item.dailyMetricTimeSeries) ? item.dailyMetricTimeSeries : [item]
      for (const series of seriesList) {
        if (typeof series.dailyMetric !== "string" || !series.dailyMetric) continue
        const datedValues = series.timeSeries?.datedValues
        if (!Array.isArray(datedValues)) continue
        let total = 0
        for (const point of datedValues) {
          const n = numberOrNull(point.value)
          if (n !== null) total += n
        }
        totals.set(series.dailyMetric, (totals.get(series.dailyMetric) ?? 0) + total)
        seen.add(series.dailyMetric)
      }
    }

    const sumOf = (names: readonly string[]): number | null => {
      const present = names.filter((name) => seen.has(name))
      if (!present.length) return null
      return present.reduce((total, name) => total + (totals.get(name) ?? 0), 0)
    }

    const out = emptyMetrics()
    out.impressions = sumOf(GMB_IMPRESSION_METRICS)
    out.clicks = totals.has("WEBSITE_CLICKS") ? (totals.get("WEBSITE_CLICKS") ?? 0) : null
    out.calls = totals.has("CALL_CLICKS") ? (totals.get("CALL_CLICKS") ?? 0) : null
    out.directionRequests = totals.has("BUSINESS_DIRECTION_REQUESTS") ? (totals.get("BUSINESS_DIRECTION_REQUESTS") ?? 0) : null
    out.messages = totals.has("BUSINESS_CONVERSATIONS") ? (totals.get("BUSINESS_CONVERSATIONS") ?? 0) : null
    return out
  }
}
