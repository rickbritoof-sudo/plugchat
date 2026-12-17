import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { listarIdeias, salvarIdeia } from "./ideias"
import type { Portas } from "./portas"

/** A door that answers with a valid batch of six suggestions. */
function porta(respostas: string[] = []) {
  const pedidos: string[] = []
  let i = 0
  const portas: Portas = {
    texto: async (pedido) => {
      pedidos.push(pedido)
      const r = respostas[Math.min(i++, respostas.length - 1)]
      if (r === undefined) throw new Error("no answer queued")
      if (r.startsWith("ERRO:")) throw new Error(r.slice(5))
      return r
    },
    imagem: async () => "https://cdn.example.com/arte.png",
  }
  return { portas, pedidos }
}

const RESPOSTA_VALIDA = JSON.stringify({
  ideias: [
    { kind: "opportunity", title: "Pauta 1", hook: "Gancho número 1 para parar o scroll", reason: "Motivo número 1 para publicar agora", image_query: "Foto 1 sem texto" },
    { kind: "date", title: "Pauta 2", hook: "Gancho número 2 para parar o scroll", reason: "Motivo número 2 para publicar agora", image_query: "Foto 2 sem texto" },
    { kind: "trend", title: "Pauta 3", hook: "Gancho número 3 para parar o scroll", reason: "Motivo número 3 para publicar agora", image_query: "Foto 3 sem texto" },
    { kind: "offer", title: "Pauta 4", hook: "Gancho número 4 para parar o scroll", reason: "Motivo número 4 para publicar agora", image_query: "Foto 4 sem texto" },
    { kind: "opportunity", title: "Pauta 5", hook: "Gancho número 5 para parar o scroll", reason: "Motivo número 5 para publicar agora", image_query: "Foto 5 sem texto" },
    { kind: "trend", title: "Pauta 6", hook: "Gancho número 6 para parar o scroll", reason: "Motivo número 6 para publicar agora", image_query: "Foto 6 sem texto" },
  ],
})

describe("estudio ideias", () => {
  let db: Db
  let actor: Actor
  let outro: Actor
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
    const conta = await contaNova(um, "padaria_ig")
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

  it("gera seis sugestões na primeira chamada e a segunda lê o cache", async () => {
    const { portas, pedidos } = porta([RESPOSTA_VALIDA])
    const primeiro = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    expect(primeiro.ok).toBe(true)
    if (!primeiro.ok) throw new Error(primeiro.message)
    expect(primeiro.ideias).toHaveLength(6)
    expect(new Set(primeiro.ideias.map((i) => i.title))).toEqual(new Set(["Pauta 1", "Pauta 2", "Pauta 3", "Pauta 4", "Pauta 5", "Pauta 6"]))
    expect(primeiro.ideias.some((i) => i.title === "Pauta 1" && i.kind === "opportunity")).toBe(true)
    expect(primeiro.ideias.every((i) => i.is_saved === false)).toBe(true)
    expect(pedidos).toHaveLength(1)

    const segundo = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    expect(segundo.ok).toBe(true)
    if (!segundo.ok) throw new Error(segundo.message)
    expect(segundo.ideias).toHaveLength(6)
    expect(segundo.ideias[0]?.id).toBe(primeiro.ideias[0]?.id)
    expect(pedidos).toHaveLength(1)
  })

  it("o pedido leva o contrato da marca e exige seis sugestões válidas", async () => {
    const { portas, pedidos } = porta([JSON.stringify({ ideias: [{ title: "uma" }] })])
    const r = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    expect(!r.ok && r.code).toBe("bad_answer")
    expect(pedidos[0]).toContain("Marca:")
    expect(pedidos[0]).toContain("Sugira 6 pautas")
  })

  it("recarregar paga a porta de novo e substitui apenas as pendentes", async () => {
    const { portas, pedidos } = porta([RESPOSTA_VALIDA, RESPOSTA_VALIDA])
    const primeiro = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!primeiro.ok) throw new Error(primeiro.message)
    expect(pedidos).toHaveLength(1)

    const salvo = await salvarIdeia(db, actor, { brandKitId: kit, ideiaId: primeiro.ideias[0]!.id, salvo: true })
    expect(salvo.ok).toBe(true)

    const recarregado = await listarIdeias(db, actor, { brandKitId: kit, recarregar: true }, { portas })
    expect(recarregado.ok).toBe(true)
    if (!recarregado.ok) throw new Error(recarregado.message)
    expect(pedidos).toHaveLength(2)
    // A primeira é salva e permanece; as cinco anteriores pendentes foram substituídas.
    expect(recarregado.ideias).toHaveLength(7)
    expect(recarregado.ideias.filter((i) => i.is_saved)).toHaveLength(1)
  })

  it("marca de outro dono responde 404", async () => {
    const r = await listarIdeias(db, outro, { brandKitId: kit })
    expect(!r.ok && r.status).toBe(404)
  })

  it("id inválido responde 400", async () => {
    const r = await listarIdeias(db, actor, { brandKitId: "não-um-uuid" })
    expect(!r.ok && r.code).toBe("bad_input")
  })

  it("porta fora do ar responde 502 door_failed", async () => {
    const { portas } = porta(["ERRO: porta fora"])
    const r = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    expect(!r.ok && r.status).toBe(502)
    expect(!r.ok && r.code).toBe("door_failed")
  })

  it("salvar ideia marca a salvo e lista por marca; id alheio é 404", async () => {
    const { portas } = porta([RESPOSTA_VALIDA])
    const gerado = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!gerado.ok) throw new Error(gerado.message)
    const alvo = gerado.ideias[0]!

    const salvo = await salvarIdeia(db, actor, { brandKitId: kit, ideiaId: alvo.id, salvo: true })
    expect(salvo.ok).toBe(true)
    if (!salvo.ok) throw new Error(salvo.message)
    expect(salvo.ideia.is_saved).toBe(true)

    const listado = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    expect(listado.ok).toBe(true)
    if (!listado.ok) throw new Error(listado.message)
    expect(listado.ideias.find((i) => i.id === alvo.id)?.is_saved).toBe(true)

    const estranho = await salvarIdeia(db, actor, { brandKitId: kit, ideiaId: "00000000-0000-0000-0000-000000000000", salvo: true })
    expect(!estranho.ok && estranho.status).toBe(404)
  })
})
