// LinkedIn API provider: OAuth 2.0, member UGC posts and share metrics.
// Publishing uses the classic UGC Posts API because the requested scopes are the
// r_liteprofile / w_member_social pair; metrics read organisation shares when an
// organisation id is given and social actions otherwise.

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

export const LINKEDIN_SCOPES = ["r_liteprofile", "w_member_social", "r_organization_social"] as const
export const LINKEDIN_MAX_POST_CHARS = 3_000

const AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization"
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken"
const API_BASE = "https://api.linkedin.com/v2"
const REQUEST_TIMEOUT_MS = 20_000

export type LinkedInVisibility = "PUBLIC" | "CONNECTIONS"

export type LinkedInPostInput = {
  text: string
  /** urn:li:person:<id> or urn:li:organization:<id>. Read from /me when omitted. */
  authorUrn?: string
  /** Person id shortcut used when authorUrn is absent. */
  authorId?: string
  visibility?: LinkedInVisibility
  /** Optional article/link preview attached to the UGC post. */
  articleUrl?: string
  articleTitle?: string
  articleDescription?: string
}

export type LinkedInMetricsInput =
  | string
  | {
      /** UGC post or share URN. */
      postUrn?: string
      /** Organisation id (numeric or urn:li:organization:<id>). */
      organizationId?: string
    }

export type LinkedInProviderOptions = {
  clientId?: string
  clientSecret?: string
  redirectUri?: string
  scopes?: readonly string[]
  fetchImpl?: typeof fetch
}

type OrgShareStatistics = {
  elements?: { totalShareStatistics?: Record<string, unknown> }[]
}

type SocialActions = {
  likesSummary?: Record<string, unknown>
  commentsSummary?: Record<string, unknown>
}

type LinkedInMe = {
  id?: unknown
  localizedFirstName?: unknown
  localizedLastName?: unknown
  firstName?: { localized?: Record<string, unknown> }
  lastName?: { localized?: Record<string, unknown> }
  profilePicture?: {
    "displayImage~"?: { elements?: { identifiers?: { identifier?: unknown }[] }[] }
  }
}

export type LinkedInProfile = {
  id: string
  name: string
  pictureUrl?: string
  urn: string
}

function localizedName(value: unknown): string {
  if (!value || typeof value !== "object") return ""
  const map = (value as { localized?: Record<string, unknown> }).localized
  if (!map) return ""
  for (const [locale, text] of Object.entries(map)) {
    if (locale.toLowerCase().startsWith("en") && typeof text === "string" && text.trim()) return text.trim()
  }
  for (const text of Object.values(map)) {
    if (typeof text === "string" && text.trim()) return text.trim()
  }
  return ""
}

export class LinkedInProvider implements IntegrationProvider<LinkedInPostInput, LinkedInMetricsInput> {
  readonly id = "linkedin"
  readonly name = "LinkedIn"
  readonly scopes: readonly string[]
  private readonly options: LinkedInProviderOptions
  private readonly fetchImpl: typeof fetch

