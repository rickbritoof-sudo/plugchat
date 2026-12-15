// Serving an editor image to its owner. Bytes live in `estudio_doc_imagens`, behind the same
// auth check and `nosniff` + three-type allowlist as the brand logo route.

import { NextResponse } from "next/server"
import { getDb } from "@/server/db"
import { lerImagemDoc } from "@/server/estudio/imagens"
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
  const imagem = await lerImagemDoc(db, actor, id)
  if (!imagem) return new NextResponse(null, { status: 404 })

  const corpo = new Uint8Array(imagem.bytes)
  return new NextResponse(corpo as unknown as BodyInit, {
    headers: {
      "Content-Type": imagem.mime,
      "Content-Length": String(corpo.length),
      "Cache-Control": CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  })
}
