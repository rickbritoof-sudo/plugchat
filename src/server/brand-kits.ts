// Brand kits: the DNA of one client, the accounts that wear it, and the looks it can take.
// Every query carries the owner's user id, so a kit of another installation is a 404.
// Nothing here generates or publishes: it only holds what the contract will read.

import type { Db } from "./db"
import type { Actor } from "./coordinator-agents"
import type { Local, Proveniencia } from "@/lib/estudio/derivar"
import { marcaView, type BrandKitRow, type Marca, type Cores } from "@/lib/brand-contract"

export type BrandError = { ok: false; status: number; code: string; message: string }

export type BrandKitInput = {
  name?: unknown
  description?: unknown
  website?: unknown
  instagramHandle?: unknown
  language?: unknown
  objective?: unknown
  uniqueValue?: unknown
  products?: unknown
  idealCustomer?: unknown
  painPoints?: unknown
  desires?: unknown
  objections?: unknown
  personality?: unknown
  tone?: unknown
  formality?: unknown
  wordsUse?: unknown
  wordsAvoid?: unknown
  colors?: unknown
  visualStyle?: unknown
  visualDescription?: unknown
  safeZones?: unknown
  designDirectives?: unknown
  sector?: unknown
  logoId?: unknown
  locations?: unknown
  origem?: unknown
}

export type KitView = Marca & { accounts: string[]; created_at: string; updated_at: string; origem: Proveniencia }

const ROW = `id, name, description, website, instagram_handle, language, objective, unique_value,
  products, ideal_customer, pain_points, desires, objections, personality, tone, formality,
  words_use, words_avoid, colors, visual_style, visual_description, reference_images,
  safe_zones, design_directives, sector, logo_id, locations, origem`

const LIMITS = {
  name: 80, description: 1200, website: 300, handle: 60, text: 600, tone: 200,
  visual: 600, words: 400, directive: 160, accountIds: 12,
} as const

const LINGUAGENS = ["pt", "es", "en"] as const
const OBJETIVOS = ["engage", "sell"] as const

const texto = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null
  const t = v.trim().slice(0, max)
  return t || null
}

const listaTexto = (v: unknown, max: number, teto: number): string[] => {
  const bruto = Array.isArray(v) ? v : []
  return bruto
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim().slice(0, max))
    .filter(Boolean)
    .slice(0, teto)
}

const HEX = /^#[0-9a-fA-F]{6}$/

/** Colours are painted, so only hex gets through; a partial palette keeps the defaults. */
function cores(v: unknown): Cores | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const c = v as Record<string, unknown>
  const ler = (chave: string) => (typeof c[chave] === "string" && HEX.test(c[chave] as string) ? (c[chave] as string) : null)
  const primary = ler("primary"), secondary = ler("secondary"), accent = ler("accent")
  if (!primary && !secondary && !accent) return null
  return { primary: primary ?? "#0B1020", secondary: secondary ?? "#3D5BF5", accent: accent ?? "#F58A3C" }
}

/**
 * Safe zones in percent, per format. A value above 35 would leave no room for the photo,
 * so it is refused instead of silently clamped — the owner typed a number they meant.
 * An empty map is a real answer, not a mistake: the dialog sends `{}` when every format is
 * still at zero, and that means "use the contract's default", not "you typed garbage".
 */
function zonas(v: unknown): Record<string, { top: number; bottom: number; left: number; right: number }> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const fonte = v as Record<string, unknown>
  const saida: Record<string, { top: number; bottom: number; left: number; right: number }> = {}
  for (const chave of ["feed", "square", "wide", "story"] as const) {
    const z = fonte[chave]
    if (!z || typeof z !== "object" || Array.isArray(z)) continue
    const l = z as Record<string, unknown>
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : null)
    const top = n(l.top), bottom = n(l.bottom), left = n(l.left), right = n(l.right)
    if ([top, bottom, left, right].some((x) => x !== null && (x < 0 || x > 35))) return null
    saida[chave] = { top: top ?? 0, bottom: bottom ?? 0, left: left ?? 0, right: right ?? 0 }
  }
  return saida
}

function url(v: unknown): string | null {
  const t = texto(v, LIMITS.website)
  if (!t) return null
  try {
    const u = new URL(t)
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, LIMITS.website) : null
  } catch {
    return null
  }
}

/**
 * The labelled addresses. An entry without an address is dropped instead of erroring: the form
 * keeps one blank row ready for the second counter, and a blank row is not a mistake.
 */
function locais(v: unknown): Local[] | null {
  if (v === null || v === undefined) return []
  if (!Array.isArray(v)) return null
  const saida: Local[] = []
  for (const item of v.slice(0, 8)) {
    if (!item || typeof item !== "object") return null
    const l = item as Record<string, unknown>
    const address = texto(l.address, 240)
    if (!address) continue
    saida.push({ label: texto(l.label, 60) ?? "", address })
  }
  return saida
}

