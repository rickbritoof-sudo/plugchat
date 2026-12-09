import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { del, head, issueSignedToken } from "@vercel/blob"
import { openDb, type Db } from "./db"
import { activityRead } from "./coordinator-crm"
import { beginPostUpload, claimPostUpload, cleanupAbandonedPostUploads, discardPostUpload, editUploadedDraft, finishPostCarousel, finishPostUpload, signPostUpload } from "./post-uploads"
import { approvePost, createDraft } from "./posts-write"
import { getPost } from "./social-posts"
import { MEDIA_PUBLISH_TTL, signPostMedia } from "./post-media"
import { publishNow } from "./posts-publish"
import { encrypt } from "./crypto"
import { setSwitch } from "./switches"
import type { InstagramPublisher } from "./instagram-publish"

vi.mock("@vercel/blob", async (original) => ({
  ...await original<typeof import("@vercel/blob")>(),
  head: vi.fn(),
  del: vi.fn(),
  issueSignedToken: vi.fn(async () => ({ delegationToken: "delegation-fixture", clientSigningToken: "signing-fixture" })),
  presignUrl: vi.fn(async (_token, { pathname }: { pathname: string }) => ({
    presignedUrl: `https://test.private.blob.vercel-storage.com/${pathname}?vercel-blob-signature=mock`,
  })),
}))
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64")
const blobUrl = (pathname: string) => new URL(pathname, "https://test.private.blob.vercel-storage.com").href
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjMzLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAAAAEQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAgACADASIAAhEAAxEA/9oADAMBAAIRAxEAPwC/gIgAAAAAD//Z", "base64")
// Four seconds of black video encoded with H.264. Exercises the actual metadata reader.
const video = readFileSync(new URL("./fixtures/post-upload.mp4", import.meta.url))
let db: Db
let account: string
let other: string
let actor: { userId: string; keyId: null; keyName: string }

beforeEach(async () => {
  vi.clearAllMocks()
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "")
  vi.stubEnv("BLOB_STORE_ID", "store_test")
  vi.stubEnv("BLOB_WEBHOOK_PUBLIC_KEY", "test-configured")
  db = await openDb({ pgliteDir: "memory://", url: "" })
  const [user] = await db.query<{ id: string }>("insert into users (email, password_hash) values ('posts@example.com', 'x') returning id")
  actor = { userId: user.id, keyId: null, keyName: "panel" }
  const insert = async (id: string, platform: string) => {
    const [row] = await db.query<{ id: string }>(
      "insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, platform, token_expires_at) values ($1, $2, $2, $3, $4, now() + interval '60 days') returning id",
      [user.id, id, Buffer.from("token"), platform],
    )
    return row.id
  }
  account = await insert("first", "threads")
  other = await insert("second", "instagram_fb")
}, 30_000)

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

async function startPng() {
  const ticket = await beginPostUpload(db, actor, account, "photo.png", "image", png.byteLength)
  if (!ticket.ok) throw new Error(ticket.code)
  vi.mocked(head).mockResolvedValue({
    size: png.byteLength, pathname: ticket.pathname, url: blobUrl(ticket.pathname), downloadUrl: blobUrl(ticket.pathname), uploadedAt: new Date(),
    contentType: "image/png", contentDisposition: "inline", cacheControl: "", etag: "test",
  })
  return ticket
}

