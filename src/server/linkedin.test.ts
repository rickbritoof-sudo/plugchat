import { describe, expect, it, vi } from "vitest"
import { IntegrationError } from "./integration-types"
import { LinkedInProvider, LINKEDIN_SCOPES, LINKEDIN_MAX_POST_CHARS } from "./linkedin"

const opts = {
  clientId: "li-client",
  clientSecret: "li-secret",
  redirectUri: "https://example.test/api/linkedin/callback",
}

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
}

describe("LinkedInProvider", () => {
  it("builds the OAuth authorization URL with the minimal scopes and state", () => {
    const provider = new LinkedInProvider(opts)
    const url = new URL(provider.authUrl("state-123"))
    expect(url.origin + url.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("client_id")).toBe("li-client")
    expect(url.searchParams.get("redirect_uri")).toBe(opts.redirectUri)
    expect(url.searchParams.get("scope")).toBe(LINKEDIN_SCOPES.join(" "))
    expect(url.searchParams.get("state")).toBe("state-123")
  })

  it("exchanges the authorization code for tokens", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://www.linkedin.com/oauth/v2/accessToken")
      expect(init?.method).toBe("POST")
      const body = new URLSearchParams(String(init?.body))
      expect(body.get("grant_type")).toBe("authorization_code")
      expect(body.get("code")).toBe("CODE")
      expect(body.get("redirect_uri")).toBe(opts.redirectUri)
      expect(body.get("client_id")).toBe("li-client")
      expect(body.get("client_secret")).toBe("li-secret")
      return jsonResponse({ access_token: "AT", expires_in: 3600, refresh_token: "RT", scope: "r_liteprofile w_member_social" })
    }) as unknown as typeof fetch

    const tokens = await new LinkedInProvider({ ...opts, fetchImpl }).tokenExchange("CODE")
    expect(tokens).toEqual({ access_token: "AT", expires_in: 3600, refresh_token: "RT", scope: "r_liteprofile w_member_social" })
  })

  it("refreshes tokens and preserves the refresh token when LinkedIn omits it", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body))
      expect(body.get("grant_type")).toBe("refresh_token")
      expect(body.get("refresh_token")).toBe("OLD-RT")
      return jsonResponse({ access_token: "NEW-AT", expires_in: 3600 })
    }) as unknown as typeof fetch

    const tokens = await new LinkedInProvider({ ...opts, fetchImpl }).refreshToken("OLD-RT")
    expect(tokens).toEqual({ access_token: "NEW-AT", expires_in: 3600, refresh_token: "OLD-RT" })
  })

  it("publishes a UGC post and returns the id from the x-restli-id header", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      expect(url).toBe("https://api.linkedin.com/v2/ugcPosts")
      expect(init?.method).toBe("POST")
      const headers = init?.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer TOKEN")
      expect(headers["X-Restli-Protocol-Version"]).toBe("2.0.0")
      const body = JSON.parse(String(init?.body))
      expect(body.author).toBe("urn:li:person:abc")
      expect(body.lifecycleState).toBe("PUBLISHED")
      expect(body.specificContent["com.linkedin.ugc.ShareContent"].shareCommentary.text).toBe("hello world")
      return jsonResponse({}, 201, { "x-restli-id": "urn:li:share:123" })
    }) as unknown as typeof fetch

    const result = await new LinkedInProvider({ ...opts, fetchImpl }).postContent("TOKEN", {
      text: "hello world",
      authorUrn: "urn:li:person:abc",
    })
    expect(result).toEqual({ id: "urn:li:share:123" })
  })

  it("rejects empty or oversized post text before calling LinkedIn", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const provider = new LinkedInProvider({ ...opts, fetchImpl })
    await expect(provider.postContent("TOKEN", { text: "   ", authorUrn: "urn:li:person:abc" })).rejects.toBeInstanceOf(IntegrationError)
    await expect(
      provider.postContent("TOKEN", { text: "x".repeat(LINKEDIN_MAX_POST_CHARS + 1), authorUrn: "urn:li:person:abc" }),
    ).rejects.toThrow(/exceeds/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("reads organization share metrics and falls back to social actions for a post", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname.endsWith("/organizationalEntityShareStatistics")) {
        expect(url.searchParams.get("q")).toBe("organizationalEntity")
        expect(url.searchParams.get("organizationalEntity")).toBe("urn:li:organization:42")
        return jsonResponse({
          elements: [
            {
              totalShareStatistics: {
                impressionCount: 1000,
                uniqueImpressionsCount: 700,
                likeCount: 50,
                commentCount: 12,
                shareCount: 8,
                clickCount: 90,
              },
            },
          ],
        })
      }
      expect(url.pathname).toBe("/v2/socialActions/urn%3Ali%3Ashare%3A123")
      return jsonResponse({ likesSummary: { totalLikes: 4 }, commentsSummary: { aggregatedTotalComments: 2 } })
    }) as unknown as typeof fetch

    const provider = new LinkedInProvider({ ...opts, fetchImpl })
    const org = await provider.getMetrics("TOKEN", { organizationId: "urn:li:organization:42" })
    expect(org).toMatchObject({ impressions: 1000, reach: 700, views: 1000, likes: 50, comments: 12, shares: 8, clicks: 90 })

    const post = await provider.getMetrics("TOKEN", { postUrn: "urn:li:share:123" })
    expect(post).toMatchObject({ likes: 4, comments: 2, impressions: null })
  })

  it("surfaces API errors without exposing secrets", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "invalid_request", error_description: "Missing token" }, 401)) as unknown as typeof fetch
    const provider = new LinkedInProvider({ ...opts, fetchImpl })
    await expect(provider.tokenExchange("CODE")).rejects.toMatchObject({ provider: "linkedin", status: 401, code: "invalid_request", message: "Missing token" })
  })
})