const FONTES = ["manual", "arquivo", "ia", "setor", "logo", "heuristica"] as const

/**
 * The provenance map. Only known fields and known sources pass: this jsonb is rendered as a
 * badge, and a value invented by a crafted request would be a lie with a stamp on it.
 */
function proveniencia(v: unknown): Proveniencia | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const fonte = v as Record<string, unknown>
  const saida: Proveniencia = {}
  for (const campo of Object.keys(fonte).slice(0, 32)) {
    const o = fonte[campo]
    if (!o || typeof o !== "object" || Array.isArray(o)) continue
    const reg = o as Record<string, unknown>
    const nome = typeof reg.fonte === "string" && (FONTES as readonly string[]).includes(reg.fonte) ? reg.fonte as typeof FONTES[number] : null
    if (!nome) continue
    const ref = typeof reg.ref === "string" && UUID.test(reg.ref) ? reg.ref : undefined
    const nota = typeof reg.nota === "string" ? reg.nota.trim().slice(0, 120) : undefined
    saida[campo] = { fonte: nome, ...(ref ? { ref } : {}), ...(nota ? { nota } : {}) }
  }
  return saida
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** What the owner may set. Anything not named here is ignored, never written. */
type Campos = Record<string, unknown>

/**
 * camelCase from the page, snake_case in the table. The list is explicit on purpose: a
 * field that is not here cannot be written, so `user_id` or `archived_at` are not reachable
 * by sending extra keys.
 */
const CAMPOS: [keyof BrandKitInput, string, (v: unknown) => unknown][] = [
  ["description", "description", (v) => texto(v, LIMITS.description)],
  ["website", "website", (v) => url(v)],
  ["instagramHandle", "instagram_handle", (v) => texto(v, LIMITS.handle)?.replace(/^@/, "") ?? null],
  ["language", "language", (v) => (typeof v === "string" && (LINGUAGENS as readonly string[]).includes(v) ? v : "pt")],
  ["objective", "objective", (v) => (typeof v === "string" && (OBJETIVOS as readonly string[]).includes(v) ? v : "engage")],
  ["uniqueValue", "unique_value", (v) => texto(v, LIMITS.text)],
  ["products", "products", (v) => texto(v, LIMITS.text)],
  ["idealCustomer", "ideal_customer", (v) => texto(v, LIMITS.text)],
  ["painPoints", "pain_points", (v) => texto(v, LIMITS.text)],
  ["desires", "desires", (v) => texto(v, LIMITS.text)],
  ["objections", "objections", (v) => texto(v, LIMITS.text)],
  ["personality", "personality", (v) => texto(v, LIMITS.text)],
  ["tone", "tone", (v) => texto(v, LIMITS.tone)],
  ["formality", "formality", (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : 3
  }],
  ["wordsUse", "words_use", (v) => texto(v, LIMITS.words)],
  ["wordsAvoid", "words_avoid", (v) => texto(v, LIMITS.words)],
  ["visualStyle", "visual_style", (v) => texto(v, LIMITS.tone)],
  ["visualDescription", "visual_description", (v) => texto(v, LIMITS.visual)],
  ["sector", "sector", (v) => texto(v, LIMITS.tone)],
]

/**
 * Builds the column map. On create every field lands (with its default); on update only the
 * keys the owner actually sent are touched — a tone change must not blank the description.
 */
function campos(input: BrandKitInput, modo: "criar" | "editar"): { ok: true; value: Campos } | BrandError {
  const value: Campos = {}

  if (modo === "criar" || input.name !== undefined) {
    const name = texto(input.name, LIMITS.name)
    if (!name) return { ok: false, status: 400, code: "name_required", message: "name is required" }
    value.name = name
  }

  for (const [chave, coluna, ler] of CAMPOS) {
    if (modo === "editar" && input[chave] === undefined) continue
    value[coluna] = ler(input[chave])
  }

  if (modo === "criar" || input.colors !== undefined) {
    const palette = cores(input.colors)
    if (!palette && input.colors !== undefined) {
      return { ok: false, status: 400, code: "bad_colors", message: "colors must be hex like #0B1020" }
    }
    if (palette) value.colors = palette
  }

  if (modo === "criar" || input.safeZones !== undefined) {
    const safe = zonas(input.safeZones)
    if (!safe && input.safeZones !== undefined) {
      return { ok: false, status: 400, code: "bad_safe_zones", message: "safe zones must be 0 to 35 percent" }
    }
    if (safe) value.safe_zones = safe
  }

  if (input.designDirectives !== undefined) {
    value.design_directives = listaTexto(input.designDirectives, LIMITS.directive, 8)
  }

  if (modo === "criar" || input.locations !== undefined) {
    const enderecos = locais(input.locations)
    if (!enderecos) return { ok: false, status: 400, code: "bad_locations", message: "locations must be a list of { label, address }" }
    value.locations = enderecos
  }

  if (input.origem !== undefined) {
    const origem = proveniencia(input.origem)
    if (!origem) return { ok: false, status: 400, code: "bad_origem", message: "origem must be a map of known sources" }
    value.origem = origem
    // The column says when the automatic pass last had a say. On create, provenance is the
    // fresh result of a pass; on edit it is copied from the stored kit, so it must not move.
    if (modo === "criar" && Object.values(origem).some((o) => o.fonte !== "manual")) {
      value.derived_at = new Date()
    }
  }

  if (input.logoId !== undefined) {
    // `null` clears the logo; a string is checked against the owner below, in `logoDoDono`.
    if (input.logoId === null) value.logo_id = null
    else if (typeof input.logoId === "string" && UUID.test(input.logoId)) value.logo_id = input.logoId
    else return { ok: false, status: 400, code: "bad_logo", message: "logoId must be a logo id or null" }
  }

  return { ok: true, value }
}

