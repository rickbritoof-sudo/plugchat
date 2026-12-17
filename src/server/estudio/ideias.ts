// The inspiration wall server: six brand-level suggestions per batch through the text door,
// cached in `content_ideas`, the save flag the mural toggles, and the idea photo drawn through
// the image door and cached on the same row.
//
// The first call for a brand pays the door; later calls read the cache. A forced reload
// (recarregar) replaces the pending batch while keeping saved and used ideas on the wall.

import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { marcaView } from "@/lib/brand-contract"
import { TIPOS_IDEIA, type TipoIdeia, lerSugestoes, pedidoFotoIdeia, pedidoSugestoes } from "@/lib/estudio/prompts"
import { kitDaMarca, type EstudioError } from "./jobs"
import { MODELO_CARTAO, portas as portasReais, type Portas } from "./portas"

export type IdeiaView = {
  id: string
  brand_kit_id: string
  kind: TipoIdeia
  title: string
  hook: string
  reason: string
  image_query: string
  /** The generated mood photo for the card, or null while it was never asked. */
  photo_url: string | null
  /** How the photo was made: prompt sent, model and timestamp. */
  photo_meta: FotoMeta | null
  is_saved: boolean
  is_used: boolean
  created_at: string
}

export type FotoMeta = { prompt: string; modelo: string; gerado_em: string }

export type DepsIdeias = { portas: Portas }

const depsPadrao = (): DepsIdeias => ({ portas: portasReais() })

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const erro = (status: number, code: string, message: string): EstudioError => ({ ok: false, status, code, message })

const agendarErro = (e: unknown): string => {
  const texto = e instanceof Error ? e.message : String(e)
  return texto.slice(0, 300) || "erro desconhecido"
}

type LinhaIdeia = {
  id: string
  brand_kit_id: string
  kind: string
  title: string
  hook: string | null
  reason: string | null
  image_query: string | null
  photo_url: string | null
  photo_meta: unknown
  is_saved: boolean
  is_used: boolean
  created_at: Date | string
}

const ROW = `id, brand_kit_id, kind, title, hook, reason, image_query, photo_url, photo_meta, is_saved, is_used, created_at`

const TODOS_TIPOS = new Set<string>(TIPOS_IDEIA)

