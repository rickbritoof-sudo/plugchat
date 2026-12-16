import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { adaptarJob, criarJob, gerarArtes, lerJob, listarAdaptaveis, restantes, salvarAjustes, usadasNoMes } from "./jobs"
import type { Portas } from "./portas"

const COPY = {
  headline: "Sexta começa com pão quente",
  slides: [
    { headline: "Do forno às 6h", body: "Fermentação natural, sem pressa.", cta: "Passe por aqui" },
    { headline: "Pão de fermentação lenta", body: "Trinta e seis horas de espera.", cta: "Peça o seu" },
    { headline: "Café coado", body: "Do lado do forno.", cta: "Sente-se" },
  ],
  caption: "Nesta sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro", "#PaoQuente"],
}

/** A door that answers instantly. Adapting must never touch it, so a call is a failure. */
function porta() {
  let chamadas = 0
  const portas: Portas = {
    texto: async () => { chamadas++; return JSON.stringify(COPY) },
    imagem: async () => { chamadas++; return "https://cdn.example.com/arte.png" },
  }
  return { portas, chamadas: () => chamadas }
}

describe("adaptar peça", () => {
  let db: Db
  let actor: Actor
  let outro: Actor
  let conta: string
  let kit: string
  let portas: Portas
  let chamadas: () => number

  const usuario = async (email: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ($1, 'x', 'America/Sao_Paulo') returning id`,
      [email],
    )
    return row.id
  }

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
    const um = await usuario("dono@exemplo.br")
    const dois = await usuario("outro@exemplo.br")
    actor = { userId: um, keyId: null, keyName: "panel" }
    outro = { userId: dois, keyId: null, keyName: "panel" }

    const [contaRow] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, 'padaria_ig', 'padaria_ig', $2, now() + interval '30 days') returning id`,
      [um, new Uint8Array([1, 2, 3])],
    )
    conta = contaRow.id

    const marca = await createBrandKit(db, actor, {
      name: "Padaria do Bairro",
      tone: "direta e calorosa",
      language: "pt",
      colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
    })
    if (!marca.ok) throw new Error(marca.message)
    kit = marca.kit.id
    const vinculo = await linkBrandAccounts(db, actor, kit, [conta])
    if (!vinculo.ok) throw new Error(vinculo.message)

    const feito = porta()
    portas = feito.portas
    chamadas = feito.chamadas
  })

  /** A generated piece with text and photo — the only kind adapt accepts. */
  const peca = async (formato = "feed-4x5", slides = 3) => {
    const r = await criarJob(
      db, actor,
      { accountId: conta, brandKitId: kit, format: formato, idea: "sexta, pão quente às 6h", slideCount: slides },
      { portas },
    )
    if (!r.ok) throw new Error(r.message)
    const arte = await gerarArtes(db, actor, { id: r.job.id }, { portas })
    if (!arte.ok) throw new Error(arte.message)
    return r.job.id
  }

  it("copia texto e foto para outro canvas, sem chamar porta e sem gastar teto", async () => {
    const origem = await peca("feed-4x5", 3)
    expect(await usadasNoMes(db, conta)).toBe(1)
    expect(await restantes(db, conta)).toBe(19)
    const antes = chamadas()

    const r = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "feed-1x1" })
    if (!r.ok) throw new Error(r.message)

    expect(r.job.format).toBe("feed-1x1")
    expect(r.job.status).toBe("art")
    expect(r.job.copy?.slides.map((s) => s.headline)).toEqual([
      "Do forno às 6h", "Pão de fermentação lenta", "Café coado",
    ])
    expect(r.job.media).toEqual(["https://cdn.example.com/arte.png", "https://cdn.example.com/arte.png", "https://cdn.example.com/arte.png"])
    expect(r.job.restantes).toBe(19)

    // No door was called by the adaptation, and the ceiling still counts one piece.
    expect(chamadas()).toBe(antes)
    expect(await usadasNoMes(db, conta)).toBe(1)

    const [linha] = await db.query<{ source_job_id: string; ig_account_id: string; copy: unknown; media: unknown }>(
      `select source_job_id, ig_account_id, copy, media from generation_jobs where id = $1`,
      [r.job.id],
    )
    expect(linha.source_job_id).toBe(origem)
    expect(linha.ig_account_id).toBe(conta)
    expect((linha.copy as typeof COPY).caption).toBe(COPY.caption)
    expect(linha.media).toEqual(["https://cdn.example.com/arte.png", "https://cdn.example.com/arte.png", "https://cdn.example.com/arte.png"])
  })

  it("a peça nova abre com os ajustes vazios, mesmo que a original tenha sido movida", async () => {
    const origem = await peca("feed-4x5", 1)
    await salvarAjustes(db, actor, { id: origem, ajustes: { texto: { dx: 0, dy: -180 } } })

    const r = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "print-a5" })
    if (!r.ok) throw new Error(r.message)

    const nova = await lerJob(db, actor, r.job.id)
    expect(nova?.ajustes).toEqual({})
    const velha = await lerJob(db, actor, origem)
    expect(velha?.ajustes).toEqual({ texto: { dx: 0, dy: -180 } })
  })

  it("um carrossel de três slides vira um slide no formato largo e no impresso", async () => {
    const origem = await peca("feed-4x5", 3)

    const largo = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "feed-191x100" })
    if (!largo.ok) throw new Error(largo.message)
    expect(largo.job.slide_count).toBe(1)
    expect(largo.job.copy?.slides).toHaveLength(1)

    const folheto = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "print-a5" })
    if (!folheto.ok) throw new Error(folheto.message)
    expect(folheto.job.slide_count).toBe(1)
    expect(folheto.job.copy?.slides).toHaveLength(1)
  })

  it("recusa o mesmo formato, um formato sem canvas e uma peça sem foto", async () => {
    const origem = await peca("feed-4x5", 1)

    const mesmo = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "feed-4x5" })
    expect(!mesmo.ok && mesmo.code).toBe("same_format")

    const semCanvas = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "text-fio" })
    expect(!semCanvas.ok && semCanvas.code).toBe("bad_format")

    const foto = await adaptarJob(db, actor, { jobId: origem, brandKitId: kit, format: "foto-4x5" })
    expect(!foto.ok && foto.code).toBe("bad_format")

    // A job that never got a photo cannot be adapted: there is nothing to copy.
    const semArte = await criarJob(
      db, actor,
      { accountId: conta, brandKitId: kit, format: "feed-1x1", idea: "sem foto ainda", slideCount: 1 },
      { portas },
    )
    if (!semArte.ok) throw new Error(semArte.message)
    const vazia = await adaptarJob(db, actor, { jobId: semArte.job.id, brandKitId: kit, format: "feed-4x5" })
    expect(!vazia.ok && vazia.code).toBe("not_ready")
  })

  it("a peça de outra pessoa não adapta, e a marca precisa bater", async () => {
    const origem = await peca("feed-4x5", 1)

    const alheia = await adaptarJob(db, outro, { jobId: origem, brandKitId: kit, format: "feed-1x1" })
    expect(!alheia.ok && alheia.status).toBe(404)

    const outraMarca = await adaptarJob(db, actor, { jobId: origem, brandKitId: crypto.randomUUID(), format: "feed-1x1" })
    expect(!outraMarca.ok && outraMarca.status).toBe(404)
  })

  it("a lista só mostra peças com foto e canvas, da marca pedida", async () => {
    const pronta = await peca("feed-4x5", 1)
    await criarJob(
      db, actor,
      { accountId: conta, brandKitId: kit, format: "feed-1x1", idea: "sem foto ainda", slideCount: 1 },
      { portas },
    )

    const lista = await listarAdaptaveis(db, actor, kit)
    expect(lista.map((j) => j.id)).toEqual([pronta])
    expect(lista[0].media).toHaveLength(1)
    expect(lista[0].copy?.headline).toBe(COPY.headline)

    // Another owner sees nothing, even with the right brand id.
    expect(await listarAdaptaveis(db, outro, kit)).toEqual([])
  })
})
