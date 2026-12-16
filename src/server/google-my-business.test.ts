import { describe, expect, it, vi } from "vitest"
import { GoogleMyBusinessProvider, GMB_SCOPES, GMB_MAX_SUMMARY_CHARS } from "./google-my-business"
import { IntegrationError } from "./integration-types"

const opts = {
  clientId: "gmb-client",
  clientSecret: "gmb-secret",
  redirectUri: "https://example.test/api/gmb/callback",
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

describe("GoogleMyBusinessProvider", () => {
  it("builds the Google OAuth URL with offline access and the business.manage scope", () => {
    const provider = new GoogleMyBusinessProvider(opts)
    const url = new URL(provider.authUrl("state-xyz"))
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("client_id")).toBe("gmb-client")
    expect(url.searchParams.get("redirect_uri")).toBe(opts.redirectUri)
    expect(url.searchParams.get("scope")).toBe(GMB_SCOPES.join(" "))
    expect(url.searchParams.get("state")).toBe("state-xyz")
    expect(url.searchParams.get("access_type")).toBe("offline")
    expect(url.searchParams.get("prompt")).toBe("consent")
  })

  it("exchanges the code and refreshes the token", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body))
      const grant = body.get("grant_type")
      if (grant === "authorization_code") {
        expect(body.get("code")).toBe("CODE")
        expect(body.get("redirect_uri")).toBe(opts.redirectUri)
        expect(body.get("client_id")).toBe("gmb-client")
        expect(body.get("client_secret")).toBe("gmb-secret")
        return jsonResponse({ access_token: "AT", expires_in: 3599, refresh_token: "RT", token_type: "Bearer", scope: GMB_SCOPES[0] })
      }
      expect(grant).toBe("refresh_token")
      expect(body.get("refresh_token")).toBe("OLD-RT")
      return jsonResponse({ access_token: "AT2", expires_in: 3599 })
    }) as unknown as typeof fetch

    const provider = new GoogleMyBusinessProvider({ ...opts, fetchImpl })
    const exchanged = await provider.tokenExchange("CODE")
    expect(exchanged).toMatchObject({ access_token: "AT", refresh_token: "RT", expires_in: 3599, token_type: "Bearer" })
    const refreshed = await provider.refreshToken("OLD-RT")
    expect(refreshed).toEqual({ access_token: "AT2", refresh_token: "OLD-RT", expires_in: 3599 })
  })

  it("creates a local post under the account and location", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://mybusiness.googleapis.com/v4/accounts/123/locations/456/localPosts")
      expect(init?.method).toBe("POST")
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer TOKEN")
      const body = JSON.parse(String(init?.body))
      expect(body).toMatchObject({
        languageCode: "pt-BR",
        topicType: "STANDARD",
        summary: "Oferta da semana",
        callToAction: { actionType: "CALL", url: "tel:+5511999999999" },
      })
      return jsonResponse({ name: "accounts/123/locations/456/localPosts/789", searchUrl: "https://g.page/r/x" })
    }) as unknown as typeof fetch

    const result = await new GoogleMyBusinessProvider({ ...opts, fetchImpl }).postContent("TOKEN", {
      accountId: "accounts/123",
      locationId: "locations/456",
      summary: " Oferta da semana ",
      callToAction: { actionType: "CALL", url: "tel:+5511999999999" },
    })
    expect(result).toEqual({ id: "accounts/123/locations/456/localPosts/789", url: "https://g.page/r/x" })
  })

  it("rejects empty or oversized summaries before calling the API", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const provider = new GoogleMyBusinessProvider({ ...opts, fetchImpl })
    const base = { accountId: "123", locationId: "456" }
    await expect(provider.postContent("TOKEN", { ...base, summary: "  " })).rejects.toBeInstanceOf(IntegrationError)
    await expect(provider.postContent("TOKEN", { ...base, summary: "x".repeat(GMB_MAX_SUMMARY_CHARS + 1) })).rejects.toThrow(/exceeds/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("aggregates multi-daily metrics into the shared metrics shape", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      expect(url.pathname).toBe("/v1/locations/456:fetchMultiDailyMetricsTimeSeries")
      expect(url.searchParams.getAll("dailyMetrics")).toContain("BUSINESS_IMPRESSIONS_DESKTOP_MAPS")
      expect(url.searchParams.get("dailyRange.start_date.year")).toBe("2026")
      expect(url.searchParams.get("dailyRange.start_date.month")).toBe("1")
      expect(url.searchParams.get("dailyRange.start_date.day")).toBe("1")
      expect(url.searchParams.get("dailyRange.end_date.day")).toBe("31")
      return jsonResponse({
        multiDailyMetricTimeSeries: [
          {
            dailyMetricTimeSeries: [
              { dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_MAPS", timeSeries: { datedValues: [{ value: "10" }, { value: "20" }] } },
              { dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_SEARCH", timeSeries: { datedValues: [{ value: 30 }] } },
              { dailyMetric: "WEBSITE_CLICKS", timeSeries: { datedValues: [{ value: "5" }] } },
              { dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: [{ value: "3" }] } },
              { dailyMetric: "BUSINESS_DIRECTION_REQUESTS", timeSeries: { datedValues: [] } },
              { dailyMetric: "BUSINESS_CONVERSATIONS", timeSeries: { datedValues: [{ value: "2" }] } },
            ],
          },
        ],
      })
    }) as unknown as typeof fetch

    const metrics = await new GoogleMyBusinessProvider({ ...opts, fetchImpl }).getMetrics("TOKEN", {
      locationId: "locations/456",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    })
    expect(metrics).toMatchObject({ impressions: 60, clicks: 5, calls: 3, directionRequests: 0, messages: 2, likes: null, reach: null })
  })

  it("rejects malformed dates and invalid metric responses", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { code: 403, message: "PERMISSION_DENIED", status: "PERMISSION_DENIED" } }, 403)) as unknown as typeof fetch
    const provider = new GoogleMyBusinessProvider({ ...opts, fetchImpl })
    await expect(provider.getMetrics("TOKEN", { locationId: "456", startDate: "01/01/2026" })).rejects.toThrow(/Invalid GMB date/)
    expect(fetchImpl).not.toHaveBeenCalled()
    await expect(provider.getMetrics("TOKEN", { locationId: "456" })).rejects.toMatchObject({ provider: "gmb", status: 403, message: "PERMISSION_DENIED" })
  })
})
