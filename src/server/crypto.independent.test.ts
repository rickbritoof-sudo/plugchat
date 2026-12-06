import { createHmac, randomBytes } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  decrypt,
  encrypt,
  hashPassword,
  safeEqual,
  sign,
  verify,
  verifyMetaSignature,
  verifyPassword,
} from "./crypto"

const key = randomBytes(32).toString("base64")

describe("token encryption", () => {
  it("returns the original text after a round trip", () => {
    const secret = "EAAB-token-de-instagram-123"
    expect(decrypt(encrypt(secret, key), key)).toBe(secret)
  })

  it("uses a fresh IV, so the same text never produces the same bytes", () => {
    expect(encrypt("igual", key).equals(encrypt("igual", key))).toBe(false)
  })

  it("rejects a different key", () => {
    const blob = encrypt("segredo", key)
    const other = randomBytes(32).toString("base64")
    expect(() => decrypt(blob, other)).toThrow()
  })

  it("rejects a tampered blob", () => {
    const blob = encrypt("segredo", key)
    blob[blob.length - 1] ^= 0xff
    expect(() => decrypt(blob, key)).toThrow()
  })

  it("rejects a key that is not 32 bytes", () => {
    expect(() => encrypt("x", randomBytes(16).toString("base64"))).toThrow(/32 bytes/)
  })
})

describe("passwords", () => {
  it("accepts the right password and rejects the wrong one", async () => {
    const stored = await hashPassword("minha-senha")
    expect(await verifyPassword("minha-senha", stored)).toBe(true)
    expect(await verifyPassword("outra-senha", stored)).toBe(false)
  })

  it("salts every hash, so two equal passwords look different", async () => {
    expect(await hashPassword("abc")).not.toBe(await hashPassword("abc"))
  })

  it("rejects a malformed stored hash without throwing", async () => {
    for (const broken of ["", "abc", "bcrypt$x$y", "scrypt$$", "scrypt$sem-hash"]) {
      expect(await verifyPassword("qualquer", broken)).toBe(false)
    }
  })
})

describe("constant-time comparison", () => {
  it("compares only real strings", () => {
    expect(safeEqual("Bearer abc", "Bearer abc")).toBe(true)
    expect(safeEqual("Bearer abc", "Bearer abd")).toBe(false)
    expect(safeEqual(null, "x")).toBe(false)
    expect(safeEqual(undefined, "x")).toBe(false)
    expect(safeEqual("x", "")).toBe(false)
    expect(safeEqual("", "")).toBe(false)
  })
})

describe("signed tokens", () => {
  it("accepts a valid token and rejects any change", () => {
    const token = sign({ typ: "s", uid: "u1", exp: Date.now() + 60_000 }, "segredo")
    expect(verify<{ typ: string; uid: string; exp: number }>(token, "segredo")).toMatchObject({ typ: "s", uid: "u1" })
    expect(verify(token, "outro-segredo")).toBeNull()

    const [body, mac] = token.split(".")
    const position = 10
    const replacement = mac[position] === "A" ? "B" : "A"
    const tampered = mac.slice(0, position) + replacement + mac.slice(position + 1)
    expect(verify(`${body}.${tampered}`, "segredo")).toBeNull()
    expect(verify(`${body}.AAAA`, "segredo")).toBeNull()
  })

  it("rejects an expired token and anything without a dot", () => {
    expect(verify(sign({ exp: Date.now() - 1 }, "segredo"), "segredo")).toBeNull()
    for (const broken of [undefined, "", "sem-ponto", ".mac"]) {
      expect(verify(broken, "segredo")).toBeNull()
    }
  })

  it("rejects a payload without a numeric exp", () => {
    expect(verify(sign({ typ: "s" }, "segredo"), "segredo")).toBeNull()
  })
})

describe("Meta webhook signature", () => {
  const body = '{"object":"instagram"}'
  const secret = "app-secret"
  const valid = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`

  it("accepts the signature Meta sends", () => {
    expect(verifyMetaSignature(body, valid, secret)).toBe(true)
  })

  it("rejects a wrong secret, a changed body or a missing prefix", () => {
    expect(verifyMetaSignature(body, valid, "outro")).toBe(false)
    expect(verifyMetaSignature(`${body} `, valid, secret)).toBe(false)
    expect(verifyMetaSignature(body, valid.slice(7), secret)).toBe(false)
    expect(verifyMetaSignature(body, null, secret)).toBe(false)
    expect(verifyMetaSignature(body, "sha256=zz", secret)).toBe(false)
  })
})
