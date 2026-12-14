// What the client hands the studio: logo bytes and documents, plus the corpus the deriver reads.
//
// Every query carries the owner's user id. A reference of another installation is a 404, and
// the corpus is filtered by the kit's owner in SQL — never by a `where` in JavaScript.
//
// Unclaimed rows exist on purpose: the dialog uploads before the kit has an id, so the player
// can drop a brief, see the fields fill, and only then press Save. `reivindicar` attaches them
// in the same transaction that creates the kit.

import imageSize from "image-size"
import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { extrairTexto, hashSha256, LIMITE_BYTES, type FormatoIngestao } from "@/lib/estudio/ingestao"

export type BrandError = { ok: false; status: number; code: string; message: string }

export type ReferenciaView = {
  id: string
  filename: string
  formato: FormatoIngestao | string
  status: "ready" | "failed" | "unsupported"
  error: string | null
  chars: number
  sizeBytes: number
  createdAt: string
}

export type LogoView = { id: string; width: number | null; height: number | null; mime: string }

type MimeLogo = "image/png" | "image/jpeg" | "image/webp"
export const LIMITE_LOGO = 2 * 1024 * 1024

/** Magic bytes, not the browser's word: an .exe renamed to .png never reaches the column. */
function mimeDoLogo(bytes: Uint8Array): MimeLogo | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png"
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp"
  return null
}

const paraBytes = (bruto: unknown): Uint8Array =>
  bruto instanceof Uint8Array ? bruto : new Uint8Array(bruto as ArrayBufferLike)

const TEXTO_ERRO: Record<string, string> = {
  unsupported: "Este formato não é lido: envie PDF, DOCX, MD, TXT, HTML, CSV, JSON ou RTF.",
  vazio: "O arquivo não tem texto suficiente para ler.",
  ilegivel: "O arquivo não tem texto legível. Se for um PDF digitalizado, envie o texto ou uma versão com texto.",
}

/**
 * Reads a document and stores the text plus its fingerprint. The unique index on
 * `(user_id, sha256)` is what makes "dropped it twice" one row instead of two.
 */
export async function criarReferencia(
  db: Db, actor: Actor, kitId: string | null,
  arquivo: { nome: string; mime: string | null; bytes: Uint8Array },
): Promise<{ ok: true; referencia: ReferenciaView; duplicada: boolean } | BrandError> {
  if (!arquivo.bytes.length) return { ok: false, status: 400, code: "empty", message: "empty file" }
  if (arquivo.bytes.length > LIMITE_BYTES) {
    return { ok: false, status: 413, code: "too_large", message: "file is over 8 MB" }
  }

  const nome = arquivo.nome.replace(/[\\/]/g, "-").trim().slice(0, 180) || "documento"
  const sha = hashSha256(arquivo.bytes)
  const lido = extrairTexto(nome, arquivo.mime, arquivo.bytes)

  const status = lido.ok ? "ready" : lido.motivo
  const erro = lido.ok ? null : TEXTO_ERRO[lido.motivo] ?? TEXTO_ERRO.ilegivel
  const texto = lido.ok ? lido.texto : null
  const formato = lido.ok ? lido.formato : (arquivo.nome.toLowerCase().split(".").pop() ?? "desconhecido")

  const view = (r: {
    id: string; filename: string; formato: string; status: ReferenciaView["status"]
    error: string | null; chars: number; size_bytes: number; created_at: Date
  }): ReferenciaView => ({
    id: r.id, filename: r.filename, formato: r.formato, status: r.status,
    error: r.error, chars: r.chars, sizeBytes: r.size_bytes, createdAt: r.created_at.toISOString(),
  })

  // The partial unique index only covers the unclaimed pile, so a saved kit would otherwise
  // take the same brief twice and read every sentence twice in the next pass.
  if (kitId) {
    const [repetida] = await db.query<{
      id: string; filename: string; formato: string; status: ReferenciaView["status"]
      error: string | null; chars: number; size_bytes: number; created_at: Date
    }>(
      `select id, filename, formato, status, error, chars, size_bytes, created_at
         from brand_references where user_id = $1 and brand_kit_id = $2 and sha256 = $3 limit 1`,
      [actor.userId, kitId, sha],
    )
    if (repetida) return { ok: true, duplicada: true, referencia: view(repetida) }
  }

  try {
    const [linha] = await db.query<{ id: string; created_at: Date }>(
      `insert into brand_references
         (user_id, brand_kit_id, filename, mime, size_bytes, sha256, formato, status, error, extracted, chars)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       returning id, created_at`,
      [actor.userId, kitId, nome, arquivo.mime?.slice(0, 120) ?? null, arquivo.bytes.length, sha,
        String(formato).slice(0, 20), status, erro, texto, lido.ok ? lido.chars : 0],
    )
    return {
      ok: true,
      duplicada: false,
      referencia: view({
        id: linha.id, filename: nome, formato, status: status as ReferenciaView["status"],
        error: erro, chars: lido.ok ? lido.chars : 0, size_bytes: arquivo.bytes.length,
        created_at: linha.created_at,
      }),
    }
  } catch (e) {
    // brand_references_user_sha: the same bytes are already waiting to be claimed.
    if (String((e as Error).message).includes("brand_references_user_sha")) {
      const [existente] = await db.query<{
        id: string; filename: string; formato: string; status: ReferenciaView["status"]
        error: string | null; chars: number; size_bytes: number; created_at: Date
      }>(
        `select id, filename, formato, status, error, chars, size_bytes, created_at
           from brand_references where user_id = $1 and sha256 = $2 and brand_kit_id is null`,
        [actor.userId, sha],
      )
      if (existente) return { ok: true, duplicada: true, referencia: view(existente) }
    }
    throw e
  }
}