async function uploadFixtures(inputs: { name: string; type: string; data: Buffer; accountId?: string }[]) {
  const stored = new Map<string, { data: Buffer; url: string; contentType: string }>()
  const ids = []
  const urls = []
  for (const file of inputs) {
    const ticket = await beginPostUpload(db, actor, file.accountId ?? other, file.name, file.type, file.data.byteLength)
    if (!ticket.ok) throw new Error(ticket.code)
    const url = blobUrl(ticket.pathname)
    stored.set(ticket.pathname, { data: file.data, url, contentType: ticket.contentType })
    ids.push(ticket.id)
    urls.push(url)
  }
  vi.mocked(head).mockImplementation(async (pathname) => {
    const file = stored.get(pathname)
    if (!file) throw new Error("unexpected object")
    return { ...file, size: file.data.byteLength, pathname, downloadUrl: file.url, uploadedAt: new Date(), contentDisposition: "inline", cacheControl: "", etag: "fixture" }
  })
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    const file = stored.get(new URL(url).pathname.slice(1))
    if (!file) throw new Error("unexpected object")
    const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(options?.headers).get("Range") ?? "")
    if (!range) return new Response(new Uint8Array(file.data), { headers: { "Content-Length": String(file.data.byteLength) } })
    const data = file.data.subarray(Number(range[1]), Number(range[2]) + 1)
    return new Response(new Uint8Array(data), { status: 206, headers: { "Content-Length": String(data.byteLength), "Content-Range": `bytes ${range[1]}-${range[2]}/${file.data.byteLength}` } })
  }))
  return { ids, urls }
}

it("scopes a verified upload, saves exactly one draft and audits it in its own account", async () => {
  const ticket = await startPng()
  vi.stubGlobal("fetch", vi.fn(async () => new Response(png, { headers: { "Content-Length": String(png.byteLength) } })))
  expect(await finishPostUpload(db, actor, other, ticket.id)).toMatchObject({ ok: false, code: "notFound" })
  expect(head).not.toHaveBeenCalled()
  const first = await finishPostUpload(db, actor, account, ticket.id)
  if (!first.ok) throw new Error(first.code)
  expect(await finishPostUpload(db, actor, account, ticket.id)).toEqual(first)
  const post = await getPost(db, actor.userId, account, first.postId)
  expect(post).toMatchObject({ status: "draft", approved_at: null, media_urls: [blobUrl(ticket.pathname)], created_by: "panel" })
  const activity = async (id: string) => (await activityRead(db, actor.userId, new URLSearchParams({ accountId: id }))).body
  expect(await activity(account)).toMatchObject({ events: [{ type: "post.upload", postId: first.postId, source: "panel" }] })
  expect(await activity(other)).toMatchObject({ events: [] })

  const fields = { caption: "Minha legenda", hashtags: "#foto", firstComment: "Meu comentário" }
  expect(await editUploadedDraft(db, actor, account, first.postId, "image", fields)).toMatchObject({ ok: true })
  expect(await getPost(db, actor.userId, account, first.postId)).toMatchObject({ caption: fields.caption, first_comment: fields.firstComment })
  expect(await approvePost(db, actor, account, first.postId, post!.updated_at.getTime())).toMatchObject({ ok: false, status: 409 })
  expect(await approvePost(db, actor, account, first.postId)).toMatchObject({ ok: true })
  expect(await editUploadedDraft(db, actor, account, first.postId, "image", fields)).toMatchObject({ ok: false })
})

it("claims a stored upload for the composer without creating a post", async () => {
  const { ids, urls } = await uploadFixtures([{ name: "cover.jpg", type: "image", data: jpeg }])
  expect(await claimPostUpload(db, actor, other, ids[0])).toEqual({ ok: true, url: urls[0], type: "image" })
  expect(await db.query("select id from social_posts")).toEqual([])
  expect(await claimPostUpload(db, actor, other, ids[0])).toMatchObject({ ok: false, code: "used" })
  const [row] = await db.query<{ finalized_at: Date | null; post_id: string | null }>(
    "select finalized_at, post_id from post_uploads where id = $1", [ids[0]],
  )
  expect(row.finalized_at).not.toBeNull()
  expect(row.post_id).toBeNull()
})