  constructor(options: LinkedInProviderOptions = {}) {
    this.options = options
    this.scopes = options.scopes ?? LINKEDIN_SCOPES
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private clientId(): string {
    return requireConfig(this.options.clientId ?? env.linkedinClientId(), "LINKEDIN_CLIENT_ID", this.id)
  }

  private clientSecret(): string {
    return requireConfig(this.options.clientSecret ?? env.linkedinClientSecret(), "LINKEDIN_CLIENT_SECRET", this.id)
  }

  private redirectUri(override?: string): string {
    return requireConfig(
      override ?? this.options.redirectUri ?? `${env.publicUrl()}/api/linkedin/callback`,
      "LinkedIn redirect URI",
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
    const value = requireConfig(code, "LinkedIn authorization code", this.id)
    return this.tokenRequest({
      grant_type: "authorization_code",
      code: value,
      redirect_uri: this.redirectUri(redirectUri),
      client_id: this.clientId(),
      client_secret: this.clientSecret(),
    })
  }

  refreshToken(refreshToken: string): Promise<OAuthTokenSet> {
    const value = requireConfig(refreshToken, "LinkedIn refresh token", this.id)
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
    extraHeaders?: Record<string, string>,
  ): Promise<{ json: T; res: Response }> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...extraHeaders }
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

  /** Reads the member behind the token: id, display name and profile picture. */
  async getProfile(accessToken: string): Promise<LinkedInProfile> {
    const token = requireConfig(accessToken, "LinkedIn access token", this.id)
    const { json, res } = await this.apiCall<LinkedInMe>(token, "GET", `${API_BASE}/me`)
    const id = typeof json.id === "string" ? json.id.trim() : ""
    if (!id) throw new IntegrationError("LinkedIn did not return the member id", this.id, res.status, undefined, json)
    const first = typeof json.localizedFirstName === "string" && json.localizedFirstName.trim() ? json.localizedFirstName.trim() : localizedName(json.firstName)
    const last = typeof json.localizedLastName === "string" && json.localizedLastName.trim() ? json.localizedLastName.trim() : localizedName(json.lastName)
    const name = [first, last].filter(Boolean).join(" ") || id
    const elements = json.profilePicture?.["displayImage~"]?.elements
    let pictureUrl: string | undefined
    if (Array.isArray(elements)) {
      for (const element of elements) {
        const identifier = element?.identifiers?.[0]?.identifier
        if (typeof identifier === "string" && identifier.trim()) pictureUrl = identifier.trim()
      }
    }
    return pictureUrl ? { id, name, pictureUrl, urn: `urn:li:person:${id}` } : { id, name, urn: `urn:li:person:${id}` }
  }

  async postContent(accessToken: string, input: LinkedInPostInput): Promise<IntegrationPostResult> {
    const token = requireConfig(accessToken, "LinkedIn access token", this.id)
    const text = input.text.trim()
    if (!text) throw new IntegrationError("LinkedIn post text is required", this.id)
    if (text.length > LINKEDIN_MAX_POST_CHARS) {
      throw new IntegrationError(`LinkedIn post text exceeds ${LINKEDIN_MAX_POST_CHARS} characters`, this.id)
    }

    let author = input.authorUrn?.trim()
    if (!author && input.authorId?.trim()) author = `urn:li:person:${input.authorId.trim()}`
    if (!author) {
      const me = await this.apiCall<{ id?: unknown }>(token, "GET", `${API_BASE}/me`)
      if (typeof me.json.id !== "string" || !me.json.id.trim()) {
        throw new IntegrationError("LinkedIn did not return the member id", this.id, me.res.status)
      }
      author = `urn:li:person:${me.json.id.trim()}`
    }

    const articleUrl = input.articleUrl?.trim()
    const shareContent: Record<string, unknown> = {
      shareCommentary: { text },
      shareMediaCategory: articleUrl ? "ARTICLE" : "NONE",
    }
    if (articleUrl) {
      const media: Record<string, unknown> = { status: "READY", originalUrl: articleUrl }
      if (input.articleTitle?.trim()) media.title = input.articleTitle.trim()
      if (input.articleDescription?.trim()) media.description = input.articleDescription.trim()
      shareContent.media = [media]
    }

    const payload = {
      author,
      lifecycleState: "PUBLISHED",
      specificContent: { "com.linkedin.ugc.ShareContent": shareContent },
      visibility: { "com.linkedin.ugc.MemberNetworkVisibility": input.visibility ?? "PUBLIC" },
    }
    const { json, res } = await this.apiCall<{ id?: unknown }>(token, "POST", `${API_BASE}/ugcPosts`, payload, {
      "X-Restli-Protocol-Version": "2.0.0",
    })
    const headerId = res.headers.get("x-restli-id")?.trim()
    const id = headerId || (typeof json.id === "string" ? json.id : "")
    if (!id) throw new IntegrationError("LinkedIn did not return the published post id", this.id, res.status, undefined, json)
    return { id }
  }

  async getMetrics(accessToken: string, input: LinkedInMetricsInput): Promise<IntegrationMetrics> {
    const token = requireConfig(accessToken, "LinkedIn access token", this.id)
    const req: { postUrn?: string; organizationId?: string } = typeof input === "string" ? { postUrn: input } : input
    const postUrn = req.postUrn?.trim()
    const organizationId = req.organizationId?.trim().replace(/^urn:li:organization:/, "")
    if (!postUrn && !organizationId) throw new IntegrationError("LinkedIn metrics needs a postUrn or organizationId", this.id)

    const out = emptyMetrics()
    if (organizationId) {
      const url = new URL(`${API_BASE}/organizationalEntityShareStatistics`)
      url.searchParams.set("q", "organizationalEntity")
      url.searchParams.set("organizationalEntity", `urn:li:organization:${organizationId}`)
      if (postUrn) url.searchParams.set("shares", `List(${postUrn})`)
      const { json } = await this.apiCall<OrgShareStatistics>(token, "GET", url.toString())
      const stats = json.elements?.[0]?.totalShareStatistics
      if (stats) {
        out.impressions = numberOrNull(stats.impressionCount)
        out.views = numberOrNull(stats.impressionCount)
        out.reach = numberOrNull(stats.uniqueImpressionsCount)
        out.likes = numberOrNull(stats.likeCount)
        out.comments = numberOrNull(stats.commentCount)
        out.shares = numberOrNull(stats.shareCount)
        out.clicks = numberOrNull(stats.clickCount)
      }
      return out
    }

    const { json } = await this.apiCall<SocialActions>(token, "GET", `${API_BASE}/socialActions/${encodeURIComponent(postUrn!)}`)
    out.likes = numberOrNull(json.likesSummary?.totalLikes)
    out.comments = numberOrNull(
      json.commentsSummary?.aggregatedTotalComments ?? json.commentsSummary?.totalFirstLevelComments ?? json.commentsSummary?.totalComments,
    )
    return out
  }
}
