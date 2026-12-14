// Uploading a brief. A route handler and not a server action: a server action accepts ~1 MB,
// and a PDF with images is routinely larger. The file is read here, extracted here, and only
// the text is kept.
//
// The kit id is optional on purpose. The dialog uploads before the kit exists, so a new brand
// can be read from its documents before the owner types a name.

import { NextResponse } from "next/server"
import { LIMITE_BYTES } from "@/lib/estudio/ingestao"
import { getDb } from "@/server/db"
import { getBrandKit } from "@/server/brand-kits"
import { criarReferencia, listarReferencias, removerReferencia } from "@/server/estudio/referencias"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"

export const maxDuration = 30

const HEADERS = { "Cache-Control": "private, no-store" }

async function dono(): Promise<{ userId: string }> {
  const user = await requireUser()
  return { userId: user.id }
}

export async function POST(request: Request) {
  let userId: string
  try {
    userId = (await dono()).userId
  } catch {
    return new NextResponse(null, { status: 401, headers: HEADERS })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return new NextResponse(null, { status: 415, headers: HEADERS })
  }

  const arquivo = form.get("arquivo")
  if (!(arquivo instanceof File) || !arquivo.size) {
    return NextResponse.json({ error: "empty" }, { status: 400, headers: HEADERS })
  }
  if (arquivo.size > LIMITE_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413, headers: HEADERS })
  }

  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }

  const bruto = String(form.get("kit") ?? "").slice(0, 40)
  const kitId = bruto || null
  if (kitId) {
    const kit = await getBrandKit(db, actor, kitId)
    if (!kit) return new NextResponse(null, { status: 404, headers: HEADERS })
  }

  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const r = await criarReferencia(db, actor, kitId, {
    nome: arquivo.name || "documento",
    mime: arquivo.type || null,
    bytes,
  })
  if (!r.ok) {
    return NextResponse.json({ error: r.code }, { status: r.status, headers: HEADERS })
  }
  return NextResponse.json({ referencia: r.referencia, duplicada: r.duplicada }, { headers: HEADERS })
}

export async function GET(request: Request) {
  let userId: string
  try {
    userId = (await dono()).userId
  } catch {
    return new NextResponse(null, { status: 401, headers: HEADERS })
  }
  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }
  const kit = new URL(request.url).searchParams.get("kit")
  const lista = await listarReferencias(db, actor, kit && kit.length < 40 ? kit : null)
  return NextResponse.json({ referencias: lista }, { headers: HEADERS })
}

export async function DELETE(request: Request) {
  let userId: string
  try {
    userId = (await dono()).userId
  } catch {
    return new NextResponse(null, { status: 401, headers: HEADERS })
  }
  const id = new URL(request.url).searchParams.get("id") ?? ""
  if (!id || id.length > 40) return new NextResponse(null, { status: 400, headers: HEADERS })
  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }
  const apagou = await removerReferencia(db, actor, id)
  return new NextResponse(null, { status: apagou ? 204 : 404, headers: HEADERS })
}
