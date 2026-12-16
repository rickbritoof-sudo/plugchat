// Shared shape for the non-Meta integrations (LinkedIn and Google Business Profile).
// Meta channels keep their own clients (instagram.ts, facebook.ts, threads.ts).

export type OAuthTokenSet = {
  access_token: string
  token_type?: string
  expires_in?: number
  refresh_token?: string
  refresh_token_expires_in?: number
  scope?: string
}

export type IntegrationPostResult = {
  id: string
  url?: string
}

export type IntegrationMetrics = {
  impressions: number | null
  reach: number | null
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  clicks: number | null
  saves: number | null
  calls: number | null
  directionRequests: number | null
  messages: number | null
  avgWatchSeconds: number | null
}

export const emptyMetrics = (): IntegrationMetrics => ({
  impressions: null,
  reach: null,
  views: null,
  likes: null,
  comments: null,
  shares: null,
  clicks: null,
  saves: null,
  calls: null,
  directionRequests: null,
  messages: null,
  avgWatchSeconds: null,
})

export type IntegrationProvider<PostInput = unknown, MetricsInput = unknown> = {
  readonly id: string
  readonly name: string
  readonly aliases?: readonly string[]
  readonly scopes: readonly string[]
  /** URL de autorização OAuth 2.0. `state` é obrigatório e volta intacto no callback. */
  authUrl(state: string, redirectUri?: string): string
  /** Troca o code de autorização pelo conjunto de tokens. */
  tokenExchange(code: string, redirectUri?: string): Promise<OAuthTokenSet>
  /** Renova o access token. */
  refreshToken(refreshToken: string): Promise<OAuthTokenSet>
  /** Publica conteúdo na conta representada pelo access token. */
  postContent(accessToken: string, input: PostInput): Promise<IntegrationPostResult>
  /** Lê métricas do post (ou do perfil, quando o provedor só expõe esse nível). */
  getMetrics(accessToken: string, input: MetricsInput): Promise<IntegrationMetrics>
}

export class IntegrationError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status?: number,
    readonly code?: string,
    readonly body?: unknown,
  ) {
    super(message)
    this.name = "IntegrationError"
  }
}

export function requireConfig(value: string | undefined, name: string, provider: string): string {
  const trimmed = value?.trim()
  if (!trimmed) throw new IntegrationError(`${name} is not configured`, provider)
  return trimmed
}

export function numberOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

export async function readJsonObject(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text().catch(() => "")
  if (!text) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function apiErrorText(json: Record<string, unknown>, status: number): string {
  const { error, error_description: description, message } = json
  if (typeof description === "string" && description.trim()) return description
  if (typeof error === "string" && error.trim()) return error
  if (error && typeof error === "object") {
    const nested = error as Record<string, unknown>
    if (typeof nested.message === "string" && nested.message.trim()) return nested.message
  }
  if (typeof message === "string" && message.trim()) return message
  return `HTTP ${status}`
}

export function apiErrorCode(json: Record<string, unknown>): string | undefined {
  if (typeof json.error === "string" && json.error.trim()) return json.error
  if (typeof json.serviceErrorCode === "string" || typeof json.serviceErrorCode === "number") {
    return String(json.serviceErrorCode)
  }
  return undefined
}

export function tokenSetFromJson(json: Record<string, unknown>, accessToken: string, fallbackRefreshToken?: string): OAuthTokenSet {
  const token: OAuthTokenSet = { access_token: accessToken }
  if (typeof json.token_type === "string" && json.token_type.trim()) token.token_type = json.token_type
  const expires = numberOrNull(json.expires_in)
  if (expires !== null) token.expires_in = expires
  const refresh = typeof json.refresh_token === "string" && json.refresh_token.trim() ? json.refresh_token.trim() : fallbackRefreshToken
  if (refresh) token.refresh_token = refresh
  const refreshExpires = numberOrNull(json.refresh_token_expires_in)
  if (refreshExpires !== null) token.refresh_token_expires_in = refreshExpires
  const scope = json.scope
  if (typeof scope === "string" && scope.trim()) token.scope = scope
  else if (Array.isArray(scope)) {
    const joined = scope.filter((s): s is string => typeof s === "string").join(" ").trim()
    if (joined) token.scope = joined
  }
  return token
}
