import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { openDb, type Db } from "./db"
import { fbApp, getSetting, igApp, saveFbApp, saveIgApp, saveThreadsApp, secrets, setSetting, threadsApp } from "./config"

const ENV_KEYS = [
  "IG_APP_ID",
  "IG_APP_SECRET",
  "IG_LOGIN_CONFIG_ID",
  "FB_APP_ID",
  "FB_APP_SECRET",
  "FB_LOGIN_CONFIG_ID",
  "THREADS_APP_ID",
  "THREADS_APP_SECRET",
  "SESSION_SECRET",
  "TOKEN_ENC_KEY",
  "WEBHOOK_VERIFY_TOKEN",
] as const

const originalEnv = new Map<string, string | undefined>()
let db: Db

beforeAll(async () => {
  for (const key of ENV_KEYS) {
    originalEnv.set(key, process.env[key])
    delete process.env[key]
  }
  db = await openDb({ pgliteDir: "memory://", url: "" })
  ;(globalThis as unknown as { __db?: Promise<Db> }).__db = Promise.resolve(db)
})

afterAll(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  delete (globalThis as unknown as { __db?: Promise<Db> }).__db
})

describe("generated secrets", () => {
  it("creates the webhook verify token with the plugchat prefix and keeps it stable", async () => {
    const first = await secrets.webhookVerify()
    const second = await secrets.webhookVerify()
    expect(first).toMatch(/^plugchat-[0-9a-f]{24}$/)
    expect(second).toBe(first)
    expect((await getSetting("secret_webhook_verify"))?.value).toBe(first)
  })

  it("creates a 32-byte token encryption key", async () => {
    const material = await secrets.tokenEncKey()
    expect(Buffer.from(material, "base64")).toHaveLength(32)
  })

  it("prefers the environment variable when it exists", async () => {
    process.env.WEBHOOK_VERIFY_TOKEN = "  do-painel  "
    expect(await secrets.webhookVerify()).toBe("do-painel")
    delete process.env.WEBHOOK_VERIFY_TOKEN
  })
})

describe("app settings", () => {
  it("stores, reads and updates a value", async () => {
    expect(await getSetting("exemplo")).toBeNull()
    await setSetting("exemplo", "primeiro")
    expect((await getSetting("exemplo"))?.value).toBe("primeiro")
    await setSetting("exemplo", "segundo")
    expect((await getSetting("exemplo"))?.value).toBe("segundo")
  })
})

describe("Instagram app", () => {
  it("returns null while nothing was configured", async () => {
    expect(await igApp()).toBeNull()
  })

  it("saves the secret encrypted and reads it back", async () => {
    await saveIgApp("123456", "segredo-da-instagram", "config-1")
    const app = await igApp()
    expect(app).toMatchObject({ appId: "123456", appSecret: "segredo-da-instagram", configId: "config-1", source: "panel" })
    expect((await getSetting("ig_app_secret_enc"))?.value).not.toContain("segredo-da-instagram")
  })

  it("updates the configuration id without losing the secret", async () => {
    await saveIgApp("123456", "segredo-da-instagram", "config-2")
    expect((await igApp())?.configId).toBe("config-2")
  })

  it("uses the environment first when both values are present", async () => {
    process.env.IG_APP_ID = "999"
    process.env.IG_APP_SECRET = "do-ambiente"
    const app = await igApp()
    expect(app).toMatchObject({ appId: "999", appSecret: "do-ambiente", source: "env" })
    delete process.env.IG_APP_ID
    delete process.env.IG_APP_SECRET
  })
})

describe("Facebook and Threads apps", () => {
  it("round-trips the Facebook app", async () => {
    expect(await fbApp()).toBeNull()
    await saveFbApp("fb-id", "fb-secret", "fb-config")
    expect(await fbApp()).toMatchObject({ appId: "fb-id", appSecret: "fb-secret", configId: "fb-config", source: "panel" })
  })

  it("round-trips the Threads app without a configuration id", async () => {
    expect(await threadsApp()).toBeNull()
    await saveThreadsApp("th-id", "th-secret")
    expect(await threadsApp()).toEqual({ appId: "th-id", appSecret: "th-secret", source: "panel" })
  })
})
