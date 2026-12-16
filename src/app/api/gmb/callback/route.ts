import { NextResponse, type NextRequest } from "next/server"
import { getDb } from "@/server/db"
import { verify } from "@/server/crypto"
import { env } from "@/server/env"
import { secrets } from "@/server/config"
import { GoogleMyBusinessProvider } from "@/server/google-my-business"
import { connectGmb } from "@/server/integrations"
import { SESSION_COOKIE, sessionUser } from "@/server/session"

// Google comes back here with a code; the connection itself lives in integrations.ts.
export async function GET(req: NextRequest) {
  const back = (q: string) => NextResponse.redirect(new URL(`/conectar?canal=gmb&${q}`, req.url))
  const q = req.nextUrl.searchParams
  if (q.get("error")) return back("error=gbdenied")
  const user = await sessionUser(req.cookies.get(SESSION_COOKIE)?.value)
  if (!user) return NextResponse.redirect(new URL("/login", req.url))
  const state = q.get("state")
  const payload = state ? verify<{ exp: number; p?: string }>(state, await secrets.session()) : null
  if (!state || state !== req.cookies.get("gb_oauth_state")?.value || payload?.p !== "gmb") {
    return back("error=gbstate")
  }
  if (!env.gmbClientId() || !env.gmbClientSecret()) return back("error=gbconfig")

  const provider = new GoogleMyBusinessProvider()
  let redirectUri: string
  try {
    redirectUri = env.gmbRedirectUri() ?? `${env.publicUrl()}/api/gmb/callback`
  } catch {
    return back("error=gbconfig")
  }
  const r = await connectGmb({
    db: await getDb(),
    userId: user.id,
    provider,
    code: q.get("code") ?? "",
    redirectUri,
    encKey: await secrets.tokenEncKey(),
    log: (m, d) => console.log(m, d ?? ""),
  })
  let query = "connected=gmb"
  if (!r.ok) {
    query = r.error === "taken"
      ? "error=gbtaken"
      : r.error === "nolocations"
        ? "error=gbnolocations"
        : `error=gbexchange&step=${r.step ?? "code"}&detail=${encodeURIComponent(r.detail ?? "")}`
  }
  const res = back(query)
  res.cookies.delete("gb_oauth_state")
  return res
}
