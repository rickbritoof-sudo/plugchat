import { NextResponse, type NextRequest } from "next/server"
import { getDb } from "@/server/db"
import { verify } from "@/server/crypto"
import { env } from "@/server/env"
import { secrets } from "@/server/config"
import { LinkedInProvider } from "@/server/linkedin"
import { connectLinkedIn } from "@/server/integrations"
import { SESSION_COOKIE, sessionUser } from "@/server/session"

// LinkedIn comes back here with a code; the connection itself lives in integrations.ts.
export async function GET(req: NextRequest) {
  const back = (q: string) => NextResponse.redirect(new URL(`/conectar?canal=linkedin&${q}`, req.url))
  const q = req.nextUrl.searchParams
  if (q.get("error")) return back("error=lidenied")
  const user = await sessionUser(req.cookies.get(SESSION_COOKIE)?.value)
  if (!user) return NextResponse.redirect(new URL("/login", req.url))
  const state = q.get("state")
  const payload = state ? verify<{ exp: number; p?: string }>(state, await secrets.session()) : null
  if (!state || state !== req.cookies.get("li_oauth_state")?.value || payload?.p !== "linkedin") {
    return back("error=listate")
  }
  if (!env.linkedinClientId() || !env.linkedinClientSecret()) return back("error=liconfig")

  const r = await connectLinkedIn({
    db: await getDb(),
    userId: user.id,
    provider: new LinkedInProvider(),
    code: q.get("code") ?? "",
    redirectUri: `${env.publicUrl()}/api/linkedin/callback`,
    encKey: await secrets.tokenEncKey(),
    log: (m, d) => console.log(m, d ?? ""),
  })
  let query = "connected=linkedin"
  if (!r.ok) {
    query = r.error === "taken"
      ? "error=litaken"
      : `error=liexchange&step=${r.step ?? "code"}&detail=${encodeURIComponent(r.detail ?? "")}`
  }
  const res = back(query)
  res.cookies.delete("li_oauth_state")
  return res
}
