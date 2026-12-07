import { NextResponse } from "next/server"
import { privatePostMediaPath } from "@/lib/post-upload"
import { getDb } from "@/server/db"
import { MEDIA_PREVIEW_TTL, signPostMedia } from "@/server/post-media"
import { requireUser } from "@/server/session"
import { getPost } from "@/server/social-posts"

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }

export async function GET(request: Request) {
  const user = await requireUser()
  const { searchParams } = new URL(request.url)
  const accountId = searchParams.get("accountId") ?? ""
  const postId = searchParams.get("postId") ?? ""
  const item = searchParams.get("item") ?? ""
  const notFound = () => new NextResponse(null, { status: 404, headers: HEADERS })
  if (!UUID.test(accountId) || !UUID.test(postId) || !/^\d{1,2}$/.test(item)) return notFound()
  const db = await getDb()
  const post = await getPost(db, user.id, accountId, postId)
  const media = post?.media_urls[Number(item)]
  if (!post || !media || !privatePostMediaPath(media)) return notFound()
  try {
    const [signed] = await signPostMedia(db, user.id, { ...post, media_urls: [media] }, MEDIA_PREVIEW_TTL)
    return NextResponse.redirect(signed, { status: 307, headers: HEADERS })
  } catch {
    return new NextResponse(null, { status: 502, headers: HEADERS })
  }
}
