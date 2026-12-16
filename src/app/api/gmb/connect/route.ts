import { connection, NextResponse, type NextRequest } from "next/server"
import { sign } from "@/server/crypto"
import { env } from "@/server/env"
import { secrets } from "@/server/config"
import { GoogleMyBusinessProvider } from "@/server/google-my-business"
import { SESSION_COOKIE, sessionUser } from "@/server/session"

// Starts the Google Business Profile OAuth login (offline access, signed state cookie).
export async function GET(req: NextRequest) {
  await connection()
  const user = await sessionUser(req.cookies.get(SESSION_COOKIE)?.value)
  if (!user) return NextResponse.redirect(new URL("/login", req.url))
  const state = sign({ exp: Date.now() + 10 * 60_000, n: crypto.randomUUID(), p: "gmb" }, await secrets.session())
  let url: string
  try {
    url = new GoogleMyBusinessProvider().authUrl(state)
  } catch {
    return NextResponse.redirect(new URL("/conectar?canal=gmb&error=gbconfig", req.url))
  }
  const res = NextResponse.redirect(url)
  res.cookies.set("gb_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: env.isProd, maxAge: 600, path: "/" })
  return res
}
