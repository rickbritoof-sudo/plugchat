// The job that turns an idea into a piece. It owns the state machine and the monthly
// ceiling; it never publishes and never touches the worker. The output is a copy + an
// image URL list, which the browser composes into the final JPEG.
//
// The ceiling is debited in the same INSERT that counts the month: no SELECT before, no
// window between reading and writing. Two tabs racing get one job and one 402.

import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import {
  CAMPANHA, CAMPANHA_PECAS, FORMATOS, aceitaVariosSlides, componivel, formatoPorId, geraImagem, lerCopy, lerFio, marcaView, pedidoArte, pedidoCopy, pedidoFio, umaPeca,
  type BrandKitRow, type Copy, type Formato, type Marca,
} from "@/lib/brand-contract"
import { portas as portasReais, type Portas } from "./portas"
import { lerAjustes, type Ajustes } from "@/lib/estudio/ajustes"

export type EstudioError = { ok: false; status: number; code: string; message: string }
export type Deps = { portas: Portas }

const ROW = `id, name, description, website, instagram_handle, language, objective, unique_value,
  products, ideal_customer, pain_points, desires, objections, personality, tone, formality,
  words_use, words_avoid, colors, visual_style, visual_description, reference_images,
  safe_zones, design_directives, sector`

export const TETO_PADRAO = 20