it("removes a claimed file no post points to and keeps the one a post uses", async () => {
  const { ids, urls } = await uploadFixtures([
    { name: "used.jpg", type: "image", data: jpeg },
    { name: "unused.jpg", type: "image", data: jpeg },
  ])
  expect(await claimPostUpload(db, actor, other, ids[0])).toMatchObject({ ok: true })
  expect(await claimPostUpload(db, actor, other, ids[1])).toMatchObject({ ok: true })
  await db.query(
    `insert into social_posts (user_id, ig_account_id, type, media_urls, caption, hashtags, status, created_by)
     values ($1, $2, 'image', $3::jsonb, 'x', '', 'draft', 'panel')`,
    [actor.userId, other, JSON.stringify([urls[0]])],
  )
  await db.query("update post_uploads set created_at = now() - interval '8 days'")
  await cleanupAbandonedPostUploads(db)
  expect(del).toHaveBeenCalledWith([new URL(urls[1]).pathname.slice(1)])
  expect(await db.query("select id from post_uploads")).toEqual([{ id: ids[0] }])
})

it("deletes the stored file when the owner takes it back out of the composer", async () => {
  const { ids, urls } = await uploadFixtures([
    { name: "backed.jpg", type: "image", data: jpeg },
    { name: "kept.jpg", type: "image", data: jpeg },
  ])
  expect(await claimPostUpload(db, actor, other, ids[0])).toMatchObject({ ok: true })
  expect(await claimPostUpload(db, actor, other, ids[1])).toMatchObject({ ok: true })
  await db.query(
    `insert into social_posts (user_id, ig_account_id, type, media_urls, caption, hashtags, status, created_by)
     values ($1, $2, 'image', $3::jsonb, 'x', '', 'draft', 'panel')`,
    [actor.userId, other, JSON.stringify([urls[0]])],
  )
  // the saved post still needs its file, so only the unused one may leave
  expect(await discardPostUpload(db, actor, other, ids[0])).toMatchObject({ ok: false, code: "used" })
  expect(del).not.toHaveBeenCalled()
  expect(await discardPostUpload(db, actor, other, ids[1])).toEqual({ ok: true })
  expect(del).toHaveBeenCalledWith([new URL(urls[1]).pathname.slice(1)])
  expect(await db.query("select id from post_uploads")).toEqual([{ id: ids[0] }])
  expect(await discardPostUpload(db, actor, other, ids[1])).toMatchObject({ ok: false, code: "notFound" })
})

it("refuses a private file link copied from another account when the post is written", async () => {
  const { ids, urls } = await uploadFixtures([{ name: "mine.jpg", type: "image", data: jpeg }])
  expect(await claimPostUpload(db, actor, other, ids[0])).toMatchObject({ ok: true })
  const draft = { type: "image", mediaUrls: [urls[0]], caption: "x", hashtags: "", firstComment: "" }
  expect(await createDraft(db, actor, other, draft, { createdBy: "panel" })).toMatchObject({ ok: true })

  const [stranger] = await db.query<{ id: string }>("insert into users (email, password_hash) values ('other@example.com', 'x') returning id")
  const stolenPath = "post-media/33333333-3333-4333-8333-333333333333.jpg"
  await db.query(
    "insert into post_uploads (id, user_id, account_id, pathname, post_type, finalized_at) values ('44444444-4444-4444-8444-444444444444', $1, $2, $3, 'image', now())",
    [stranger.id, other, stolenPath],
  )
  const stolen = await createDraft(db, actor, other, { ...draft, mediaUrls: [blobUrl(stolenPath)] }, { createdBy: "panel" })
  expect(stolen).toMatchObject({ ok: false, message: "media 1 is a private file of another account" })
})

it("rejects incompatible or unreadable media and releases abandoned uploads", async () => {
  expect(await beginPostUpload(db, actor, other, "photo.png", "image", png.byteLength)).toMatchObject({ ok: false, code: "format" })
  expect(await beginPostUpload(db, actor, other, "clip.mp4", "reel", 301_000_000)).toMatchObject({ ok: false, code: "size" })
  const ticket = await startPng()
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(png.byteLength), { headers: { "Content-Length": String(png.byteLength) } })))
  expect(await finishPostUpload(db, actor, account, ticket.id)).toMatchObject({ ok: false, code: "unreadable" })
  expect(await db.query("select id from social_posts")).toEqual([])
  await db.query("update post_uploads set created_at = now() - interval '3 days' where id = $1", [ticket.id])
  await cleanupAbandonedPostUploads(db)
  expect(del).toHaveBeenCalledWith([ticket.pathname])
  expect(await db.query("select id from post_uploads")).toEqual([])
})

