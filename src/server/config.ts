// Segredos e credenciais dos apps da Meta. Cada valor vem primeiro da variável de
// ambiente e, se ela não existir, do banco. Assim uma instalação nova funciona sem
// configurar nada na Vercel: os segredos são gerados na primeira vez e o app da
// Instagram é cadastrado pelo próprio painel, em Conectar suas contas.

import { randomBytes } from "node:crypto"
import { getDb } from "./db"
import { decrypt, encrypt } from "./crypto"

const globals = globalThis as unknown as { __cfg?: Map<string, Promise<string>> }
const created = (globals.__cfg ??= new Map<string, Promise<string>>())

/** Lê um segredo de app_settings ou cria. Duas chamadas simultâneas recebem o mesmo valor. */
function storedSecret(key: string, make: () => string): Promise<string> {
  const running = created.get(key)
  if (running) return running

  const task = (async () => {
    const db = await getDb()
    await db.query(`insert into app_settings (key, value) values ($1, $2) on conflict (key) do nothing`, [key, make()])
    const [row] = await db.query<{ value: string }>(`select value from app_settings where key = $1`, [key])
    return row.value
  })().catch((error) => {
    created.delete(key)
    throw error
  })

  created.set(key, task)
  return task
}

export const secrets = {
  /** Assina o cookie de sessão e o state do OAuth. */
  session: async () => process.env.SESSION_SECRET || storedSecret("secret_session", () => randomBytes(32).toString("base64url")),
  /** Cifra os tokens da Instagram guardados no banco: 32 bytes em base64. */
  tokenEncKey: async () => process.env.TOKEN_ENC_KEY || storedSecret("secret_token_key", () => randomBytes(32).toString("base64")),
  /** O que vai no campo Verify token do webhook, na Meta. */
  webhookVerify: async () =>
    process.env.WEBHOOK_VERIFY_TOKEN?.trim() ||
    storedSecret("secret_webhook_verify", () => `plugchat-${randomBytes(12).toString("hex")}`),
}

type MetaApp = { appId: string; appSecret: string; configId?: string; source: "env" | "panel" }

export type IgAppConfig = MetaApp
export type FbAppConfig = MetaApp
export type ThreadsAppConfig = { appId: string; appSecret: string; source: "env" | "panel" }

type Provider = {
  idEnv: string
  secretEnv: string
  configEnv?: string
  idKey: string
  secretKey: string
  configKey?: string
}

const INSTAGRAM: Provider = {
  idEnv: "IG_APP_ID",
  secretEnv: "IG_APP_SECRET",
  configEnv: "IG_LOGIN_CONFIG_ID",
  idKey: "ig_app_id",
  secretKey: "ig_app_secret_enc",
  configKey: "ig_login_config_id",
}

const FACEBOOK: Provider = {
  idEnv: "FB_APP_ID",
  secretEnv: "FB_APP_SECRET",
  configEnv: "FB_LOGIN_CONFIG_ID",
  idKey: "fb_app_id",
  secretKey: "fb_app_secret_enc",
  configKey: "fb_login_config_id",
}

const THREADS: Provider = {
  idEnv: "THREADS_APP_ID",
  secretEnv: "THREADS_APP_SECRET",
  idKey: "threads_app_id",
  secretKey: "threads_app_secret_enc",
}

function fromEnvironment(provider: Provider): MetaApp | null {
  const appId = process.env[provider.idEnv]?.trim()
  const appSecret = process.env[provider.secretEnv]?.trim()
  if (!appId || !appSecret) return null
  return {
    appId,
    appSecret,
    configId: provider.configEnv ? process.env[provider.configEnv]?.trim() || undefined : undefined,
    source: "env",
  }
}

async function readProvider(provider: Provider): Promise<MetaApp | null> {
  const fromEnv = fromEnvironment(provider)
  if (fromEnv) return fromEnv

  const db = await getDb()
  const keys = [provider.idKey, provider.secretKey, ...(provider.configKey ? [provider.configKey] : [])]
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ")
  const rows = await db.query<{ key: string; value: string }>(
    `select key, value from app_settings where key in (${placeholders})`,
    keys,
  )
  const values = new Map(rows.map((row) => [row.key, row.value]))

  const appId = values.get(provider.idKey)
  const sealedSecret = values.get(provider.secretKey)
  if (!appId || !sealedSecret) return null

  return {
    appId,
    appSecret: decrypt(Buffer.from(sealedSecret, "base64"), await secrets.tokenEncKey()),
    configId: provider.configKey ? values.get(provider.configKey) || undefined : undefined,
    source: "panel",
  }
}

async function writeProvider(provider: Provider, appId: string, appSecret: string, configId?: string) {
  const db = await getDb()
  const sealedSecret = encrypt(appSecret, await secrets.tokenEncKey()).toString("base64")
  const entries: [string, string][] = [
    [provider.idKey, appId],
    [provider.secretKey, sealedSecret],
  ]
  if (provider.configKey) entries.push([provider.configKey, configId ?? ""])

  await db.tx(async (tx) => {
    for (const [key, value] of entries) {
      await tx.query(
        `insert into app_settings (key, value) values ($1, $2)
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [key, value],
      )
    }
  })
}

/**
 * configId é a configuração do Facebook Login for Business. Apps criados recentemente
 * só têm o login unificado, que precisa dela; sem ela, usa-se o login clássico da Instagram.
 */
export async function igApp(): Promise<IgAppConfig | null> {
  return readProvider(INSTAGRAM)
}

export async function saveIgApp(appId: string, appSecret: string, configId = "") {
  await writeProvider(INSTAGRAM, appId, appSecret, configId)
}

/**
 * App da Meta para as páginas do Facebook (Facebook Login + Messenger). É o ID e o
 * segredo do próprio app da Meta, em App settings > Basic, que não são os da Instagram.
 */
export async function fbApp(): Promise<FbAppConfig | null> {
  return readProvider(FACEBOOK)
}

export async function saveFbApp(appId: string, appSecret: string, configId: string) {
  await writeProvider(FACEBOOK, appId, appSecret, configId)
}

/**
 * App do Threads (Meta app > Use cases > Threads API > Settings). Não é o app da Meta
 * usado para Facebook e Instagram.
 */
export async function threadsApp(): Promise<ThreadsAppConfig | null> {
  const app = await readProvider(THREADS)
  return app ? { appId: app.appId, appSecret: app.appSecret, source: app.source } : null
}

export async function saveThreadsApp(appId: string, appSecret: string) {
  await writeProvider(THREADS, appId, appSecret)
}

export async function getSetting(key: string): Promise<{ value: string; updated_at: Date } | null> {
  const [row] = await (await getDb()).query<{ value: string; updated_at: Date }>(
    `select value, updated_at from app_settings where key = $1`,
    [key],
  )
  return row ?? null
}

export async function setSetting(key: string, value: string) {
  await (await getDb()).query(
    `insert into app_settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value],
  )
}