/** jsonb may arrive already parsed or as text depending on the driver; both are accepted. */
function metaFoto(v: unknown): FotoMeta | null {
  let o: unknown = v
  if (typeof v === "string") {
    try {
      o = JSON.parse(v)
    } catch {
      return null
    }
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null
  const r = o as Record<string, unknown>
  const prompt = typeof r.prompt === "string" ? r.prompt : ""
  const modelo = typeof r.modelo === "string" ? r.modelo : ""
  const gerado_em = typeof r.gerado_em === "string" ? r.gerado_em : ""
  return prompt || modelo || gerado_em ? { prompt, modelo, gerado_em } : null
}

const comoIdeia = (l: LinhaIdeia): IdeiaView => ({
  id: l.id,
  brand_kit_id: l.brand_kit_id,
  kind: (TODOS_TIPOS.has(l.kind) ? l.kind : "opportunity") as TipoIdeia,
  title: l.title,
  hook: l.hook ?? "",
  reason: l.reason ?? "",
  image_query: l.image_query ?? "",
  photo_url: l.photo_url ?? null,
  photo_meta: metaFoto(l.photo_meta),
  is_saved: l.is_saved,
  is_used: l.is_used,
  created_at: l.created_at instanceof Date ? l.created_at.toISOString() : String(l.created_at),
})

async function linhasDaMarca(db: Db, brandKitId: string, limite = 24): Promise<IdeiaView[]> {
  const rows = await db.query<LinhaIdeia>(
    `select ${ROW} from content_ideas where brand_kit_id = $1
     order by is_saved desc, created_at desc, id limit $2`,
    [brandKitId, limite],
  )
  return rows.map(comoIdeia)
}

/**
 * The ideias of a brand: cached rows when there are any, otherwise a fresh batch
 * through the door. `recarregar` forces a new batch, replacing the pending ones.
 */
export async function listarIdeias(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; recarregar?: boolean },
  deps: DepsIdeias = depsPadrao(),
): Promise<{ ok: true; ideias: IdeiaView[] } | EstudioError> {
  const kitId = String(input?.brandKitId ?? "").slice(0, 40)
  if (!UUID_RE.test(kitId)) return erro(400, "bad_input", "brand id not valid")
  const kit = await kitDaMarca(db, actor, kitId)
  if (!kit) return erro(404, "not_found", "brand not found")
  if (!input.recarregar) {
    const existentes = await linhasDaMarca(db, kit.id)
    if (existentes.length > 0) return { ok: true, ideias: existentes }
  }
  let resposta: string
  try {
    resposta = await deps.portas.texto(pedidoSugestoes(marcaView(kit)))
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  const sugestoes = lerSugestoes(resposta)
  if (!sugestoes) return erro(502, "bad_answer", "the model did not answer in the expected shape")
  try {
    await db.tx(async (q) => {
      // A forced reload replaces the pending batch; saved and used ideas stay on the wall.
      await q.query(
        `delete from content_ideas where brand_kit_id = $1 and is_saved = false and is_used = false`,
        [kit.id],
      )
      for (const s of sugestoes) {
        await q.query(
          `insert into content_ideas (brand_kit_id, kind, title, hook, reason, image_query, source)
           values ($1, $2, $3, $4, $5, $6, 'ia')`,
          [kit.id, s.kind, s.title, s.hook, s.reason, s.image_query],
        )
      }
    })
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  return { ok: true, ideias: await linhasDaMarca(db, kit.id) }
}

/**
 * Toggles the save flag of one idea, owned by the brand. Unknown id or foreign brand
 * answer 404: the row was never this owner's.
 */
export async function salvarIdeia(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; ideiaId: string; salvo: boolean },
): Promise<{ ok: true; ideia: IdeiaView } | EstudioError> {
  const kitId = String(input?.brandKitId ?? "").slice(0, 40)
  const ideiaId = String(input?.ideiaId ?? "").slice(0, 40)
  if (!UUID_RE.test(kitId) || !UUID_RE.test(ideiaId)) return erro(404, "not_found", "brand or idea id not valid")
  const kit = await kitDaMarca(db, actor, kitId)
  if (!kit) return erro(404, "not_found", "brand not found")
  const [linha] = await db.query<LinhaIdeia>(
    `update content_ideas set is_saved = $2 where id = $1 and brand_kit_id = $3 returning ${ROW}`,
    [ideiaId, input.salvo === true, kit.id],
  )
  if (!linha) return erro(404, "not_found", "idea not found")
  return { ok: true, ideia: comoIdeia(linha) }
}

/**
 * The photo of an idea: the image door draws from the idea's `image_query` wrapped in the
 * brand's visual DNA, and the URL is cached on the row. A second call reads the row without
 * paying the door; `regerar` calls the door again and replaces the picture. It is mural art,
 * not a piece: no `generation_jobs` row and no debit from the monthly ceiling.
 */
export async function gerarFotoIdeia(
  db: Db,
  actor: Actor,
  input: { brandKitId: string; ideiaId: string; regerar?: boolean },
  deps: DepsIdeias = depsPadrao(),
): Promise<{ ok: true; ideia: IdeiaView } | EstudioError> {
  const kitId = String(input?.brandKitId ?? "").slice(0, 40)
  const ideiaId = String(input?.ideiaId ?? "").slice(0, 40)
  if (!UUID_RE.test(kitId) || !UUID_RE.test(ideiaId)) return erro(404, "not_found", "brand or idea id not valid")
  const kit = await kitDaMarca(db, actor, kitId)
  if (!kit) return erro(404, "not_found", "brand not found")
  const [linha] = await db.query<LinhaIdeia>(
    `select ${ROW} from content_ideas where id = $1 and brand_kit_id = $2`,
    [ideiaId, kit.id],
  )
  if (!linha) return erro(404, "not_found", "idea not found")
  if (linha.photo_url && input.regerar !== true) return { ok: true, ideia: comoIdeia(linha) }

  const prompt = pedidoFotoIdeia(marcaView(kit), {
    title: linha.title,
    image_query: linha.image_query ?? "",
  })
  let url: string
  try {
    url = String((await deps.portas.imagem(prompt, MODELO_CARTAO)) ?? "").trim()
  } catch (e) {
    return erro(502, "door_failed", agendarErro(e))
  }
  if (!/^https?:\/\//i.test(url)) return erro(502, "bad_answer", "the image door did not return a picture")

  const meta: FotoMeta = { prompt, modelo: MODELO_CARTAO, gerado_em: new Date().toISOString() }
  const [atualizada] = await db.query<LinhaIdeia>(
    `update content_ideas set photo_url = $2, photo_meta = $3
     where id = $1 and brand_kit_id = $4 returning ${ROW}`,
    [ideiaId, url, JSON.stringify(meta), kit.id],
  )
  if (!atualizada) return erro(404, "not_found", "idea not found")
  return { ok: true, ideia: comoIdeia(atualizada) }
}
