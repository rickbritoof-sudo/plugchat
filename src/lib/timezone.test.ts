import { describe, expect, it } from "vitest"
import { monthStartUtc, zoneDayKey, zoneInputValue, zoneOffsetLabel, zoneParts, zonedToUtc } from "./timezone"

describe("timezone", () => {
  it("reads the wall clock in the given zone", () => {
    const at = new Date("2026-12-10T18:00:00Z")
    expect(zoneParts(at, "America/Sao_Paulo")).toEqual({ year: 2026, month: 12, day: 10, hour: 15, minute: 0 })
    expect(zoneDayKey(at, "America/Sao_Paulo")).toBe("2026-12-10")
    expect(zoneInputValue(at, "America/Sao_Paulo")).toBe("2026-12-10T15:00")
  })

  it("turns a typed wall clock into the right instant", () => {
    expect(zonedToUtc("2026-12-10T15:00", "America/Sao_Paulo")?.toISOString()).toBe("2026-12-10T18:00:00.000Z")
    expect(zonedToUtc("2026-07-01T15:00", "Europe/Madrid")?.toISOString()).toBe("2026-07-01T13:00:00.000Z")
    expect(zonedToUtc("2026-01-15T09:30", "America/New_York")?.toISOString()).toBe("2026-01-15T14:30:00.000Z")
  })

  it("accepts seconds and spaces, refuses anything else", () => {
    expect(zonedToUtc("2026-12-10 15:00:00", "UTC")?.toISOString()).toBe("2026-12-10T15:00:00.000Z")
    expect(zonedToUtc("10/12/2026 15:00", "UTC")).toBeNull()
    expect(zonedToUtc("2026-13-10T15:00", "UTC")).toBeNull()
    expect(zonedToUtc("2026-12-10T25:00", "UTC")).toBeNull()
  })

  it("finds the first instant of a month and the short offset", () => {
    expect(monthStartUtc("2026-12", "America/Sao_Paulo")?.toISOString()).toBe("2026-12-01T03:00:00.000Z")
    expect(monthStartUtc("2026-12-01", "America/Sao_Paulo")).toBeNull()
    expect(zoneOffsetLabel(new Date("2026-12-10T18:00:00Z"), "America/Sao_Paulo")).toBe("GMT-3")
    expect(zoneOffsetLabel(new Date("2026-07-01T12:00:00Z"), "Europe/Madrid")).toBe("GMT+2")
  })
})
