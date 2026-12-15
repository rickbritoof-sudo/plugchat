// Uploading an image to the editor: attachments for a piece and photos inserted as layers.
// A route handler and not a server action: the 10 MB ceiling is above what an action accepts.
// The kit id is optional — the creation screen uploads attachments before the job exists.

import { NextResponse } from "next/server"
import { getDb } from "@/server/db"
import { getBrandKit } from "@/server/brand-kits"
import { criarImagemDoc, LIMITE_IMAGEM_DOC } from "@/server/estudio/imagens"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"

export const maxDuration = 30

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

  const arquivo = form.get("imagem") ?? form.get("file")
  if (!(arquivo instanceof File) || !arquivo.size) {
    return NextResponse.json({ error: "empty" }, { status: 400, headers: HEADERS })
  }
  if (arquivo.size > LIMITE_IMAGEM_DOC) {
    return NextResponse.json({ error: "too_large" }, { status: 413, headers: HEADERS })
  }

  const db = await getDb()
  const actor: Actor = { userId, keyId: null, keyName: "panel" }
  const bruto = String(form.get("kit") ?? form.get("brandKitId") ?? "").slice(0, 40)
  const kitId = bruto || null
  if (kitId && !(await getBrandKit(db, actor, kitId))) {
    return new NextResponse(null, { status: 404, headers: HEADERS })
  }

  const r = await criarImagemDoc(db, actor, {
    bytes: new Uint8Array(await arquivo.arrayBuffer()),
    brandKitId: kitId,
  })
  if (!r.ok) return NextResponse.json({ error: r.code }, { status: r.status, headers: HEADERS })
  return NextResponse.json({ imagem: r.imagem }, { headers: HEADERS })
}
