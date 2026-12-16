import { connection, NextResponse, type NextRequest } from "next/server"
import { sign } from "@/server/crypto"
import { env } from "@/server/env"
import { secrets } from "@/server/config"
import { LinkedInProvider } from "@/server/linkedin"
import { SESSION_COOKIE, sessionUser } from "@/server/session"

// Starts the LinkedIn OAuth login. The signed state in a short-lived cookie keeps
// another site from completing the connection on the owner's behalf.
export async function GET(req: NextRequest) {
  await connection()
  const user = await sessionUser(req.cookies.get(SESSION_COOKIE)?.value)
  if (!user) return NextResponse.redirect(new URL("/login", req.url))
  const state = sign({ exp: Date.now() + 10 * 60_000, n: crypto.randomUUID(), p: "linkedin" }, await secrets.session())
  let url: string
  try {
    url = new LinkedInProvider().authUrl(state)
  } catch {
    return NextResponse.redirect(new URL("/conectar?canal=linkedin&error=liconfig", req.url))
  }
  const res = NextResponse.redirect(url)
  res.cookies.set("li_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: env.isProd, maxAge: 600, path: "/" })
  return res
}