export async function tetoMensal(db: Db): Promise<number> {
  const [linha] = await db.query<{ value: string }>(
    `select value from app_settings where key = 'estudio.teto_mensal'`,
  )
  const n = Number(linha?.value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : TETO_PADRAO
}

export async function usadasNoMes(db: Db, accountId: string): Promise<number> {
  // An adaptation is not a generation: it copies a photo and a text that already exist and
  // never calls a door. Counting it would charge a piece for a file conversion.
  const [linha] = await db.query<{ n: number }>(
    `select count(*)::int as n from generation_jobs
     where ig_account_id = $1 and created_at >= date_trunc('month', now())
       and source_job_id is null`,
    [accountId],
  )
  return Number(linha?.n ?? 0)
}

/** How many pieces are left this month. The page shows this instead of a credit balance. */
export async function restantes(db: Db, accountId: string): Promise<number> {
  const [teto, usadas] = await Promise.all([tetoMensal(db), usadasNoMes(db, accountId)])
  return Math.max(0, teto - usadas)
}

export async function kitDaMarca(db: Db, actor: Actor, brandKitId: string): Promise<BrandKitRow | null> {
  const [kit] = await db.query<BrandKitRow>(
    `select ${ROW} from brand_kits
     where id = $1 and user_id = $2 and archived_at is null`,
    [brandKitId, actor.userId],
  )
  return kit ?? null
}

/** The kit must dress the account that will carry the piece, otherwise a draft lands on the wrong client. */
export async function contaVesteMarca(db: Db, actor: Actor, accountId: string, brandKitId: string): Promise<boolean> {
  const [linha] = await db.query<{ id: string }>(
    `select a.id from ig_accounts a
     join brand_kit_accounts l on l.ig_account_id = a.id
     where a.id = $1 and a.user_id = $2 and l.brand_kit_id = $3`,
    [accountId, actor.userId, brandKitId],
  )
  return Boolean(linha)
}

/** One slot per slide: a URL once generated, `null` while that slide's photo is pending. */
export type Midia = (string | null)[]

export type JobCriado = {
  id: string
  status: string
  format: string
  idea: string
  slide_count: number
  copy: Copy | null
  media: Midia
  error: string | null
  restantes: number
}

export type JobView = Omit<JobCriado, "restantes"> & {
  brand_kit_id: string
  ig_account_id: string
  post_id: string | null
  ajustes: Ajustes
}

/** JSONB media into one bounded slot per slide: non-empty string or null. */
export function normalizarMidia(bruto: unknown, teto = 10): Midia {
  if (!Array.isArray(bruto)) return []
  const saida: Midia = []
  for (const v of bruto.slice(0, teto)) {
    saida.push(typeof v === "string" && v.trim() ? v.trim() : null)
  }
  return saida
}

const view = (r: {
  id: string; status: string; format: string; idea: string; slide_count: number
  copy: unknown; media: unknown; error: string | null; brand_kit_id: string; post_id: string | null
  ig_account_id: string; ajustes: unknown
}): JobView => ({
  id: r.id,
  status: r.status,
  format: r.format,
  idea: r.idea,
  slide_count: Number(r.slide_count),
  copy: (r.copy as Copy | null) ?? null,
  media: normalizarMidia(r.media),
  error: r.error,
  brand_kit_id: r.brand_kit_id,
  ig_account_id: r.ig_account_id,
  post_id: r.post_id,
  ajustes: lerAjustes(r.ajustes),
})

export type ModoJob = "zero" | "editavel"
export type QualidadeJob = "fast" | "pro"

/** What a job needs after the row exists, so the copy door can be asked. */
export type JobAberto = {
  jobId: string
  contaId: string
  formato: Formato
  marca: Marca
  ideia: string
  slides: number
}

/**
 * Validates and opens the row. The ceiling is debited by this INSERT — before any door is
 * called — so copy and campaign cannot spend a piece that was not counted. The editor's modes
 * reuse the same gate: one piece, one row, whatever the mode or the quality.
 */
export async function abrirJob(
  db: Db,
  actor: Actor,
  input: {
    accountId: string; brandKitId: string; format: string; idea: string; slideCount: number
    mode?: ModoJob; quality?: QualidadeJob
  },
): Promise<{ ok: true; aberto: JobAberto } | EstudioError> {
  const formato = formatoPorId(String(input.format))
  if (!formato) return { ok: false, status: 400, code: "bad_format", message: "format not supported" }
  // A photo piece has no headline and no draft: it is built by `gerarFotos`, which asks the
  // vision door first. Accepting it here would produce copy nobody reads.
  if (formato.destino === "foto") {
    return { ok: false, status: 400, code: "bad_format", message: "use the photo flow" }
  }

  const ideia = String(input.idea ?? "").trim().slice(0, 600)
  if (ideia.length < 3) return { ok: false, status: 400, code: "idea_required", message: "write the idea" }

  const slides = Math.min(10, Math.max(1, Math.round(Number(input.slideCount) || 1)))
  // A wide or printed piece is one sheet: a second slide has nowhere to go. A thread is the
  // opposite — one part would not be a thread, so it needs at least two. Stories take a sequence.
  if (slides > 1 && !aceitaVariosSlides(formato)) {
    return { ok: false, status: 400, code: "bad_slides", message: "this format holds one slide" }
  }
  if (!geraImagem(formato) && slides < 2) {
    return { ok: false, status: 400, code: "bad_slides", message: "a thread needs at least two parts" }
  }

  const contaId = String(input.accountId ?? "").slice(0, 40)
  const kitId = String(input.brandKitId ?? "").slice(0, 40)

  if (!(await contaVesteMarca(db, actor, contaId, kitId))) {
    return { ok: false, status: 404, code: "not_found", message: "account or brand not found" }
  }

  const kit = await kitDaMarca(db, actor, kitId)
  if (!kit) return { ok: false, status: 404, code: "not_found", message: "brand not found" }

  const teto = await tetoMensal(db)
  const modo: ModoJob = input.mode === "editavel" ? "editavel" : "zero"
  const qualidade: QualidadeJob = input.quality === "pro" ? "pro" : "fast"

  const criado = await db.query<{ id: string }>(
    `insert into generation_jobs (user_id, ig_account_id, brand_kit_id, format, idea, slide_count, mode, quality)
     select $1, $2, $3, $4, $5, $6, $7, $8
     where (select count(*) from generation_jobs
            where ig_account_id = $2 and created_at >= date_trunc('month', now())) < $9
     returning id`,
    [actor.userId, contaId, kitId, formato.id, ideia, slides, modo, qualidade, teto],
  )
  if (!criado.length) {
    return { ok: false, status: 402, code: "limit", message: "monthly ceiling reached" }
  }

  return { ok: true, aberto: { jobId: criado[0].id, contaId, formato, marca: marcaView(kit), ideia, slides } }
}

/**
 * Asks the copy door (~5 s) and writes the answer. A failure marks the job failed and keeps
 * the debit: the piece was spent on the attempt, and hiding that would let one owner retry
 * past the ceiling forever.
 */
async function escreverCopy(
  db: Db,
  aberto: JobAberto,
  deps: Deps,
): Promise<{ ok: true; copy: Copy } | EstudioError> {
  const { jobId, formato, marca, ideia, slides } = aberto
  // A thread has no photo and no caption: the copy door gets a different contract and a
  // different reader. Everything else — ceiling, ownership, status — is the same machine.
  const ehFio = !geraImagem(formato)
  const pedido = ehFio ? pedidoFio(marca, ideia, slides) : pedidoCopy(marca, formato, ideia, slides)

  try {
    const resposta = await deps.portas.texto(pedido)
    const copy = ehFio ? lerFio(resposta, slides) : lerCopy(resposta, slides)
    if (!copy) {
      await db.query(
        `update generation_jobs set status = 'failed', prompt = $2, error = $3 where id = $1`,
        [jobId, pedido, "the model did not answer in the expected shape"],
      )
      return { ok: false, status: 502, code: "bad_answer", message: "the model did not answer in the expected shape" }
    }
    await db.query(
      `update generation_jobs set status = 'copy', prompt = $2, copy = $3 where id = $1`,
      [jobId, pedido, JSON.stringify(copy)],
    )
    return { ok: true, copy }
  } catch (e) {
    const mensagem = String((e as Error).message ?? e).slice(0, 500)
    await db.query(`update generation_jobs set status = 'failed', prompt = $2, error = $3 where id = $1`, [jobId, pedido, mensagem])
    return { ok: false, status: 502, code: "door_failed", message: mensagem }
  }
}

/**
 * Creates the job, debits the ceiling, and asks the copy door in the same request (~5 s).
 * The art is a second call on purpose: the owner sees the text first and decides whether
 * the idea is worth a 30 s image.
 */
export async function criarJob(
  db: Db,
  actor: Actor,
  input: { accountId: string; brandKitId: string; format: string; idea: string; slideCount: number },
  deps: Deps = { portas: portasReais() },
): Promise<{ ok: true; job: JobCriado } | EstudioError> {
  const aberto = await abrirJob(db, actor, input)
  if (!aberto.ok) return aberto

  const { jobId, contaId, formato, ideia, slides } = aberto.aberto
  const escrito = await escreverCopy(db, aberto.aberto, deps)
  if (!escrito.ok) return escrito

  return {
    ok: true,
    job: {
      id: jobId, status: "copy", format: formato.id, idea: ideia, slide_count: slides,
      copy: escrito.copy, media: [], error: null, restantes: await restantes(db, contaId),
    },
  }
}

export type CampanhaCriada = { jobs: JobCriado[]; falhas: string[]; restantes: number }

/**
 * One idea, three formats, three pieces off the ceiling. Each format is its own job on
 * purpose: its own copy (a 1:1 headline cannot be the 4:5 headline), its own art, its own
 * draft. Nothing about the campaign is stored — the set is the rows it created.
 *
 * The campaign is paid upfront. A campaign that stops in the middle is a broken set, so the
 * ceiling is checked before the first row; each INSERT still counts, so a race cannot pass it.
 */
export async function criarCampanha(
  db: Db,
  actor: Actor,
  input: { accountId: string; brandKitId: string; idea: string },
  deps: Deps = { portas: portasReais() },
): Promise<{ ok: true; campanha: CampanhaCriada } | EstudioError> {
  const ideia = String(input.idea ?? "").trim().slice(0, 600)
  if (ideia.length < 3) return { ok: false, status: 400, code: "idea_required", message: "write the idea" }

  const contaId = String(input.accountId ?? "").slice(0, 40)
  const kitId = String(input.brandKitId ?? "").slice(0, 40)

  const livre = await restantes(db, contaId)
  if (livre < CAMPANHA_PECAS) {
    return {
      ok: false, status: 402, code: "limit",
      message: `a campaign needs ${CAMPANHA_PECAS} pieces, ${livre} left this month`,
    }
  }

  const abertos: JobAberto[] = []
  for (const formato of CAMPANHA) {
    const aberto = await abrirJob(db, actor, {
      accountId: contaId, brandKitId: kitId, format: formato, idea: ideia, slideCount: 1,
    })
    if (!aberto.ok) {
      // Take back the rows this campaign opened. None has copy yet, so deleting them is
      // enough to give the ceiling back — a half set is worse than a refusal.
      const ids = abertos.map((a) => a.jobId)
      if (ids.length) {
        await db.query(`delete from generation_jobs where id = any($1::uuid[]) and status = 'queued'`, [ids])
      }
      return aberto
    }
    abertos.push(aberto.aberto)
  }

  const respostas = await Promise.allSettled(abertos.map((a) => escreverCopy(db, a, deps)))
  const jobs: JobCriado[] = []
  const falhas: string[] = []
  respostas.forEach((r, i) => {
    const a = abertos[i]
    const valor = r.status === "fulfilled" ? r.value : null
    if (valor?.ok) {
      jobs.push({
        id: a.jobId, status: "copy", format: a.formato.id, idea: a.ideia, slide_count: a.slides,
        copy: valor.copy, media: [], error: null, restantes: 0,
      })
      return
    }
    const motivo = valor ? valor.message : String((r as PromiseRejectedResult).reason ?? "")
    falhas.push(`${a.formato.id}: ${motivo.slice(0, 160)}`)
  })

  if (!jobs.length) {
    return { ok: false, status: 502, code: "door_failed", message: falhas.join(" · ").slice(0, 500) }
  }

  const livreFinal = await restantes(db, contaId)
  return {
    ok: true,
    campanha: { jobs: jobs.map((j) => ({ ...j, restantes: livreFinal })), falhas, restantes: livreFinal },
  }
}

/**
 * The pieces that can become another piece. A job only qualifies once it has text and a
 * photo: adapting a half-piece would copy an empty canvas. Print counts — a poster can
 * become a feed post and the other way around, because both are canvases.
 */
export type JobResumo = {
  id: string
  format: string
  idea: string
  slide_count: number
  copy: Copy | null
  media: Midia
  created_at: string
}

export async function listarAdaptaveis(
  db: Db,
  actor: Actor,
  brandKitId: string,
  limite = 12,
): Promise<JobResumo[]> {
  const linhas = await db.query<{
    id: string; format: string; idea: string; slide_count: number
    copy: unknown; media: unknown; created_at: string | Date
  }>(
    `select id, format, idea, slide_count, copy, media, created_at
     from generation_jobs
     where user_id = $1 and brand_kit_id = $2 and jsonb_array_length(media) > 0
     order by created_at desc
     limit 60`,
    [actor.userId, String(brandKitId ?? "").slice(0, 40)],
  )

  const vistas: JobResumo[] = []
  for (const l of linhas) {
    const formato = formatoPorId(l.format)
    if (!formato || !componivel(formato)) continue
    vistas.push({
      id: l.id,
      format: l.format,
      idea: l.idea,
      slide_count: Number(l.slide_count),
      copy: (l.copy as Copy | null) ?? null,
      media: normalizarMidia(l.media),
      created_at: l.created_at instanceof Date ? l.created_at.toISOString() : String(l.created_at),
    })
    if (vistas.length >= Math.min(24, Math.max(1, Math.round(limite)))) break
  }
  return vistas
}

/**
 * One piece, another canvas. The copy and the photo are copied, never regenerated: no door
 * is called, so the job does not count against the monthly ceiling — `usadasNoMes` skips
 * rows with a `source_job_id`.
 *
 * The new slides are the source slides clipped to what the destination holds. A 1.91:1 or a
 * printed sheet is one, so a three-slide carousel becomes one slide instead of a set the
 * destination cannot carry. The nudges do not travel: a 40 px offset is meaningful only on
 * the canvas it was measured on.
 */
export async function adaptarJob(
  db: Db,
  actor: Actor,
  input: { jobId: string; brandKitId: string; format: string },
): Promise<{ ok: true; job: JobCriado } | EstudioError> {
  const id = String(input.jobId ?? "").slice(0, 40)
  const kitId = String(input.brandKitId ?? "").slice(0, 40)

  const [origem] = await db.query<{
    id: string; ig_account_id: string; format: string; idea: string; slide_count: number
    copy: unknown; media: unknown
  }>(
    `select id, ig_account_id, format, idea, slide_count, copy, media
     from generation_jobs where id = $1 and user_id = $2 and brand_kit_id = $3`,
    [id, actor.userId, kitId],
  )
  if (!origem) return { ok: false, status: 404, code: "not_found", message: "piece not found" }

  const fonte = formatoPorId(origem.format)
  if (!fonte || !componivel(fonte)) {
    return { ok: false, status: 400, code: "no_art", message: "this piece has no canvas" }
  }

  const destino = formatoPorId(String(input.format ?? ""))
  if (!destino || !componivel(destino)) {
    return { ok: false, status: 400, code: "bad_format", message: "format not supported" }
  }
  if (destino.id === fonte.id) {
    return { ok: false, status: 400, code: "same_format", message: "pick another canvas" }
  }

  const copy = (origem.copy as Copy | null) ?? null
  const media = normalizarMidia(origem.media)
  if (!copy || !copy.slides.length || !media.some(Boolean)) {
    return { ok: false, status: 409, code: "not_ready", message: "the piece has no text or photo" }
  }

  const slides = umaPeca(destino) ? 1 : Math.max(1, Math.min(Number(origem.slide_count) || 1, copy.slides.length))
  const recortada: Copy = { ...copy, slides: copy.slides.slice(0, slides) }

  const [novo] = await db.query<{ id: string }>(
    `insert into generation_jobs
       (user_id, ig_account_id, brand_kit_id, format, idea, slide_count, status, copy, media, source_job_id)
     values ($1, $2, $3, $4, $5, $6, 'art', $7, $8, $9)
     returning id`,
    [
      actor.userId, origem.ig_account_id, kitId, destino.id, origem.idea, slides,
      JSON.stringify(recortada), JSON.stringify(media), origem.id,
    ],
  )

  return {
    ok: true,
    job: {
      id: novo.id, status: "art", format: destino.id, idea: origem.idea, slide_count: slides,
      copy: recortada, media, error: null, restantes: await restantes(db, origem.ig_account_id),
    },
  }
}

export async function lerJob(db: Db, actor: Actor, id: string): Promise<JobView | null> {
  const [linha] = await db.query<{
    id: string; status: string; format: string; idea: string; slide_count: number
    copy: unknown; media: unknown; error: string | null; brand_kit_id: string; post_id: string | null
    ig_account_id: string; ajustes: unknown
  }>(
    `select id, status, format, idea, slide_count, copy, media, error, brand_kit_id, post_id, ig_account_id, ajustes
     from generation_jobs where id = $1 and user_id = $2`,
    [id, actor.userId],
  )
  if (!linha) return null
  return view(linha)
}

/**
 * Saves the owner's nudges. Only a piece that has a canvas accepts them: a thread is text
 * and a photo is only the photo. The clamps live in `lerAjustes`, so a junk payload degrades
 * to "no nudge" instead of a piece with a box off the sheet.
 */
export async function salvarAjustes(
  db: Db,
  actor: Actor,
  input: { id: string; ajustes: unknown },
): Promise<{ ok: true; ajustes: Ajustes } | EstudioError> {
  const id = String(input.id ?? "").slice(0, 40)
  const [job] = await db.query<{ format: string }>(
    `select format from generation_jobs where id = $1 and user_id = $2`,
    [id, actor.userId],
  )
  if (!job) return { ok: false, status: 404, code: "not_found", message: "job not found" }

  const formato = formatoPorId(job.format)
  if (!formato || !componivel(formato)) {
    return { ok: false, status: 400, code: "no_art", message: "this format has no canvas" }
  }

  const ajustes = lerAjustes(input.ajustes)
  await db.query(
    `update generation_jobs set ajustes = $3 where id = $1 and user_id = $2`,
    [id, actor.userId, JSON.stringify(ajustes)],
  )
  return { ok: true, ajustes }
}

/** The draft exists: the job points at it, so the panel can trace a post back to the idea. */
export async function marcarRascunho(db: Db, actor: Actor, id: string, postId: string): Promise<boolean> {
  const linhas = await db.query<{ id: string }>(
    `update generation_jobs set post_id = $3, status = 'ready'
     where id = $1 and user_id = $2 returning id`,
    [id, actor.userId, postId],
  )
  return linhas.length > 0
}

/** Ceiling for one art call: four slides, two image calls in flight at once. */
export const MAX_SLIDES_ARTE = 4
const PARALELO_ARTE = 2

/** 1 MB per slide photo, checked in the browser before compressing and again at the upload. */
export const FOTO_SLIDE_MAX_BYTES = 1024 * 1024

export type ArteCriada = {
  /** One slot per slide: URL or null while that slide's photo is pending. */
  media: Midia
  status: string
  /** 0-based slide indexes without their own photo; the screen falls back to `media[0]`. */
  pendentes: number[]
}

/**
 * One photo per slide, up to four slides, two image calls in flight. Each slide's copy may
 * carry its own `image` brief and `direction`; a slide without them falls back to the job's
 * idea. Slots persist as they land, so a partial failure keeps the URLs already paid for
 * and leaves only the missing slides pending; a total failure goes back to `copy` without
 * spending another piece from the monthly ceiling.
 *
 * The job is claimed before any door call. A second tab gets `art_running` instead of
 * paying a second round of calls, and a crash leaves the claim retryable after two minutes.
 */
export async function gerarArtes(
  db: Db,
  actor: Actor,
  input: { id: string },
  deps: Deps = { portas: portasReais() },
): Promise<{ ok: true; arte: ArteCriada } | EstudioError> {
  const id = String(input.id ?? "").slice(0, 40)

  const [job] = await db.query<{
    id: string; status: string; format: string; idea: string; copy: unknown
    media: unknown; brand_kit_id: string; slide_count: number
  }>(
    `select id, status, format, idea, copy, media, brand_kit_id, slide_count
     from generation_jobs where id = $1 and user_id = $2`,
    [id, actor.userId],
  )
  if (!job) return { ok: false, status: 404, code: "not_found", message: "job not found" }

  const copy = (job.copy as Copy | null) ?? null
  if (!copy || !copy.slides?.length) {
    return { ok: false, status: 409, code: "copy_required", message: "the job has no text yet" }
  }

  const formato = formatoPorId(job.format)
  if (!formato) return { ok: false, status: 400, code: "bad_format", message: "format not supported" }
  if (!componivel(formato)) {
    return { ok: false, status: 400, code: "no_art", message: "this format has no canvas" }
  }

  const n = Math.max(1, Math.min(MAX_SLIDES_ARTE, Number(job.slide_count) || 1, copy.slides.length))
  const existente = normalizarMidia(job.media)
  const urls: Midia = Array.from({ length: n }, (_, i) => existente[i] ?? null)

  if (urls.every((u): u is string => Boolean(u))) {
    return { ok: true, arte: { media: urls, status: job.status, pendentes: [] } }
  }

  const kit = await kitDaMarca(db, actor, job.brand_kit_id)
  if (!kit) return { ok: false, status: 404, code: "not_found", message: "brand not found" }

  const reivindicado = await db.query<{ id: string }>(
    `update generation_jobs set status = 'art', error = null
     where id = $1 and user_id = $2
       and (status in ('copy', 'failed') or (status = 'art' and updated_at < now() - interval '2 minutes'))
     returning id`,
    [id, actor.userId],
  )
  if (!reivindicado.length) {
    return { ok: false, status: 409, code: "art_running", message: "the art is already being drawn" }
  }

  const marca = marcaView(kit)
  const faltam = urls.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0)
  let cursor = 0
  let ultimoErro = ""
  let ultimoPedido = ""
  const pendentesAgora = () => urls.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0)

  const persistir = async (status: string, erro: string | null) => {
    await db.query(
      `update generation_jobs set status = $3, media = $4, prompt = $5, error = $6
       where id = $1 and user_id = $2`,
      [id, actor.userId, status, JSON.stringify(urls), ultimoPedido || null, erro],
    )
  }

  const trabalhar = async () => {
    for (;;) {
      const idx = faltam[cursor++]
      if (idx === undefined) return
      const slide = copy.slides[idx]
      const cena = (slide?.image ?? "").trim() || job.idea
      const pedido = pedidoArte(marca, formato, cena, idx + 1, n, slide?.direction ?? "")
      ultimoPedido = pedido
      try {
        const url = (await deps.portas.imagem(pedido)).trim()
        if (!url) throw new Error("the image door returned an empty URL")
        urls[idx] = url
        // Persist each landing slot: a crash mid-carousel keeps the photos already paid for.
        await persistir("art", null)
      } catch (e) {
        ultimoErro = String((e as Error).message ?? e).slice(0, 500)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(PARALELO_ARTE, faltam.length) }, trabalhar))

  const ainda = pendentesAgora()
  if (!urls.some(Boolean)) {
    const mensagem = ultimoErro || "the image door failed"
    await db.query(
      `update generation_jobs set status = 'copy', media = '[]'::jsonb, error = $3
       where id = $1 and user_id = $2`,
      [id, actor.userId, mensagem],
    )
    return { ok: false, status: 502, code: "door_failed", message: mensagem }
  }
  if (ainda.length) {
    const mensagem = `slides sem foto: ${ainda.map((i) => i + 1).join(", ")}${ultimoErro ? ` — ${ultimoErro}` : ""}`.slice(0, 500)
    await persistir("copy", mensagem)
    return { ok: true, arte: { media: urls, status: "copy", pendentes: ainda } }
  }
  await persistir("art", null)
  return { ok: true, arte: { media: urls, status: "art", pendentes: [] } }
}

