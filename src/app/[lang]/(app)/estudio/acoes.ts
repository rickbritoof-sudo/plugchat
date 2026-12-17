"use server"

import { refresh } from "next/cache"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { archiveBrandKit, createBrandKit, getBrandKit, linkBrandAccounts, updateBrandKit } from "@/server/brand-kits"
import { corpusDoDono, limparOrfaos } from "@/server/estudio/referencias"
import { completarComIA } from "@/server/estudio/marca-ia"
import { gerarFotoIdeia, listarIdeias, salvarIdeia } from "@/server/estudio/ideias"
import type { IdeiaView } from "@/server/estudio/ideias"
import {
  CAMPOS_DERIVAVEIS, derivarMarca, fundirMarca,
  type CampoDerivavel, type Local, type Proveniencia,
} from "@/lib/estudio/derivar"
import type { Cores } from "@/lib/brand-contract"

export type Result = { ok: true } | { ok: false; error: string; code?: string }

/**
 * What the dialog sends. Every value is already the shape the table wants — the dialog
 * speaks camelCase because it is a form, `brand-kits.ts` translates.
 */
export type MarcaFormulario = {
  name: string
  description: string
  sector: string
  website: string
  instagramHandle: string
  language: string
  objective: string
  uniqueValue: string
  products: string
  idealCustomer: string
  painPoints: string
  desires: string
  objections: string
  personality: string
  tone: string
  formality: number
  wordsUse: string
  wordsAvoid: string
  colors: { primary: string; secondary: string; accent: string }
  visualStyle: string
  visualDescription: string
  safeZones: Record<string, { top: number; bottom: number; left: number; right: number }>
  designDirectives: string[]
  accountIds: string[]
  /** Logo uploaded before the save; null clears it. */
  logoId?: string | null
  /** Labelled addresses, in the owner's order. */
  locations?: Local[]
  /** Where each field came from — see `lib/estudio/derivar.ts`. */
  origem?: Proveniencia
}

const LIMITE = 12

async function dono() {
  const user = await requireUser()
  const db = await getDb()
  const actor: Actor = { userId: user.id, keyId: null, keyName: "panel" }
  return { db, actor }
}

/**
 * One click saves the whole kit: create or edit, then link the accounts. Linking is a
 * second step on purpose — a mark that exists without an account is a usable draft, and
 * returning an error from the link must not hide the kit that was just written.
 */
export async function salvarMarcaAction(id: string | null, dados: MarcaFormulario): Promise<Result> {
  const { db, actor } = await dono()

  const contas = [...new Set(Array.isArray(dados.accountIds) ? dados.accountIds.map((x) => String(x).slice(0, 40)) : [])].slice(0, LIMITE)

  const campos = {
    name: dados.name,
    description: dados.description,
    sector: dados.sector,
    website: dados.website,
    instagramHandle: dados.instagramHandle,
    language: dados.language,
    objective: dados.objective,
    uniqueValue: dados.uniqueValue,
    products: dados.products,
    idealCustomer: dados.idealCustomer,
    painPoints: dados.painPoints,
    desires: dados.desires,
    objections: dados.objections,
    personality: dados.personality,
    tone: dados.tone,
    formality: Number(dados.formality) || 3,
    wordsUse: dados.wordsUse,
    wordsAvoid: dados.wordsAvoid,
    colors: dados.colors,
    visualStyle: dados.visualStyle,
    visualDescription: dados.visualDescription,
    safeZones: dados.safeZones,
    designDirectives: Array.isArray(dados.designDirectives) ? dados.designDirectives.slice(0, 8) : [],
    locations: Array.isArray(dados.locations) ? dados.locations : [],
    origem: dados.origem ?? {},
    ...(dados.logoId !== undefined ? { logoId: dados.logoId } : {}),
  }

  const salvo = id
    ? await updateBrandKit(db, actor, String(id).slice(0, 40), campos)
    : await createBrandKit(db, actor, campos)

  if (!salvo.ok) return { ok: false, error: salvo.message, code: salvo.code }

  if (contas.length) {
    const vinculo = await linkBrandAccounts(db, actor, salvo.kit.id, contas)
    if (!vinculo.ok) {
      refresh()
      return { ok: false, error: vinculo.message, code: vinculo.code }
    }
  }

  refresh()
  return { ok: true }
}

/** Archiving keeps the pieces that already point at the kit. The name becomes free again. */export async function arquivarMarcaAction(id: string): Promise<Result> {
  const { db, actor } = await dono()
  const r = await archiveBrandKit(db, actor, String(id).slice(0, 40))
  refresh()
  return r.ok ? { ok: true } : { ok: false, error: r.message, code: r.code }
}

export type Analise = {
  ok: true
  /** Only the fields that were filled or that the owner typed — nothing else is touched. */
  campos: Record<string, string | number | Local[] | Cores>
  origem: Proveniencia
  preenchidos: CampoDerivavel[]
  leitura: { arquivos: number; caracteres: number; trechos: number }
  /** The first heading of the brief, offered only while the owner has not typed a name. */
  nomeSugerido: string | null
  /** True when the text door answered something the documents did not. */
  ia: boolean
}

/**
 * The automatic pass. Reads the documents attached to the kit (or waiting for it), fills what
 * the corpus supports, then asks the text door only for what is still empty.
 *
 * `editados` is the client's list of fields the owner touched: those keep their manual
 * provenance and are never overwritten, which is what makes the button safe to press twice.
 */