/**
 * A logo belongs to the owner who uploaded it. A kit never wears somebody else's file, and a
 * file already worn by another kit of the same owner is not up for grabs either — that would
 * leave two kits pointing at one row and `logoDoKit` answering with whichever came first.
 */
async function logoDoDono(db: Db, actor: Actor, id: string, kitId?: string): Promise<boolean> {
  const [linha] = await db.query<{ id: string }>(
    `select id from brand_logos
      where id = $1 and user_id = $2 and (brand_kit_id is null or brand_kit_id = $3)`,
    [id, actor.userId, kitId ?? null],
  )
  return Boolean(linha)
}

const NOT_FOUND: BrandError = { ok: false, status: 404, code: "not_found", message: "not found" }

export async function listBrandKits(db: Db, actor: Actor): Promise<KitView[]> {
  const kits = await db.query<BrandKitRow & { created_at: Date; updated_at: Date }>(
    `select ${ROW}, created_at, updated_at from brand_kits
     where user_id = $1 and archived_at is null order by updated_at desc limit 50`,
    [actor.userId],
  )
  if (!kits.length) return []
  const links = await db.query<{ brand_kit_id: string; ig_account_id: string }>(
    `select l.brand_kit_id, l.ig_account_id from brand_kit_accounts l
     join brand_kits k on k.id = l.brand_kit_id
     where k.user_id = $1 and k.id = any($2::uuid[])`,
    [actor.userId, kits.map((k) => k.id)],
  )
  return kits.map((k) => ({
    ...marcaView(k),
    accounts: links.filter((l) => l.brand_kit_id === k.id).map((l) => l.ig_account_id),
    origem: proveniencia((k as { origem?: unknown }).origem) ?? {},
    created_at: k.created_at.toISOString(),
    updated_at: k.updated_at.toISOString(),
  }))
}

export async function getBrandKit(db: Db, actor: Actor, id: string): Promise<KitView | null> {
  const [kit] = await db.query<BrandKitRow & { created_at: Date; updated_at: Date }>(
    `select ${ROW}, created_at, updated_at from brand_kits
     where id = $1 and user_id = $2 and archived_at is null`,
    [id, actor.userId],
  )
  if (!kit) return null
  const links = await db.query<{ ig_account_id: string }>(
    `select ig_account_id from brand_kit_accounts where brand_kit_id = $1`, [kit.id],
  )
  return {
    ...marcaView(kit),
    accounts: links.map((l) => l.ig_account_id),
    origem: proveniencia((kit as { origem?: unknown }).origem) ?? {},
    created_at: kit.created_at.toISOString(),
    updated_at: kit.updated_at.toISOString(),
  }
}

export async function createBrandKit(db: Db, actor: Actor, input: BrandKitInput) {
  const parsed = campos(input, "criar")
  if (!parsed.ok) return parsed
  const v = parsed.value
  if (typeof v.logo_id === "string" && !(await logoDoDono(db, actor, v.logo_id))) {
    return { ok: false as const, status: 404, code: "logo_not_found", message: "logo not found" }
  }
  const cols = Object.keys(v)
  const vals = cols.map((c) => v[c])
  try {
    // One transaction: the kit, the files that were waiting for it, and the logo. A half-saved
    // brand is a kit with documents from another client's drawer.
    const id = await db.tx(async (q) => {
      const [kit] = await q.query<{ id: string }>(
        `insert into brand_kits (user_id, ${cols.join(", ")})
         values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) returning id`,
        [actor.userId, ...vals],
      )
      await q.query(
        `update brand_references set brand_kit_id = $1 where user_id = $2 and brand_kit_id is null`,
        [kit.id, actor.userId],
      )
      // Only the logo the owner actually kept is claimed. A file uploaded and then replaced
      // stays orphaned and expires; two logos on one kit would make `logoDoKit` a coin flip.
      if (typeof v.logo_id === "string") {
        await q.query(
          `update brand_logos set brand_kit_id = $1
            where id = $2 and user_id = $3 and brand_kit_id is null`,
          [kit.id, v.logo_id, actor.userId],
        )
      }
      return kit.id
    })
    const view = await getBrandKit(db, actor, id)
    return { ok: true as const, kit: view as KitView }
  } catch (e) {
    // brand_kits_user_name: the owner already has a kit with this name
    if (String((e as Error).message).includes("brand_kits_user_name")) {
      return { ok: false as const, status: 409, code: "duplicate_name", message: "a brand with this name already exists" }
    }
    throw e
  }
}