const ROTA_FOTO_SLIDE = /^\/api\/estudio\/doc-imagem\/[0-9a-f-]{36}$/i

/**
 * A photo the owner uploaded for one slide. The bytes already went through the browser's
 * 1 MB compression and `/api/estudio/doc-imagem`; here only the route URL of our own store
 * is accepted, so `media` can never point at a foreign address.
 */
export async function salvarFotoSlide(
  db: Db,
  actor: Actor,
  input: { id: string; indice: number; url: string },
): Promise<{ ok: true; arte: ArteCriada } | EstudioError> {
  const id = String(input.id ?? "").slice(0, 40)
  const indice = Number(input.indice)
  const url = String(input.url ?? "").trim().slice(0, 120)
  if (!Number.isInteger(indice) || indice < 0 || indice >= MAX_SLIDES_ARTE) {
    return { ok: false, status: 400, code: "bad_index", message: "slide index out of range" }
  }
  if (!ROTA_FOTO_SLIDE.test(url)) {
    return { ok: false, status: 400, code: "bad_url", message: "photo must come from the studio image store" }
  }

  const [job] = await db.query<{
    status: string; format: string; copy: unknown; media: unknown; slide_count: number
  }>(
    `select status, format, copy, media, slide_count
     from generation_jobs where id = $1 and user_id = $2`,
    [id, actor.userId],
  )
  if (!job) return { ok: false, status: 404, code: "not_found", message: "job not found" }

  const formato = formatoPorId(job.format)
  if (!formato || !componivel(formato)) {
    return { ok: false, status: 400, code: "no_art", message: "this format has no canvas" }
  }
  const copy = (job.copy as Copy | null) ?? null
  if (!copy || !copy.slides?.length) {
    return { ok: false, status: 409, code: "copy_required", message: "the job has no text yet" }
  }
  const n = Math.max(1, Math.min(MAX_SLIDES_ARTE, Number(job.slide_count) || 1, copy.slides.length))
  if (indice >= n) {
    return { ok: false, status: 400, code: "bad_index", message: "slide index out of range" }
  }

  const urls = normalizarMidia(job.media)
  while (urls.length < n) urls.push(null)
  urls[indice] = url
  const ainda = urls.slice(0, n).map((u, i) => (u ? -1 : i)).filter((i) => i >= 0)
  const status = job.status === "ready" ? "ready" : ainda.length ? "copy" : "art"
  await db.query(
    `update generation_jobs set status = $3, media = $4 where id = $1 and user_id = $2`,
    [id, actor.userId, status, JSON.stringify(urls)],
  )
  return { ok: true, arte: { media: urls, status, pendentes: ainda } }
}

/** The formats the studio offers, in the order the pill selector shows them. */
export const FORMATOS_ESTUDIO = Object.values(FORMATOS)
