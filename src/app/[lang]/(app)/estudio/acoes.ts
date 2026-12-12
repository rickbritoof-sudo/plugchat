"use server"

import { refresh } from "next/cache"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import type { Actor } from "@/server/coordinator-agents"
import { archiveBrandKit, createBrandKit, linkBrandAccounts, updateBrandKit } from "@/server/brand-kits"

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

/** Archiving keeps the pieces that already point at the kit. The name becomes free again. */
export async function arquivarMarcaAction(id: string): Promise<Result> {
  const { db, actor } = await dono()
  const r = await archiveBrandKit(db, actor, String(id).slice(0, 40))
  refresh()
  return r.ok ? { ok: true } : { ok: false, error: r.message, code: r.code }
}
