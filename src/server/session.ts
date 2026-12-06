// Login sessions.
//
// The cookie holds a signed reference to a row of the `sessions` table. The signature
// proves we wrote it; the row proves the session is still open. That is why logging out on
// one device can really revoke it, even though the cookie is still in the browser.

import { cache } from "react"
import { cookies, headers } from "next/headers"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { getDb } from "./db"
import { sign, verify } from "./crypto"
import { env } from "./env"
import { secrets } from "./config"
import { TERMS_VERSION } from "@/lib/terms"

export const SESSION_COOKIE = "sid"
const LIFETIME_SECONDS = 30 * 24 * 60 * 60

/**
 * `typ` separates this cookie from anything else signed with the same secret, such as the
 * OAuth state used while connecting an account.
 */
export type SessionData = { typ: "s"; sid: string; uid: string; exp: number }

export type SessionUser = {
  id: string
  email: string
  name: string | null
  timezone: string
  sessionId: string
  /** Until the current terms are accepted, the dashboard sends the person to /setup/terminos. */
  termsAccepted: boolean
}

/** Visitor address. On Vercel, `x-forwarded-for` is written by the platform and cannot be forged. */
export function clientIp(h: Headers): string {
  const real = h.get("x-real-ip")
  if (real) return real
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local"
}

/** Opens a session row and writes its signed cookie. */
export async function createSession(userId: string): Promise<void> {
  const requestHeaders = await headers()
  const expiresAt = Date.now() + LIFETIME_SECONDS * 1000
  const db = await getDb()

  const [session] = await db.query<{ id: string }>(
    `insert into sessions (user_id, expires_at, ip, user_agent) values ($1, $2, $3, $4) returning id`,
    [userId, new Date(expiresAt), clientIp(requestHeaders), requestHeaders.get("user-agent")?.slice(0, 300) ?? null],
  )

  const token = sign({ typ: "s", sid: session.id, uid: userId, exp: expiresAt } satisfies SessionData, await secrets.session())
  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax",
    path: "/",
    maxAge: LIFETIME_SECONDS,
  })
}

/** Decodes and validates the cookie payload. Does not touch the database. */
export async function readSessionToken(token: string | undefined): Promise<SessionData | null> {
  if (!token) return null

  const payload = verify<SessionData>(token, await secrets.session())
  const valid = payload && payload.typ === "s" && typeof payload.sid === "string" && typeof payload.uid === "string"
  return valid ? payload : null
}

/**
 * The cookie's user, provided the session is still open in the database. Wrapped in `cache`
 * because the layout and the page ask for it several times in the same request.
 */
export const sessionUser = cache(async (token: string | undefined): Promise<SessionUser | null> => {
  const payload = await readSessionToken(token)
  if (!payload) return null

  const db = await getDb()
  const [row] = await db.query<{
    id: string
    email: string
    name: string | null
    timezone: string
    terms_version: string | null
    stale: boolean
  }>(
    `select u.id, u.email, u.name, u.timezone, u.terms_version,
            s.last_seen_at < now() - interval '5 minutes' as stale
       from sessions s join users u on u.id = s.user_id
      where s.id = $1 and s.user_id = $2 and s.revoked_at is null and s.expires_at > now()`,
    [payload.sid, payload.uid],
  )
  if (!row) return null

  // Writing on every request would be wasteful; five minutes of precision is enough.
  if (row.stale) await db.query(`update sessions set last_seen_at = now() where id = $1`, [payload.sid])

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    timezone: row.timezone,
    sessionId: payload.sid,
    termsAccepted: row.terms_version === TERMS_VERSION,
  }
})

/** Revokes the current session row and removes the cookie. */
export async function destroySession(): Promise<void> {
  const jar = await cookies()
  const payload = await readSessionToken(jar.get(SESSION_COOKIE)?.value)
  if (payload) await (await getDb()).query(`update sessions set revoked_at = now() where id = $1 and revoked_at is null`, [payload.sid])
  jar.delete(SESSION_COOKIE)
}

/**
 * The logged-in user, or a redirect. `connection()` forces this to happen at request time,
 * because `verify()` compares the expiry with the clock and prerendering has no request.
 */
export async function requireUser(): Promise<SessionUser> {
  await connection()
  const user = await sessionUser((await cookies()).get(SESSION_COOKIE)?.value)
  if (!user) redirect("/login")
  if (!user.termsAccepted) redirect("/setup/terminos")
  return user
}

/** Logs the user out of every device, keeping `except` (the current session) if given. */
export async function revokeSessions(userId: string, except?: string): Promise<void> {
  await (await getDb()).query(
    `update sessions set revoked_at = now()
      where user_id = $1 and revoked_at is null and ($2::uuid is null or id <> $2::uuid)`,
    [userId, except ?? null],
  )
}
