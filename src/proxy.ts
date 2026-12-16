import { NextResponse, type NextRequest } from "next/server"
import { verify } from "@/server/crypto"
import { LOCALE_COOKIE, pickLocale } from "@/lib/i18n/locale"

// The whole dashboard needs a session. Public: product, login, setup, the terms, Meta webhooks,
// the pages Meta asks for, the health check, tracked links and /design in development.
// /api/cron, /api/coordinator/ and /api/mcp do not use the cookie: they protect themselves.
// Only the cookie is checked here; pages, actions and API routes also check that the
// session is still active in the database, with requireUser or sessionUser.
const PUBLIC = [
  /^(?:\/(?:en|es|pt))?\/(?:produto|login|setup|terminos|privacy|data-deletion)\/?$/,
  /^\/webhook$/,
  /^\/api\/webhooks\//,
  /^\/api\/health$/,
  /^\/api\/cron$/,
  /^\/api\/email\/unsubscribe$/,
  /^\/api\/coordinator\//,
  /^\/api\/mcp$/,
  /^\/l\//,
  // Studio card previews and assets live in /public: the matcher already skips image
  // extensions, and this keeps the proxy from rewriting a card path without one.
  /^\/estudio\/cards\//,
]

// Pages live under /[lang]: the proxy adds the language to the path without changing
// the address in the browser. API routes and the webhook have no language.
function isPage(pathname: string) {
  return !pathname.startsWith("/api/") && pathname !== "/webhook"
}

/** /inbox → /es/inbox, keeping the query. A path that already has a language stays as is. */
function withLocale(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (!isPage(pathname) || /^\/(en|es|pt)(\/|$)/.test(pathname)) return NextResponse.next()
  const locale = pickLocale(req.cookies.get(LOCALE_COOKIE)?.value, req.headers.get("accept-language"))
  const url = req.nextUrl.clone()
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`
  return NextResponse.rewrite(url)
}

// TikTok for Developers checks the domain without following redirects, so the root has to
// answer 200 with the meta tag in the body. A logged-out visit gets that page and lands on
// /login a moment later: the crawler reads the tag, the person reaches the login screen.
const VERIFICATION_CODE = "CENp8JuxTahABVYS0asyk8OKs3lM6Zi0"
const ROOT_VERIFICATION = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="tiktok-developers-site-verification" content="${VERIFICATION_CODE}"><meta http-equiv="refresh" content="0;url=/login"><title>Plugchat</title></head><body><p>Redirecting to the login page.</p></body></html>`

// A redirect here reads as "crawl me elsewhere" and some checkers stop at that. The public
// pages are the only ones worth indexing, so the file allows everything and names them.
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /inbox\nDisallow: /posts\nDisallow: /automations\nDisallow: /settings\n`

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  // Build output never needs a language, a session or a redirect. The matcher below says the
  // same, but a dev server can still route these here, and a rewrite of /_next/... turns every
  // script and stylesheet into a redirect loop.
  if (pathname.startsWith("/_next/")) return NextResponse.next()
  // Domain-verification files sit at the root and must answer exactly as written: no language
  // prefix, no session. TikTok for Developers reads /tiktok<code>.txt.
  if (/^\/tiktok[\w-]*\.txt$/i.test(pathname)) return NextResponse.next()
  if (pathname === "/robots.txt") {
    return new NextResponse(ROBOTS, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  }
  if (PUBLIC.some((r) => r.test(pathname))) return withLocale(req)
  if (pathname === "/design" && process.env.NODE_ENV !== "production") return withLocale(req)
  const cookie = req.cookies.get("sid")?.value
  // with SESSION_SECRET the signature is checked here. Without it, the secret lives in the
  // database and requireUser checks the signature: here a token-shaped cookie is enough
  const secret = process.env.SESSION_SECRET
  const ok = secret
    ? verify<{ typ?: string; uid: string; exp: number }>(cookie, secret)?.typ === "s"
    : !!cookie && /^[\w-]+\.[\w-]+$/.test(cookie)
  if (ok) return withLocale(req)
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  if (pathname === "/") {
    return new NextResponse(ROOT_VERIFICATION, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    })
  }
  const url = new URL("/login", req.url)
  url.searchParams.set("next", pathname)
  return NextResponse.redirect(url)
}

export const config = {
  // also without a session: Next files, the tab icon and any static image
  // all of /_next/ (files, images and the dev reload websocket) stays out
  // gif/avif are in the list because the studio card previews are animated files served from
  // /public: without them the proxy rewrites /estudio/cards/x.gif into a brand page
  matcher: [
    "/((?!_next/|favicon\\.ico|icon\\.svg|.*\\.(?:svg|png|jpg|jpeg|webp|avif|gif|ico)$).*)",
  ],
}