/**
 * The list the dialog renders. `extracted` is never selected here: a 240k-character corpus has
 * no business crossing the wire on every render.
 */
export async function listarReferencias(db: Db, actor: Actor, kitId: string | null): Promise<ReferenciaView[]> {
  const linhas = await db.query<{
    id: string; filename: string; formato: string; status: ReferenciaView["status"]
    error: string | null; chars: number; size_bytes: number; created_at: Date
  }>(
    kitId
      ? `select id, filename, formato, status, error, chars, size_bytes, created_at
           from brand_references where user_id = $1 and brand_kit_id = $2 order by created_at`
      : `select id, filename, formato, status, error, chars, size_bytes, created_at
           from brand_references where user_id = $1 and brand_kit_id is null order by created_at`,
    kitId ? [actor.userId, kitId] : [actor.userId],
  )
  return linhas.map((l) => ({
    id: l.id, filename: l.filename, formato: l.formato, status: l.status, error: l.error,
    chars: l.chars, sizeBytes: l.size_bytes, createdAt: l.created_at.toISOString(),
  }))
}

/** What the deriver reads. Scoped to the kit, or to the unclaimed pile when the kit is new. */
export async function corpusDoDono(db: Db, actor: Actor, kitId: string | null): Promise<{ id: string; nome: string; texto: string }[]> {
  const linhas = await db.query<{ id: string; filename: string; extracted: string }>(
    kitId
      ? `select id, filename, extracted from brand_references
           where user_id = $1 and brand_kit_id = $2 and status = 'ready' and extracted is not null
           order by created_at`
      : `select id, filename, extracted from brand_references
           where user_id = $1 and brand_kit_id is null and status = 'ready' and extracted is not null
           order by created_at`,
    kitId ? [actor.userId, kitId] : [actor.userId],
  )
  return linhas.map((l) => ({ id: l.id, nome: l.filename, texto: l.extracted }))
}

export async function removerReferencia(db: Db, actor: Actor, id: string): Promise<boolean> {
  const linhas = await db.query<{ id: string }>(
    `delete from brand_references where id = $1 and user_id = $2 returning id`, [id, actor.userId],
  )
  return linhas.length > 0
}

/** Called in the same transaction as the kit insert: the orphan pile becomes the kit's pile. */
export async function reivindicarReferencias(q: Db, actor: Actor, kitId: string): Promise<number> {
  const linhas = await q.query<{ id: string }>(
    `update brand_references set brand_kit_id = $1
      where user_id = $2 and brand_kit_id is null returning id`,
    [kitId, actor.userId],
  )
  return linhas.length
}

/** A logo upload. The palette comes from the browser canvas, not from here. */
export async function criarLogo(
  db: Db, actor: Actor, kitId: string | null, arquivo: { bytes: Uint8Array },
): Promise<{ ok: true; logo: LogoView } | BrandError> {
  if (!arquivo.bytes.length) return { ok: false, status: 400, code: "empty", message: "empty file" }
  if (arquivo.bytes.length > LIMITE_LOGO) return { ok: false, status: 413, code: "too_large", message: "logo is over 2 MB" }
  const mime = mimeDoLogo(arquivo.bytes)
  if (!mime) return { ok: false, status: 415, code: "bad_type", message: "logo must be png, jpeg or webp" }

  let largura: number | null = null
  let altura: number | null = null
  try {
    const medida = imageSize(arquivo.bytes)
    largura = medida.width ?? null
    altura = medida.height ?? null
  } catch {
    // A file the magic bytes accepted but the size reader did not is still a usable image:
    // the canvas draws it. Dimensions are a nicety, not a gate.
  }

  const [linha] = await db.query<{ id: string }>(
    `insert into brand_logos (user_id, brand_kit_id, mime, width, height, size_bytes, sha256, bytes)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [actor.userId, kitId, mime, largura, altura, arquivo.bytes.length, hashSha256(arquivo.bytes), Buffer.from(arquivo.bytes)],
  )
  return { ok: true, logo: { id: linha.id, width: largura, height: altura, mime } }
}

/** Bytes for the `<img>` route. The owner check is the same one every other query does. */
export async function lerLogo(db: Db, actor: Actor, id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const [linha] = await db.query<{ mime: string; bytes: unknown }>(
    `select mime, bytes from brand_logos where id = $1 and user_id = $2`, [id, actor.userId],
  )
  return linha ? { mime: linha.mime, bytes: paraBytes(linha.bytes) } : null
}

/** The newest logo of a kit, for the form preview. */
export async function logoDoKit(db: Db, actor: Actor, kitId: string): Promise<LogoView | null> {
  const [linha] = await db.query<{ id: string; width: number | null; height: number | null; mime: string }>(
    `select id, width, height, mime from brand_logos
      where brand_kit_id = $1 and user_id = $2 order by created_at desc limit 1`,
    [kitId, actor.userId],
  )
  return linha ?? null
}

/**
 * Orphans expire. A dialog closed without saving leaves files that belong to nobody; seven days
 * is enough for the owner to come back and too short for the store to grow forever.
 */
export async function limparOrfaos(db: Db, actor: Actor): Promise<void> {
  await db.query(`delete from brand_references where user_id = $1 and brand_kit_id is null and created_at < now() - interval '7 days'`, [actor.userId])
  await db.query(`delete from brand_logos where user_id = $1 and brand_kit_id is null and created_at < now() - interval '7 days'`, [actor.userId])
}
