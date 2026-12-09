import { describe, expect, it } from "vitest"
import { expiringMediaHost, isManagedMedia, mediaHost } from "./post-upload"

describe("media links", () => {
  it("names the host of a refused expiring link, subdomain included", () => {
    expect(expiringMediaHost("https://muse.ai/files/1/2/slide-1.jpg")).toBe("muse.ai")
    expect(expiringMediaHost("https://cdn.muse.ai/files/1/slide-1.jpg")).toBe("muse.ai")
    expect(expiringMediaHost("https://notmuse.ai/files/slide-1.jpg")).toBeNull()
    expect(expiringMediaHost("https://example.com/photo.jpg")).toBeNull()
    expect(expiringMediaHost("not a url")).toBeNull()
  })

  it("tells our own media apart from a third-party link", () => {
    expect(isManagedMedia("/api/post-media?accountId=a&postId=b&item=0&file=c.jpg")).toBe(true)
    expect(isManagedMedia("https://zky1ohmksrpwc4ap.private.blob.vercel-storage.com/post-media/6ea5e6cc-5406-480c-9195-ba512aa80a3a.jpg")).toBe(true)
    expect(isManagedMedia("https://example.com/photo.jpg")).toBe(false)
  })

  it("shows a host without the www and never throws on a bad link", () => {
    expect(mediaHost("https://www.example.com/photo.jpg")).toBe("example.com")
    expect(mediaHost("nonsense")).toBe("nonsense")
  })
})