it("only signs the reserved private upload for the owning account before expiry", async () => {
  const ticket = await startPng()
  expect(await signPostUpload(db, actor, other, ticket.id, ticket.pathname)).toBeNull()
  expect(await signPostUpload(db, actor, account, ticket.id, `${ticket.pathname}.png`)).toBeNull()
  expect(issueSignedToken).not.toHaveBeenCalled()
  expect(await signPostUpload(db, actor, account, ticket.id, ticket.pathname)).toMatchObject({
    urlOptions: { validUntil: ticket.validUntil, allowOverwrite: false, addRandomSuffix: false },
  })
  expect(issueSignedToken).toHaveBeenCalledWith(expect.objectContaining({
    pathname: ticket.pathname, operations: ["put"], allowedContentTypes: ["image/png"], validUntil: ticket.validUntil,
  }))
  await db.query("update post_uploads set created_at = now() - interval '3 hours' where id = $1", [ticket.id])
  expect(await signPostUpload(db, actor, account, ticket.id, ticket.pathname)).toBeNull()
  expect(issueSignedToken).toHaveBeenCalledTimes(1)
})

it("creates two separate drafts even when another file in the selection is invalid", async () => {
  const { ids, urls } = await uploadFixtures([
    { name: "first.jpg", type: "image", data: jpeg },
    { name: "broken.jpg", type: "image", data: Buffer.alloc(jpeg.length) },
    { name: "last.mp4", type: "reel", data: video },
  ])
  const first = await finishPostUpload(db, actor, other, ids[0])
  const broken = await finishPostUpload(db, actor, other, ids[1])
  const last = await finishPostUpload(db, actor, other, ids[2])
  expect(first).toMatchObject({ ok: true })
  expect(broken).toMatchObject({ ok: false, code: "unreadable" })
  expect(last).toMatchObject({ ok: true })
  const drafts = await db.query("select media_urls, status, approved_at from social_posts order by created_at")
  expect(drafts).toEqual([
    { media_urls: [urls[0]], status: "draft", approved_at: null },
    { media_urls: [urls[2]], status: "draft", approved_at: null },
  ])
})

