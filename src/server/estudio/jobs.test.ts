import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { criarJob, gerarArte, lerJob, marcarRascunho, restantes, salvarAjustes, tetoMensal, usadasNoMes } from "./jobs"
import type { Portas } from "./portas"

const COPY = {
  headline: "Sexta começa com pão quente",
  slides: [{ headline: "Do forno às 6h", body: "Fermentação natural, sem pressa.", cta: "Passe por aqui" }],
  caption: "Nesta sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro", "#PaoQuente"],
}

/** A door that answers instantly. `respostas` lets a test choose the text of each call. */
function porta(respostas: string[] = [JSON.stringify(COPY)]) {
  const pedidos: string[] = []
  let i = 0
  const portas: Portas = {
    texto: async (pedido) => {
      pedidos.push(pedido)
      const r = respostas[Math.min(i++, respostas.length - 1)]
      if (r.startsWith("ERRO:")) throw new Error(r.slice(5))
      return r
    },
    imagem: async () => "https://cdn.example.com/arte.png",
  }
  return { portas, pedidos }
}

describe("studio jobs", () => {
  let db: Db
  let actor: Actor
  let outro: Actor
  let conta: string
  let kit: string

  const usuario = async (email: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ($1, 'x', 'America/Sao_Paulo') returning id`,
      [email],
    )
    return row.id
  }

  const contaNova = async (userId: string, username: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, $2, $2, $3, now() + interval '30 days') returning id`,
      [userId, username, new Uint8Array([1, 2, 3])],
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
    conta = await contaNova(um, "padaria_ig")

    const marca = await createBrandKit(db, actor, {
      name: "Padaria do Bairro",
      tone: "direta e calorosa",
      language: "pt",
      colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
      safeZones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
    })
    if (!marca.ok) throw new Error(marca.message)
    kit = marca.kit.id
    const vinculo = await linkBrandAccounts(db, actor, kit, [conta])
    if (!vinculo.ok) throw new Error(vinculo.message)
  })

  const base = () => ({ accountId: conta, brandKitId: kit, format: "feed-4x5", idea: "sexta, pão quente às 6h", slideCount: 1 })

  it("uma ideia vira copy com o contrato da marca na frente do pedido", async () => {
    const { portas, pedidos } = porta()
    const r = await criarJob(db, actor, base(), { portas })
    if (!r.ok) throw new Error(r.message)

    expect(r.job.status).toBe("copy")
    expect(r.job.copy?.headline).toBe(COPY.headline)
    expect(r.job.copy?.hashtags).toEqual(COPY.hashtags)
    expect(r.job.restantes).toBe(19)

    // The model must receive the brand, the format and the safe zone — not just the idea.
    const pedido = pedidos[0]
    expect(pedido).toContain("Marca: Padaria do Bairro")
    expect(pedido).toContain("Zona segura: topo 8% · base 26% · laterais 6%")
    expect(pedido).toContain("Formato: 1080×1350 (4:5)")
    expect(pedido).toContain("Idioma da peça: pt")
    expect(pedido).toContain("Pauta: sexta, pão quente às 6h")
    expect(pedido).toContain("JSON estrito")

    const salvo = await db.query<{ prompt: string; status: string }>(
      `select prompt, status from generation_jobs where id = $1`, [r.job.id],
    )
    expect(salvo[0].status).toBe("copy")
    expect(salvo[0].prompt).toBe(pedido)
  })

  it("debita o teto e recusa a peça seguinte", async () => {
    await db.query(`update app_settings set value = '1' where key = 'estudio.teto_mensal'`)
    const { portas } = porta()

    const um = await criarJob(db, actor, base(), { portas })
    expect(um.ok).toBe(true)
    expect(await usadasNoMes(db, conta)).toBe(1)
    expect(await restantes(db, conta)).toBe(0)

    const dois = await criarJob(db, actor, { ...base(), idea: "outra ideia" }, { portas })
    expect(!dois.ok && dois.status).toBe(402)
    expect(!dois.ok && dois.code).toBe("limit")
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("duas abas ao mesmo tempo gastam uma peça só", async () => {
    await db.query(`update app_settings set value = '1' where key = 'estudio.teto_mensal'`)
    const { portas } = porta()
    const [a, b] = await Promise.all([
      criarJob(db, actor, { ...base(), idea: "ideia A" }, { portas }),
      criarJob(db, actor, { ...base(), idea: "ideia B" }, { portas }),
    ])
    const oks = [a, b].filter((r) => r.ok).length
    expect(oks).toBe(1)
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("não deixa gerar para conta que não veste a marca", async () => {
    const alheia = await contaNova(actor.userId, "outra_ig")
    const { portas } = porta()
    const r = await criarJob(db, actor, { ...base(), accountId: alheia }, { portas })
    expect(!r.ok && r.status).toBe(404)
    expect(await usadasNoMes(db, alheia)).toBe(0)

    const doOutro = await contaNova(outro.userId, "invasor")
    const r2 = await criarJob(db, outro, base(), { portas })
    expect(!r2.ok && r2.status).toBe(404)
    expect(await usadasNoMes(db, doOutro)).toBe(0)
  })

  it("recusa formato inventado, ideia vazia e carrossel em 1,91:1", async () => {
    const { portas } = porta()
    const formato = await criarJob(db, actor, { ...base(), format: "story-9x16" }, { portas })
    expect(!formato.ok && formato.code).toBe("bad_format")

    const ideia = await criarJob(db, actor, { ...base(), idea: "  " }, { portas })
    expect(!ideia.ok && ideia.code).toBe("idea_required")

    const largo = await criarJob(db, actor, { ...base(), format: "feed-191x100", slideCount: 3 }, { portas })
    expect(!largo.ok && largo.code).toBe("bad_slides")
  })

  it("aceita cartaz, flyer e encarte, e recusa carrossel neles", async () => {
    for (const format of ["print-a3", "print-a5", "print-a4p"]) {
      const { portas } = porta()
      const dois = await criarJob(db, actor, { ...base(), format, slideCount: 2 }, { portas })
      expect(!dois.ok && dois.code, `${format} aceitou dois slides`).toBe("bad_slides")

      const um = await criarJob(db, actor, { ...base(), format, slideCount: 1 }, { portas })
      if (!um.ok) throw new Error(`${format}: ${um.message}`)
      expect(um.job.format).toBe(format)
      expect(um.job.slide_count).toBe(1)
    }
  })

  it("o fio pede partes de texto e nunca pede foto", async () => {
    const partes = { partes: ["O pão sai às 6h.", "Fermentação natural, sem pressa.", "Traga o café."] }
    const { portas, pedidos } = porta([JSON.stringify(partes)])
    const r = await criarJob(db, actor, { ...base(), format: "text-fio", slideCount: 5 }, { portas })
    if (!r.ok) throw new Error(r.message)

    expect(r.job.copy?.slides.map((s) => s.headline)).toEqual(partes.partes)
    expect(pedidos[0]).toContain("Partes: 5.")
    expect(pedidos[0]).not.toContain("Zona segura")

    const arte = await gerarArte(db, actor, { id: r.job.id }, { portas })
    expect(!arte.ok && arte.code).toBe("no_art")
    // And the art door was never called.
    expect(pedidos).toHaveLength(1)
  })

  it("o fio exige ao menos duas partes", async () => {
    const { portas } = porta()
    const r = await criarJob(db, actor, { ...base(), format: "text-fio", slideCount: 1 }, { portas })
    expect(!r.ok && r.code).toBe("bad_slides")
  })

  it("o formato de foto não entra pelo caminho da copy", async () => {
    const { portas, pedidos } = porta()
    const r = await criarJob(db, actor, { ...base(), format: "foto-4x5" }, { portas })
    expect(!r.ok && r.code).toBe("bad_format")
    expect(pedidos).toHaveLength(0)
    expect(await restantes(db, conta)).toBe(20)
  })

  it("a arte recusa formato sem canvas antes de chamar a porta", async () => {
    const { portas } = porta()
    const criado = await criarJob(db, actor, base(), { portas })
    if (!criado.ok) throw new Error(criado.message)
    await db.query(`update generation_jobs set format = 'foto-4x5' where id = $1`, [criado.job.id])

    let chamou = 0
    const r = await gerarArte(db, actor, { id: criado.job.id }, {
      portas: { texto: portas.texto, imagem: async () => { chamou++; return "https://cdn.example.com/x.png" } },
    })
    expect(!r.ok && r.code).toBe("no_art")
    expect(chamou).toBe(0)
  })

  it("marca o job como failed quando a porta devolve lixo ou erro", async () => {
    const lixo = porta(["desculpe, não posso ajudar"])
    const r = await criarJob(db, actor, base(), { portas: lixo.portas })
    expect(!r.ok && r.code).toBe("bad_answer")
    const [linha] = await db.query<{ status: string; error: string }>(
      `select status, error from generation_jobs order by created_at desc limit 1`)
    expect(linha.status).toBe("failed")
    expect(linha.error).toContain("expected shape")

    const falha = porta(["ERRO:porta chat esgotou as tentativas: 429"])
    const r2 = await criarJob(db, actor, { ...base(), idea: "outra pauta" }, { portas: falha.portas })
    expect(!r2.ok && r2.code).toBe("door_failed")
  })

  it("a peça gasta o teto mesmo quando a porta falha", async () => {
    // The ceiling is a brake on cost, and a failed call still costs a call.
    const falha = porta(["ERRO:timeout"])
    await criarJob(db, actor, base(), { portas: falha.portas })
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("o job é do dono: outra instalação não lê nem conclui", async () => {
    const { portas } = porta()
    const r = await criarJob(db, actor, base(), { portas })
    if (!r.ok) throw new Error(r.message)

    expect(await lerJob(db, outro, r.job.id)).toBeNull()
    expect(await marcarRascunho(db, outro, r.job.id, "00000000-0000-0000-0000-000000000001")).toBe(false)

    const meu = await lerJob(db, actor, r.job.id)
    expect(meu?.idea).toBe("sexta, pão quente às 6h")
    expect(await restantes(db, conta)).toBe(19)
  })

  it("aponta o job para o rascunho que nasceu dele", async () => {
    const { portas } = porta()
    const r = await criarJob(db, actor, base(), { portas })
    if (!r.ok) throw new Error(r.message)

    const [post] = await db.query<{ id: string }>(
      `insert into social_posts (ig_account_id, user_id, type, caption, hashtags, status, created_by)
       values ($1, $2, 'text', 'legenda', '#tag', 'draft', 'panel') returning id`,
      [conta, actor.userId],
    )
    expect(await marcarRascunho(db, actor, r.job.id, post.id)).toBe(true)
    const depois = await lerJob(db, actor, r.job.id)
    expect(depois?.status).toBe("ready")
    expect(depois?.post_id).toBe(post.id)

    // deleting the draft unlinks the job instead of deleting it
    await db.query(`delete from social_posts where id = $1`, [post.id])
    expect((await lerJob(db, actor, r.job.id))?.post_id).toBeNull()
  })

  it("o teto padrão da migração é 20", async () => {
    expect(await tetoMensal(db)).toBe(20)
  })

  describe("a arte", () => {
    /** A door that counts image calls, so "asked twice" is a number, not a guess. */
    function portaDaArte(arte: string | Error = "https://cdn.example.com/arte.png") {
      const pedidos: string[] = []
      let chamadas = 0
      const portas: Portas = {
        texto: async () => JSON.stringify(COPY),
        imagem: async (pedido) => {
          chamadas++
          pedidos.push(pedido)
          if (arte instanceof Error) throw arte
          return arte
        },
      }
      return { portas, pedidos, chamadas: () => chamadas }
    }

    const peca = async () => {
      const { portas } = porta()
      const r = await criarJob(db, actor, base(), { portas })
      if (!r.ok) throw new Error(r.message)
      return r.job.id
    }

    it("pede uma foto por peça, com a marca e a cena na frente do pedido", async () => {
      const id = await peca()
      const { portas, pedidos } = portaDaArte()
      const r = await gerarArte(db, actor, { id }, { portas })
      if (!r.ok) throw new Error(r.message)

      expect(r.arte.status).toBe("art")
      expect(r.arte.media).toEqual(["https://cdn.example.com/arte.png"])
      expect(pedidos).toHaveLength(1)
      expect(pedidos[0]).toContain("Marca: Padaria do Bairro")
      expect(pedidos[0]).toContain("Cena: sexta, pão quente às 6h")
      expect(pedidos[0]).toContain("Formato: 1080×1350 (4:5)")
      expect(pedidos[0]).toContain("sem letras")

      const salvo = await lerJob(db, actor, id)
      expect(salvo?.status).toBe("art")
      expect(salvo?.media).toEqual(["https://cdn.example.com/arte.png"])
    })

    it("a segunda chamada devolve a mesma foto sem pagar outra espera", async () => {
      const id = await peca()
      const { portas, chamadas } = portaDaArte()
      const um = await gerarArte(db, actor, { id }, { portas })
      const dois = await gerarArte(db, actor, { id }, { portas })
      if (!um.ok || !dois.ok) throw new Error("arte falhou")

      expect(chamadas()).toBe(1)
      expect(dois.arte.media).toEqual(um.arte.media)
    })

    it("porta que falha devolve o job para copy e não cobra outra peça", async () => {
      const id = await peca()
      const { portas } = portaDaArte(new Error("a porta caiu"))
      const r = await gerarArte(db, actor, { id }, { portas })
      if (r.ok) throw new Error("deveria falhar")
      expect(r.code).toBe("door_failed")

      const salvo = await lerJob(db, actor, id)
      expect(salvo?.status).toBe("copy")
      expect(salvo?.media).toEqual([])
      expect(salvo?.error).toContain("a porta caiu")
      // The failed photo is not a new piece: the ceiling stays where the copy left it.
      expect(await usadasNoMes(db, conta)).toBe(1)
    })

    it("job sem texto não pede foto", async () => {
      const { portas } = porta(["ERRO:modelo fora do ar"])
      const falhou = await criarJob(db, actor, base(), { portas })
      expect(falhou.ok).toBe(false)
      const [linha] = await db.query<{ id: string }>(
        `select id from generation_jobs where user_id = $1 limit 1`, [actor.userId],
      )
      const { portas: arte } = portaDaArte()
      const r = await gerarArte(db, actor, { id: linha.id }, { portas: arte })
      if (r.ok) throw new Error("deveria recusar")
      expect(r.code).toBe("copy_required")
    })

    it("o job é do dono: outra instalação não pede a foto", async () => {
      const id = await peca()
      const { portas, chamadas } = portaDaArte()
      const r = await gerarArte(db, outro, { id }, { portas })
      if (r.ok) throw new Error("deveria recusar")
      expect(r.status).toBe(404)
      expect(chamadas()).toBe(0)
    })

    it("uma foto em andamento não vira duas chamadas", async () => {
      const id = await peca()
      await db.query(`update generation_jobs set status = 'art' where id = $1`, [id])
      const { portas, chamadas } = portaDaArte()
      const r = await gerarArte(db, actor, { id }, { portas })
      if (r.ok) throw new Error("deveria recusar")
      expect(r.code).toBe("art_running")
      expect(chamadas()).toBe(0)
    })
  })

  describe("os ajustes da peça", () => {
    it("grava o ajuste e o job devolve o mesmo", async () => {
      const feito = await criarJob(db, actor, base(), { portas: porta().portas })
      if (!feito.ok) throw new Error(feito.message)

      const salvo = await salvarAjustes(db, actor, {
        id: feito.job.id,
        ajustes: { texto: { dx: 12.7, dy: -4 }, foto: { dx: 0, dy: 0 }, lixo: true },
      })
      if (!salvo.ok) throw new Error(salvo.message)
      expect(salvo.ajustes).toEqual({ texto: { dx: 13, dy: -4 }, foto: { dx: 0, dy: 0 } })

      const lido = await lerJob(db, actor, feito.job.id)
      expect(lido?.ajustes).toEqual(salvo.ajustes)
    })

    it("não aceita o job de outra pessoa", async () => {
      const feito = await criarJob(db, actor, base(), { portas: porta().portas })
      if (!feito.ok) throw new Error(feito.message)
      const r = await salvarAjustes(db, outro, { id: feito.job.id, ajustes: { texto: { dx: 1, dy: 1 } } })
      if (r.ok) throw new Error("deveria recusar")
      expect(r.status).toBe(404)
    })

    it("um fio não tem canvas para ajustar", async () => {
      const [linha] = await db.query<{ id: string }>(
        `insert into generation_jobs (user_id, ig_account_id, brand_kit_id, format, idea, slide_count)
         values ($1, $2, $3, 'text-fio', 'tema', 2) returning id`,
        [actor.userId, conta, kit],
      )
      const r = await salvarAjustes(db, actor, { id: linha.id, ajustes: {} })
      if (r.ok) throw new Error("deveria recusar")
      expect(r.code).toBe("no_art")
    })
  })
})
