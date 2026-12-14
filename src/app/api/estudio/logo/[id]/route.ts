// Serving the logo to the owner's browser. A bytea column behind an auth check: the URL is not
// a public asset, and an <img> in the studio sends the session cookie like any other request.
//
// `nosniff` plus an explicit type closed to three raster formats is what keeps this route from
// becoming an upload-to-script pipe. SVG is refused at upload for the same reason.

import { NextResponse } from "next/server"
import { getDb } from "@/server/db"
import { lerLogo } from "@/server/estudio/referencias"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"

const CACHE = "private, max-age=300, must-revalidate"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let userId: string
  try {
    userId = (await requireUser()).id
  } catch {
    return new NextResponse(null, { status: 401 })
  }

  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 })

  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }
  const logo = await lerLogo(db, actor, id)
  if (!logo) return new NextResponse(null, { status: 404 })

  const corpo = new Uint8Array(logo.bytes)
  return new NextResponse(corpo as unknown as BodyInit, {
    headers: {
      "Content-Type": logo.mime,
      "Content-Length": String(corpo.length),
      "Cache-Control": CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  })
}