export async function analisarMarcaAction(
  id: string | null,
  entrada: {
    nome?: string
    language?: string
    coresDoLogo?: Cores | null
    atuais?: Record<string, string | number | Local[] | Cores>
    editados?: string[]
    /** Provenance already stored for the kept values; a fill never erases an older reason. */
    origemAtual?: Proveniencia
    /** Whether to spend a door call. The dialog turns it off for a second pass. */
    usarIA?: boolean
  },
): Promise<Analise | { ok: false; error: string; code?: string }> {
  const { db, actor } = await dono()

  const kitId = id ? String(id).slice(0, 40) : null
  if (kitId) {
    const kit = await getBrandKit(db, actor, kitId)
    if (!kit) return { ok: false, error: "not found", code: "not_found" }
  }

  // Housekeeping rides along: a dialog closed without saving must not leave files forever.
  await limparOrfaos(db, actor)

  const corpus = await corpusDoDono(db, actor, kitId)
  if (!corpus.length) {
    return {
      ok: false, error: "sem arquivos", code: "no_files",
    }
  }

  const nome = String(entrada.nome ?? "").slice(0, 80)
  const derivado = derivarMarca(corpus, { nome, coresDoLogo: entrada.coresDoLogo ?? null })
  const base = fundirMarca(entrada.atuais ?? {}, derivado, entrada.editados ?? [])

  const campos = { ...base.campos } as Analise["campos"]
  const origem = { ...(entrada.origemAtual ?? {}), ...base.origem } as Proveniencia

  let usouIA = false
  if (entrada.usarIA !== false) {
    const idioma = ["pt", "es", "en"].includes(String(entrada.language)) ? String(entrada.language) : "pt"
    const texto = await completarComIA({
      nome,
      idioma,
      setor: typeof campos.sector === "string" ? campos.sector : null,
      atuais: campos as Partial<Record<string, string | number>>,
      corpus,
    })
    if (texto) {
      usouIA = true
      for (const [campo, valor] of Object.entries(texto.campos)) {
        if (!CAMPOS_DERIVAVEIS.includes(campo as CampoDerivavel)) continue
        const atual = campos[campo]
        if (atual !== undefined && String(atual).trim()) continue
        campos[campo] = valor
        origem[campo] = { fonte: "ia", nota: "lido pelo modelo a partir dos arquivos" }
        if (!base.preenchidos.includes(campo as CampoDerivavel)) base.preenchidos.push(campo as CampoDerivavel)
      }
    }
  }

  // The pass ran on a saved kit: the timestamp records it even if the owner closes without
  // saving the fields, because the reading itself was a real event.
  if (kitId) {
    await db.query(`update brand_kits set derived_at = now() where id = $1 and user_id = $2`, [kitId, actor.userId])
  }

  return {
    ok: true,
    campos,
    origem,
    preenchidos: base.preenchidos,
    leitura: derivado.leitura,
    nomeSugerido: derivado.nomeSugerido,
    ia: usouIA,
  }
}

export type IdeiaListResult = { ok: true; ideias: IdeiaView[] } | { ok: false; error: string; code?: string }

/**
 * The ideias of a brand: cached rows when there are any, otherwise a fresh batch.
 */
export async function listarIdeiasAction(input: { brandKitId: string }): Promise<IdeiaListResult> {
  const { db, actor } = await dono()
  const r = await listarIdeias(db, actor, { brandKitId: String(input?.brandKitId ?? "").slice(0, 40) })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ideias: r.ideias }
}

/** The forced reload: a new batch replaces the pending ones, saved and used stay. */
export async function recarregarIdeiasAction(input: { brandKitId: string }): Promise<IdeiaListResult> {
  const { db, actor } = await dono()
  const r = await listarIdeias(db, actor, { brandKitId: String(input?.brandKitId ?? "").slice(0, 40), recarregar: true })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ideias: r.ideias }
}

export type SalvarIdeiaResult = { ok: true; ideia: IdeiaView } | { ok: false; error: string; code?: string }

export type GerarFotoIdeiaResult = SalvarIdeiaResult

/** The photo of an idea: cached on the row; `regerar` replaces the picture. */
export async function gerarFotoIdeiaAction(input: {
  brandKitId: string
  ideiaId: string
  regerar?: boolean
}): Promise<GerarFotoIdeiaResult> {
  const { db, actor } = await dono()
  const r = await gerarFotoIdeia(db, actor, {
    brandKitId: String(input?.brandKitId ?? "").slice(0, 40),
    ideiaId: String(input?.ideiaId ?? "").slice(0, 40),
    regerar: input?.regerar === true,
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ideia: r.ideia }
}

export async function salvarIdeiaAction(input: {
  brandKitId: string
  ideiaId: string
  salvo: boolean
}): Promise<SalvarIdeiaResult> {
  const { db, actor } = await dono()
  const r = await salvarIdeia(db, actor, {
    brandKitId: String(input?.brandKitId ?? "").slice(0, 40),
    ideiaId: String(input?.ideiaId ?? "").slice(0, 40),
    salvo: input?.salvo === true,
  })
  if (!r.ok) return { ok: false, error: r.message, code: r.code }
  return { ok: true, ideia: r.ideia }
}

