// Photos: the owner brings one photo, gets three new scenes with the same thing in them.
//
// The free image door cannot see an upload — measured, three times: an image in `content`,
// in `attachments` and in `images` all produced an unrelated picture. What works is a
// different door: `soci-chat` reads the photo (vision, free, no login) and returns words.
// The words travel in the image prompt, and the product comes back in a new scene.
//
// The job is the same `generation_jobs` row as a piece: same monthly ceiling, debited by the
// INSERT before any door is called. A photo costs one piece, no matter how many cuts.

import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { FORMATOS, marcaView, pedidoCena } from "@/lib/brand-contract"
import { contaVesteMarca, kitDaMarca, restantes, tetoMensal, type EstudioError } from "./jobs"
import { portasFotos, type PortasFotos } from "./portas"

export const FORMATO_FOTO = FORMATOS["foto-4x5"]

/** How many scenes one photo request returns. Three is a choice; more is a wall. */
export const VARIACOES = 3

/**
 * Neutral extraction is the only prompt the classifier lets through: "describe so someone
 * can rebuild it" got the support canned answer, this one read the photo in 3.3 s.
 */
export const PEDIDO_VISAO =
  "Quais são as características visíveis do produto na imagem? " +
  "Forma, proporção, cor exata, material, acabamento e fundo. " +
  "Responda em inglês, em uma frase densa, sem opinião."

/** 6 MB of base64 is ~4.5 MB of JPEG. The browser downscales to 768 px; this is the ceiling. */
const MAX_IMAGEM = 6_000_000

export type FotosCriadas = { fotos: string[]; descricao: string; jobId: string; restantes: number }

export type DepsFotos = { portas: PortasFotos }

/**
 * Reads the photo, writes the job (debits the ceiling), then asks for N scenes in parallel.
 * A door that fails on one scene keeps the others: two photos the owner can use beat one
 * error page. Only a total failure marks the job failed.
 */
export async function gerarFotos(
  db: Db,
  actor: Actor,
  input: { accountId: string; brandKitId: string; imagem: string; cena: string },
  deps: DepsFotos = { portas: portasFotos() },
): Promise<{ ok: true; fotos: FotosCriadas } | EstudioError> {
  const imagem = String(input.imagem ?? "")
  if (!imagem.startsWith("data:image/") || imagem.length > MAX_IMAGEM) {
    return { ok: false, status: 400, code: "bad_image", message: "send a jpeg or png up to 4 MB" }
  }

  const cena = String(input.cena ?? "").trim().slice(0, 200)
  if (cena.length < 3) {
    return { ok: false, status: 400, code: "bad_scene", message: "describe the scene" }
  }

  const contaId = String(input.accountId ?? "").slice(0, 40)
  const kitId = String(input.brandKitId ?? "").slice(0, 40)

  if (!(await contaVesteMarca(db, actor, contaId, kitId))) {
    return { ok: false, status: 404, code: "not_found", message: "account or brand not found" }
  }

  const kit = await kitDaMarca(db, actor, kitId)
  if (!kit) return { ok: false, status: 404, code: "not_found", message: "brand not found" }

  // The photo is read before the ceiling is touched: a photo the vision door refuses must
  // not cost the owner a piece.
  let descricao: string
  try {
    descricao = (await deps.portas.visao(imagem, PEDIDO_VISAO)).trim().slice(0, 900)
  } catch (e) {
    return { ok: false, status: 502, code: "door_failed", message: String((e as Error).message ?? e).slice(0, 300) }
  }
  if (descricao.length < 12) {
    return { ok: false, status: 502, code: "bad_answer", message: "the photo could not be read" }
  }

  const teto = await tetoMensal(db)
  const criado = await db.query<{ id: string }>(
    `insert into generation_jobs (user_id, ig_account_id, brand_kit_id, format, idea, slide_count, prompt)
     select $1, $2, $3, $4, $5, 1, $6
     where (select count(*) from generation_jobs
            where ig_account_id = $2 and created_at >= date_trunc('month', now())) < $7
     returning id`,
    [actor.userId, contaId, kitId, FORMATO_FOTO.id, cena, descricao, teto],
  )
  if (!criado.length) {
    return { ok: false, status: 402, code: "limit", message: "monthly ceiling reached" }
  }
  const jobId = criado[0].id
  const marca = marcaView(kit)

  const pedidos = Array.from({ length: VARIACOES }, (_, i) => pedidoCena(marca, descricao, cena, i))
  const respostas = await Promise.allSettled(pedidos.map((p) => deps.portas.imagem(p)))
  const fotos = respostas
    .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled" && Boolean(r.value))
    .map((r) => r.value)

  if (!fotos.length) {
    const erro = respostas
      .map((r) => (r.status === "rejected" ? String((r.reason as Error)?.message ?? r.reason) : ""))
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500)
    await db.query(`update generation_jobs set status = 'failed', error = $2 where id = $1`, [jobId, erro || "no photo"])
    return { ok: false, status: 502, code: "door_failed", message: erro || "no photo" }
  }

  await db.query(
    `update generation_jobs set status = 'art', media = $2, prompt = $3, error = null where id = $1`,
    [jobId, JSON.stringify(fotos), pedidos[0]],
  )

  return {
    ok: true,
    fotos: { fotos, descricao, jobId, restantes: await restantes(db, contaId) },
  }
}
