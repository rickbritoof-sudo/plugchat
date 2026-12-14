// The brand logo. Bytes live in `brand_logos`; the canvas and the composer read them from here.
//
// The palette is not read on this side: the browser draws the file on a canvas and sends the
// three colours with the form, so a WebP the server cannot decode still yields a palette.

import { NextResponse } from "next/server"
import { getDb } from "@/server/db"
import { getBrandKit } from "@/server/brand-kits"
import { criarLogo, LIMITE_LOGO } from "@/server/estudio/referencias"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"

export const maxDuration = 20

const HEADERS = { "Cache-Control": "private, no-store" }

export async function POST(request: Request) {
  let userId: string
  try {
    userId = (await requireUser()).id
  } catch {
    return new NextResponse(null, { status: 401, headers: HEADERS })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return new NextResponse(null, { status: 415, headers: HEADERS })
  }

  const arquivo = form.get("logo")
  if (!(arquivo instanceof File) || !arquivo.size) {
    return NextResponse.json({ error: "empty" }, { status: 400, headers: HEADERS })
  }
  if (arquivo.size > LIMITE_LOGO) {
    return NextResponse.json({ error: "too_large" }, { status: 413, headers: HEADERS })
  }

  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }
  const bruto = String(form.get("kit") ?? "").slice(0, 40)
  const kitId = bruto || null
  if (kitId && !(await getBrandKit(db, actor, kitId))) {
    return new NextResponse(null, { status: 404, headers: HEADERS })
  }

  const r = await criarLogo(db, actor, kitId, { bytes: new Uint8Array(await arquivo.arrayBuffer()) })
  if (!r.ok) return NextResponse.json({ error: r.code }, { status: r.status, headers: HEADERS })
  return NextResponse.json({ logo: r.logo }, { headers: HEADERS })
}
