// The browser asks here for a card picture; the answer is a redirect to the generated file.
//
// Why a route and not a server component: the free image door takes ~11 s per picture, and a
// page render must not wait on nineteen of them. The card mounts, asks this endpoint only when
// it enters the viewport (`<img loading="lazy">`), and the URL is cached in the database so the
// second visit is an instant redirect. Regeneration is explicit: `?regen=1`.

import { NextResponse } from "next/server"
import { itemPorId } from "@/lib/estudio/catalogo"
import { tipoDoCartao } from "@/lib/estudio/card-images"
import { getDb } from "@/server/db"
import { obterCartao } from "@/server/estudio/card-images"
import { requireUser } from "@/server/session"

// The door measured ~11 s; a 24 s tail is still common, so let the platform wait.
export const maxDuration = 60

const HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const item = itemPorId(id)?.id
  if (!item) return new NextResponse(null, { status: 404, headers: HEADERS })

  const { searchParams } = new URL(request.url)
  const tipo = tipoDoCartao(searchParams.get("kind"))
  const db = await getDb()

  try {
    if (searchParams.get("regen") === "1") {
      // Only a logged-in owner can burn a door call: `requireUser` above is the gate.
      await db.query(`delete from estudio_card_images where item_id = $1 and kind = $2`, [item, tipo])
    }
    // The cache is consulted first; a hit is a select plus a redirect, no door call.
    const url = await obterCartao(db, item, tipo)
    return NextResponse.redirect(url, { status: 307, headers: HEADERS })
  } catch {
    return new NextResponse(null, { status: 502, headers: HEADERS })
  }
}
