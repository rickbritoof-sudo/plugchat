// Primitivas de segurança do Plugchat: cifra dos tokens, senhas, assinaturas HMAC e
// conferência da assinatura dos webhooks da Meta. Depende apenas de node:crypto.

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto"
import { promisify } from "node:util"

const derive = promisify(scrypt) as (password: string, salt: Buffer, size: number) => Promise<Buffer>

const CIPHER = "aes-256-gcm"
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
const SALT_BYTES = 16
const HASH_BYTES = 64
const PASSWORD_SCHEME = "scrypt"
const SIGNATURE_CONTEXT = "cmp"

function keyFromBase64(material: string): Buffer {
  const key = Buffer.from(material, "base64")
  if (key.byteLength !== KEY_BYTES) {
    throw new Error("TOKEN_ENC_KEY must be 32 bytes in base64")
  }
  return key
}

function toBase64Url(value: Buffer): string {
  return value.toString("base64url")
}

function hmacSha256(secret: string, data: string): Buffer {
  return createHmac("sha256", secret).update(data).digest()
}

/** Devolve iv(12) | tag(16) | texto cifrado, tudo em um único Buffer. */
export function encrypt(plain: string, keyB64: string): Buffer {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(CIPHER, keyFromBase64(keyB64), iv)
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body])
}

export function decrypt(blob: Uint8Array, keyB64: string): string {
  const data = Buffer.from(blob)
  const decipher = createDecipheriv(CIPHER, keyFromBase64(keyB64), data.subarray(0, IV_BYTES))
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
  return Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8")
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const hash = await derive(pw, salt, HASH_BYTES)
  return `${PASSWORD_SCHEME}$${salt.toString("base64")}$${hash.toString("base64")}`
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$")
  if (scheme !== PASSWORD_SCHEME || !salt || !hash) return false
  const expected = Buffer.from(hash, "base64")
  const actual = await derive(pw, Buffer.from(salt, "base64"), expected.byteLength)
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected)
}

/** Compara dois segredos em tempo constante, mesmo que tenham tamanhos diferentes. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string" || b.length === 0) return false
  return timingSafeEqual(hmacSha256(SIGNATURE_CONTEXT, a), hmacSha256(SIGNATURE_CONTEXT, b))
}

/** Token assinado no formato base64url(json).base64url(hmac). */
export function sign(payload: object, secret: string): string {
  const body = toBase64Url(Buffer.from(JSON.stringify(payload), "utf8"))
  return `${body}.${toBase64Url(hmacSha256(secret, body))}`
}

export function verify<T extends { exp: number }>(token: string | undefined, secret: string): T | null {
  if (!token) return null
  const separator = token.indexOf(".")
  if (separator < 1) return null
  const body = token.slice(0, separator)
  const signature = token.slice(separator + 1)
  if (!signature) return null
  const expected = hmacSha256(secret, body)
  const given = Buffer.from(signature, "base64url")
  if (given.byteLength !== expected.byteLength || !timingSafeEqual(given, expected)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T
    return typeof payload.exp === "number" && payload.exp > Date.now() ? payload : null
  } catch {
    return null
  }
}

/** X-Hub-Signature-256 da Meta: HMAC-SHA256 do corpo cru com o segredo do app. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false
  const expected = hmacSha256(appSecret, rawBody)
  const given = Buffer.from(header.slice("sha256=".length), "hex")
  return given.byteLength === expected.byteLength && timingSafeEqual(given, expected)
}