it("keeps a mixed carousel atomic, ordered, scoped to one account and safe to retry", async () => {
  const { ids, urls } = await uploadFixtures([
    { name: "first.jpg", type: "image", data: jpeg },
    { name: "broken.jpg", type: "image", data: Buffer.alloc(jpeg.length) },
    { name: "last.mp4", type: "video", data: video },
    { name: "other.png", type: "image", data: png, accountId: account },
  ])
  expect(await finishPostCarousel(db, actor, other, [ids[0]])).toMatchObject({ ok: false, code: "carouselCount" })
  expect(await finishPostCarousel(db, actor, other, [ids[0], ids[0]])).toMatchObject({ ok: false, code: "carouselCount" })
  expect(await finishPostCarousel(db, actor, other, [ids[0], ids[3]])).toMatchObject({ ok: false, code: "notFound" })
  expect(await finishPostCarousel(db, actor, other, ids.slice(0, 3))).toMatchObject({
    ok: false, issues: [{ id: ids[1], code: "unreadable" }],
  })
  expect(await db.query("select id from social_posts")).toEqual([])

  const selected = [ids[2], ids[0]]
  const [result, retried] = await Promise.all([
    finishPostCarousel(db, actor, other, selected), finishPostCarousel(db, actor, other, selected),
  ])
  if (!result.ok) throw new Error(result.code)
  expect(retried).toEqual(result)
  expect(await finishPostCarousel(db, actor, other, [...selected].reverse())).toMatchObject({ ok: false, code: "used" })
  expect(await finishPostUpload(db, actor, other, selected[0])).toMatchObject({ ok: false, code: "used" })
  expect(await getPost(db, actor.userId, other, result.postId)).toMatchObject({
    type: "carousel", media_urls: [urls[2], urls[0]], status: "draft", approved_at: null,
  })
  const draft = (await getPost(db, actor.userId, other, result.postId))!
  // the same owner may reuse the file in another of their accounts (a destination or a duplicate)
  await expect(signPostMedia(db, actor.userId, { ...draft, ig_account_id: account }, MEDIA_PUBLISH_TTL)).resolves.toEqual(
    [urls[2], urls[0]].map((url) => `${url}?vercel-blob-signature=mock`),
  )
  const [stranger] = await db.query<{ id: string }>("insert into users (email, password_hash) values ('stranger@example.com', 'x') returning id")
  const stolenPath = "post-media/11111111-1111-4111-8111-111111111111.jpg"
  await db.query(
    "insert into post_uploads (id, user_id, account_id, pathname, post_type, finalized_at) values ('22222222-2222-4222-8222-222222222222', $1, $2, $3, 'image', now())",
    [stranger.id, other, stolenPath],
  )
  await expect(signPostMedia(db, actor.userId, { ...draft, media_urls: [blobUrl(stolenPath)] }, MEDIA_PUBLISH_TTL)).rejects.toThrow("private post media is unavailable")
  await expect(signPostMedia(db, actor.userId, draft, MEDIA_PUBLISH_TTL)).resolves.toEqual(
    [urls[2], urls[0]].map((url) => `${url}?vercel-blob-signature=mock`),
  )
  const external = { ...draft, media_urls: ["https://example.com/photo.jpg"] }
  await expect(signPostMedia(db, actor.userId, external, MEDIA_PUBLISH_TTL)).resolves.toBe(external.media_urls)
  expect(await editUploadedDraft(db, actor, other, result.postId, "carousel", { caption: "Dois itens", hashtags: "", firstComment: "" })).toMatchObject({ ok: true })
  expect(await db.query("select id from social_posts")).toEqual([{ id: result.postId }])
})

it("only shares a time-limited URL after approval and both switches, and redacts it from errors", async () => {
  const { ids, urls } = await uploadFixtures([{ name: "cover.jpg", type: "image", data: jpeg }])
  const saved = await finishPostUpload(db, actor, other, ids[0])
  if (!saved.ok) throw new Error(saved.code)
  vi.mocked(issueSignedToken).mockClear()
  const encKey = randomBytes(32).toString("base64")
  await db.query("update ig_accounts set access_token_enc = $2 where id = $1", [other, encrypt("test", encKey)])
  const createContainer = vi.fn(async (_token: string, _user: string, fields: Record<string, string>) => {
    throw new Error(`Meta rejected ${fields.image_url}`)
  })
  const publisher: InstagramPublisher = {
    quota: async () => null,
    createContainer,
    containerStatus: async () => ({ status_code: "FINISHED" }),
    publish: async () => ({ id: "fake" }),
    permalink: async () => null,
    comment: async () => ({ id: "fake" }),
  }
  const send = () => publishNow({ db, encKey, publisherFor: () => publisher }, actor, other, saved.postId)
  expect(await send()).toMatchObject({ status: 422, body: { error: { code: "not_approved" } } })
  await approvePost(db, actor, other, saved.postId)
  expect(await send()).toMatchObject({ status: 422, body: { error: { code: "publishing_disabled" } } })
  expect(issueSignedToken).not.toHaveBeenCalled()
  expect(createContainer).not.toHaveBeenCalled()

  await setSwitch(db, actor, other, "posts", true)
  await setSwitch(db, actor, other, "publishing", true)
  const result = await send()
  expect(createContainer).toHaveBeenCalledWith("test", expect.any(String), expect.objectContaining({
    image_url: `${urls[0]}?vercel-blob-signature=mock`,
  }))
  expect(result).toMatchObject({ status: 502, body: { error: { code: "meta_error" } } })
  expect(JSON.stringify(result)).not.toContain("signature=mock")
  const post = await getPost(db, actor.userId, other, saved.postId)
  expect(post?.media_urls).toEqual([urls[0]])
  expect(post?.error).not.toContain("signature=mock")
})
