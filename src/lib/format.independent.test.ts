import { describe, expect, it } from "vitest"
import { daysLeft, num, scopeText, timeAgo, windowLeft } from "./format"
import { getMessages } from "./i18n"

const now = new Date("2026-12-05T12:00:00.000Z")

describe("timeAgo", () => {
  it("shows a dash when there is no date", () => {
    expect(timeAgo(null, "en", now)).toBe("-")
    expect(timeAgo(undefined, "en", now)).toBe("-")
  })

  it("uses the locale text for the last minute", () => {
    expect(timeAgo(new Date(now.getTime() - 30_000), "en", now)).toBe(getMessages("en").common.justNow)
  })

  it("counts minutes, hours and days", () => {
    expect(timeAgo(new Date(now.getTime() - 5 * 60_000), "en", now)).toBe("5 minutes ago")
    expect(timeAgo(new Date(now.getTime() - 3 * 3_600_000), "en", now)).toBe("3 hours ago")
    expect(timeAgo(new Date(now.getTime() - 2 * 86_400_000), "en", now)).toBe("2 days ago")
  })

  it("rounds the way Intl does, including the future", () => {
    expect(timeAgo(new Date(now.getTime() + 90_000), "en", now)).toBe("in 2 minutes")
  })

  it("shows a date after 30 days", () => {
    expect(timeAgo(new Date("2020-01-15T12:00:00.000Z"), "en", now)).toBe("Jan 15, 2020")
  })

  it("accepts an ISO string", () => {
    expect(timeAgo(new Date(now.getTime() - 60_000).toISOString(), "en", now)).toBe("1 minute ago")
  })
})

describe("numbers and deadlines", () => {
  it("uses the language separators", () => {
    expect(num(1_234_567, "en")).toBe("1,234,567")
    expect(num(1_234_567, "pt")).toBe("1.234.567")
  })

  it("rounds days up, because a partial day still counts", () => {
    expect(daysLeft(new Date(now.getTime() + 2.1 * 86_400_000), now)).toBe(3)
    expect(daysLeft(new Date(now.getTime() - 86_400_000), now)).toBe(-1)
  })
})

describe("Instagram 24 h window", () => {
  it("is closed without an inbound message", () => {
    expect(windowLeft(null, now)).toBeNull()
  })

  it("counts the whole hours left", () => {
    expect(windowLeft(new Date(now.getTime() - 1 * 3_600_000), now)).toBe(23)
    expect(windowLeft(new Date(now.getTime() - 23.5 * 3_600_000), now)).toBe(0)
  })

  it("is null after 24 hours", () => {
    expect(windowLeft(new Date(now.getTime() - 25 * 3_600_000), now)).toBeNull()
  })
})

describe("post scope text", () => {
  it("uses the singular for one post and the plural for the rest", () => {
    const text = getMessages("en").common
    expect(scopeText("specific", ["a"], "en")).toBe(text.scopeOnePost)
    expect(scopeText("specific", ["a", "b", "c"], "en")).toContain("3")
    expect(scopeText("specific", null, "en")).toContain("0")
  })

  it("distinguishes the next post from any post", () => {
    const text = getMessages("en").common
    expect(scopeText("next", null, "en")).toBe(text.scopeNext)
    expect(scopeText(null, null, "en")).toBe(text.scopeAny)
  })
})
