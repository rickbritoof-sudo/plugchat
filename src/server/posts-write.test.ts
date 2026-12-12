import { describe, expect, it } from "vitest"
import { validatePost } from "./posts-write"

// The studio saves a text piece with `mediaUrls: []`. An empty list is not a missing link:
// the piece has no photo at all, and the "exactly one" rule only speaks about posts that carry one.
describe("validatePost, text posts and their empty media list", () => {
  it("takes a Threads text post with an empty media list", () => {
    const v = validatePost({ type: "text", caption: "Pão quente às 6h.", mediaUrls: [] }, new Date(), "threads")
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.value.mediaUrls).toEqual([])
  })

  it("takes a Facebook Page text post with an empty media list", () => {
    const v = validatePost({ type: "text", caption: "Pão quente às 6h.", mediaUrls: [] }, new Date(), "facebook")
    expect(v.ok).toBe(true)
  })

  it("still refuses a text post that carries a link", () => {
    const v = validatePost({ type: "text", caption: "Pão quente.", mediaUrls: ["https://exemplo.test/pao.jpg"] }, new Date(), "threads")
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.message).toBe("a text post has no media")
  })

  it("still refuses an image post with no link", () => {
    const v = validatePost({ type: "image", caption: "Pão quente.", mediaUrls: [] }, new Date(), "threads")
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.message).toContain("mediaUrls is required")
  })

  it("still refuses an image post with two links", () => {
    const v = validatePost(
      { type: "image", caption: "Pão quente.", mediaUrls: ["https://exemplo.test/a.jpg", "https://exemplo.test/b.jpg"] },
      new Date(),
      "instagram",
    )
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.message).toBe("a image has exactly one media link")
  })
})
