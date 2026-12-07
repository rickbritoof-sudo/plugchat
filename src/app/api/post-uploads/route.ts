import { handleUploadPresigned } from "@vercel/blob/client"
import { NextResponse } from "next/server"
import { getDb } from "@/server/db"
import { signPostUpload } from "@/server/post-uploads"
import { requireUser } from "@/server/session"

const HEADERS = { "Cache-Control": "private, no-store" }

export async function POST(request: Request) {
  const user = await requireUser()
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new NextResponse(null, { status: 415, headers: HEADERS })
  }
  const body = await request.json().catch(() => null)
  const payload = body?.payload
  if (body?.type !== "blob.generate-presigned-url" || typeof payload?.pathname !== "string" ||
    typeof payload.clientPayload !== "string" || typeof payload.multipart !== "boolean" || payload.clientPayload.length !== 73) {
    return new NextResponse(null, { status: 400, headers: HEADERS })
  }
  const [accountId, uploadId] = payload.clientPayload.split(":")
  try {
    const db = await getDb()
    const signed = await signPostUpload(db, { userId: user.id, keyId: null, keyName: "panel" }, accountId, uploadId ?? "", payload.pathname)
    if (!signed) return new NextResponse(null, { status: 404, headers: HEADERS })
    const result = await handleUploadPresigned({ body, request, getSignedToken: async () => signed })
    return NextResponse.json(result, { headers: HEADERS })
  } catch {
    return new NextResponse(null, { status: 502, headers: HEADERS })
  }
}
