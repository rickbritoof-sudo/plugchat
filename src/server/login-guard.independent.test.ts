import { beforeEach, describe, expect, it } from "vitest"
import { openDb, type Db } from "./db"
import { clearAttempts, GLOBAL_PER_HOUR, PER_IP, pruneAttempts, startAttempt } from "./login-guard"

let db: Db

describe("login brake", () => {
  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
  })

  it("lets one IP try 5 times and blocks the 6th", async () => {
    const outcomes: boolean[] = []
    for (let i = 0; i < PER_IP + 1; i++) outcomes.push((await startAttempt(db, "7.7.7.7", "dono@clinica.test")).blocked)
    expect(outcomes).toEqual([false, false, false, false, false, true])
  })

  it("keeps other IPs free while one IP is blocked", async () => {
    for (let i = 0; i < PER_IP + 1; i++) await startAttempt(db, "7.7.7.7", "dono@clinica.test")
    expect((await startAttempt(db, "8.8.8.8", "dono@clinica.test")).blocked).toBe(false)
  })

  it("forgets an IP after a successful login", async () => {
    for (let i = 0; i < PER_IP; i++) await startAttempt(db, "7.7.7.7", "dono@clinica.test")
    await clearAttempts(db, "7.7.7.7")
    expect((await startAttempt(db, "7.7.7.7", "dono@clinica.test")).blocked).toBe(false)
  })

  it("does not let one insisting IP close the login for everyone", async () => {
    for (let i = 0; i < GLOBAL_PER_HOUR * 3; i++) await startAttempt(db, "6.6.6.6", "dono@clinica.test")
    expect((await startAttempt(db, "5.5.5.5", "dono@clinica.test")).blocked).toBe(false)
  })

  it("closes the login when many different IPs try in the same hour", async () => {
    for (let i = 0; i < GLOBAL_PER_HOUR; i++) await startAttempt(db, `10.0.0.${i}`, "dono@clinica.test")
    expect((await startAttempt(db, "4.4.4.4", "dono@clinica.test")).blocked).toBe(true)
  })

  it("counts attempts that arrive at the same time", async () => {
    const attempts = await Promise.all(Array.from({ length: 12 }, () => startAttempt(db, "3.3.3.3", "dono@clinica.test")))
    const allowed = attempts.filter((attempt) => !attempt.blocked).length
    expect(allowed).toBeLessThanOrEqual(PER_IP)
    expect(allowed).toBeLessThan(attempts.length)
  })

  it("drops attempts older than a day", async () => {
    await startAttempt(db, "9.9.9.9", "dono@clinica.test")
    await db.query(`update login_attempts set at = now() - interval '2 days'`)
    await pruneAttempts(db)
    const [row] = await db.query<{ total: number }>(`select count(*)::int as total from login_attempts`)
    expect(row.total).toBe(0)
  })
})
