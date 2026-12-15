// The editor's image store. Owner uploads and generated slide images land here as bytea and
// are served by a private route — the same arrangement as the brand logo, because this
// installation has no Blob token. Raster formats only (magic bytes, not the browser's word),
// 10 MB ceiling, owner check on every read.

import imageSize from "image-size"
import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { hashSha256 } from "@/lib/estudio/ingestao"
import type { BrandError } from "./referencias"

export type MimeImagem = "image/png" | "image/jpeg" | "image/webp"
export const LIMITE_IMAGEM_DOC = 10 * 1024 * 1024

export type ImagemDocView = {
  id: string
  url: string
  mime: MimeImagem
  width: number | null
  height: number | null
  sizeBytes: number
}

export function mimeDaImagem(bytes: Uint8Array): MimeImagem | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png"
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (
    bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp"
  return null
}

const paraBytes = (bruto: unknown): Uint8Array =>
  bruto instanceof Uint8Array ? bruto : new Uint8Array(bruto as ArrayBufferLike)

export function urlDaImagem(id: string): string {
  return `/api/estudio/doc-imagem/${id}`
}

export async function criarImagemDoc(
  db: Db,
  actor: Actor,
  input: { bytes: Uint8Array; kitId?: string | null; brandKitId?: string | null },
): Promise<{ ok: true; imagem: ImagemDocView } | BrandError> {
  const { bytes } = input
  if (!bytes || !bytes.length) return { ok: false, status: 400, code: "empty", message: "empty image" }
  if (bytes.length > LIMITE_IMAGEM_DOC) {
    return { ok: false, status: 413, code: "too_large", message: "image is over 10 MB" }
  }
  const mime = mimeDaImagem(bytes)
  if (!mime) {
    return { ok: false, status: 415, code: "bad_type", message: "image must be png, jpeg or webp" }
  }
  let width: number | null = null
  let height: number | null = null
  try {
    const medida = imageSize(bytes)
    width = medida.width ?? null
    height = medida.height ?? null
  } catch {
    // Magic bytes accepted but the size reader did not: still a usable image, dimensions are a nicety.
  }
  const kitId = input.brandKitId ?? input.kitId ?? null
  const [linha] = await db.query<{ id: string }>(
    `insert into estudio_doc_imagens (user_id, brand_kit_id, mime, width, height, size_bytes, sha256, bytes)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [actor.userId, kitId, mime, width, height, bytes.length, hashSha256(bytes), Buffer.from(bytes)],
  )
  return {
    ok: true,
    imagem: { id: linha.id, url: urlDaImagem(linha.id), mime, width, height, sizeBytes: bytes.length },
  }
}

export async function lerImagemDoc(
  db: Db,
  actor: Actor,
  id: string,
): Promise<{ mime: MimeImagem; bytes: Uint8Array } | null> {
  const [linha] = await db.query<{ mime: MimeImagem; bytes: unknown }>(
    `select mime, bytes from estudio_doc_imagens where id = $1 and user_id = $2`,
    [id, actor.userId],
  )
  return linha ? { mime: linha.mime, bytes: paraBytes(linha.bytes) } : null
}

function bytesDeDataUrl(url: string): Uint8Array | null {
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(url.trim())
  if (!m) return null
  const b64 = m[2].replace(/\s+/g, "")
  // Reject before decoding when the base64 payload alone exceeds the ceiling.
  if (Math.floor((b64.length * 3) / 4) > LIMITE_IMAGEM_DOC + 16) return null
  try {
    return new Uint8Array(Buffer.from(b64, "base64"))
  } catch {
    return null
  }
}

/**
 * Downloads an image the image door answered and stores it in the editor's bytea table.
 * Returns the private route URL, or null when the download failed, was too large or was not
 * one of the three accepted raster formats. `data:` URLs are decoded directly so tests never
 * touch the network.
 */
export async function baixarImagemParaDoc(
  db: Db,
  actor: Actor,
  url: string,
  kitId: string | null,
  buscar: typeof fetch = fetch,
): Promise<{ ok: true; imagem: ImagemDocView } | BrandError> {
  const bruto = String(url ?? "").trim()
  if (!bruto) return { ok: false, status: 502, code: "image_empty", message: "the image door returned no URL" }

  let bytes: Uint8Array | null = null
  if (/^data:/i.test(bruto)) {
    bytes = bytesDeDataUrl(bruto)
    if (!bytes) return { ok: false, status: 502, code: "bad_image", message: "image returned in an unsupported shape" }
  } else {
    let resp: Response
    try {
      resp = await buscar(bruto, { signal: AbortSignal.timeout(45_000) })
    } catch {
      return { ok: false, status: 502, code: "image_fetch", message: "could not download the generated image" }
    }
    if (!resp.ok) {
      return { ok: false, status: 502, code: "image_fetch", message: `image download failed: ${resp.status}` }
    }
    const tamanho = Number(resp.headers.get("content-length"))
    if (Number.isFinite(tamanho) && tamanho > LIMITE_IMAGEM_DOC) {
      return { ok: false, status: 413, code: "too_large", message: "image is over 10 MB" }
    }
    const buf = new Uint8Array(await resp.arrayBuffer())
    if (buf.length > LIMITE_IMAGEM_DOC) {
      return { ok: false, status: 413, code: "too_large", message: "image is over 10 MB" }
    }
    bytes = buf
  }
  return criarImagemDoc(db, actor, { bytes, brandKitId: kitId })
}