export async function updateBrandKit(db: Db, actor: Actor, id: string, input: BrandKitInput) {
  const atual = await getBrandKit(db, actor, id)
  if (!atual) return NOT_FOUND
  const parsed = campos(input, "editar")
  if (!parsed.ok) return parsed
  const v = parsed.value
  if (typeof v.logo_id === "string" && !(await logoDoDono(db, actor, v.logo_id, id))) {
    return { ok: false as const, status: 404, code: "logo_not_found", message: "logo not found" }
  }
  if (!Object.keys(v).length) return { ok: true as const, kit: atual }
  const cols = Object.keys(v)
  try {
    await db.tx(async (q) => {
      await q.query(
        `update brand_kits set ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")}
         where id = $1 and user_id = $2`,
        [id, actor.userId, ...cols.map((c) => v[c])],
      )
      // Editing the logo claims the new file for this kit in the same breath as the reference
      // to it. A file that stays unclaimed expires in a week and the kit is left pointing at
      // a row the sweep is about to delete.
      if (typeof v.logo_id === "string") {
        await q.query(
          `update brand_logos set brand_kit_id = $1
            where id = $2 and user_id = $3 and brand_kit_id is null`,
          [id, v.logo_id, actor.userId],
        )
      }
    })
  } catch (e) {
    if (String((e as Error).message).includes("brand_kits_user_name")) {
      return { ok: false as const, status: 409, code: "duplicate_name", message: "a brand with this name already exists" }
    }
    throw e
  }
  return { ok: true as const, kit: (await getBrandKit(db, actor, id)) as KitView }
}

/** Archiving is the delete: old pieces keep pointing at the kit they were made with. */
export async function archiveBrandKit(db: Db, actor: Actor, id: string) {
  const linhas = await db.query<{ id: string }>(
    `update brand_kits set archived_at = now() where id = $1 and user_id = $2 and archived_at is null returning id`,
    [id, actor.userId],
  )
  return linhas.length ? { ok: true as const } : NOT_FOUND
}

/**
 * Links the Instagram, the Page and the Threads profile of the same client to one kit. Every
 * id is checked against the owner first: a kit must never wear an account it cannot publish to.
 */
export async function linkBrandAccounts(db: Db, actor: Actor, id: string, accountIds: unknown) {
  const pedidos = [...new Set((Array.isArray(accountIds) ? accountIds : [])
    .filter((x): x is string => typeof x === "string")
    .slice(0, LIMITS.accountIds))]
  if (!pedidos.length) return { ok: false as const, status: 400, code: "no_accounts", message: "pick at least one account" }

  const kit = await getBrandKit(db, actor, id)
  if (!kit) return NOT_FOUND

  const proprias = await db.query<{ id: string }>(
    `select id from ig_accounts where user_id = $1 and id = any($2::uuid[])`, [actor.userId, pedidos],
  )
  if (proprias.length !== pedidos.length) {
    return { ok: false as const, status: 404, code: "account_not_found", message: "account not found" }
  }

  await db.tx(async (q) => {
    await q.query(`delete from brand_kit_accounts where brand_kit_id = $1`, [id])
    for (const conta of pedidos) {
      await q.query(`insert into brand_kit_accounts (brand_kit_id, ig_account_id) values ($1, $2)`, [id, conta])
    }
  })
  return { ok: true as const, kit: (await getBrandKit(db, actor, id)) as KitView }
}

/** The kit that dresses a given account, or null. Used by the studio to prefill the page. */
export async function kitDaConta(db: Db, actor: Actor, accountId: string): Promise<KitView | null> {
  const [linha] = await db.query<{ brand_kit_id: string }>(
    `select l.brand_kit_id from brand_kit_accounts l
     join brand_kits k on k.id = l.brand_kit_id
     join ig_accounts a on a.id = l.ig_account_id
     where l.ig_account_id = $1 and a.user_id = $2 and k.user_id = $2 and k.archived_at is null
     order by k.updated_at desc limit 1`,
    [accountId, actor.userId],
  )
  return linha ? getBrandKit(db, actor, linha.brand_kit_id) : null
}
