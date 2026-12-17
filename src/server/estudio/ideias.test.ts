import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { gerarFotoIdeia, listarIdeias, salvarIdeia } from "./ideias"
import { MODELO_CARTAO, type Portas } from "./portas"

/** A door that answers with a valid batch of six suggestions and queued image URLs. */
function porta(respostas: string[] = [], imagens: (string | Error)[] = ["https://cdn.example.com/foto-1.png"]) {
  const pedidos: string[] = []
  const pedidosImagem: { pedido: string; modelo?: string }[] = []
  let i = 0
  let n = 0
  const portas: Portas = {
    texto: async (pedido) => {
      pedidos.push(pedido)
      const r = respostas[Math.min(i++, respostas.length - 1)]
      if (r === undefined) throw new Error("no answer queued")
      if (r.startsWith("ERRO:")) throw new Error(r.slice(5))
      return r
    },
    imagem: async (pedido, modelo) => {
      pedidosImagem.push({ pedido, modelo })
      const r = imagens[Math.min(n++, imagens.length - 1)]
      if (r instanceof Error) throw r
      return r ?? ""
    },
  }
  return { portas, pedidos, pedidosImagem }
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

  it("gera a foto da ideia com a consulta, grava no banco e a segunda chamada lê o cache", async () => {
    const { portas, pedidos, pedidosImagem } = porta([RESPOSTA_VALIDA], ["https://cdn.example.com/foto-a.png"])
    const lista = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!lista.ok) throw new Error(lista.message)
    const ideia = lista.ideias.find((i) => i.title === "Pauta 2")
    expect(ideia).toBeDefined()
    expect(ideia?.photo_url).toBeNull()
    expect(ideia?.photo_meta).toBeNull()

    const foto = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: ideia!.id }, { portas })
    expect(foto.ok).toBe(true)
    if (!foto.ok) throw new Error(foto.message)
    expect(foto.ideia.photo_url).toBe("https://cdn.example.com/foto-a.png")
    expect(foto.ideia.photo_meta?.modelo).toBe(MODELO_CARTAO)
    expect(foto.ideia.photo_meta?.prompt).toContain("Foto 2 sem texto")
    expect(foto.ideia.photo_meta?.prompt).toContain("sem texto")
    expect(foto.ideia.photo_meta?.gerado_em).toBeTruthy()
    expect(pedidosImagem).toHaveLength(1)
    expect(pedidosImagem[0]?.modelo).toBe(MODELO_CARTAO)
    // Only the photo door was paid: the mural batch is still the same cached one.
    expect(pedidos).toHaveLength(1)

    const segunda = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: ideia!.id }, { portas })
    expect(segunda.ok).toBe(true)
    expect(segunda.ok && segunda.ideia.photo_url).toBe("https://cdn.example.com/foto-a.png")
    expect(pedidosImagem).toHaveLength(1)

    const listada = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!listada.ok) throw new Error(listada.message)
    expect(listada.ideias.find((i) => i.id === ideia!.id)?.photo_url).toBe("https://cdn.example.com/foto-a.png")
    expect(listada.ideias.find((i) => i.id === ideia!.id)?.photo_meta?.modelo).toBe(MODELO_CARTAO)
  })

  it("regerar paga a porta de imagem de novo e troca a foto", async () => {
    const { portas, pedidosImagem } = porta([RESPOSTA_VALIDA], [
      "https://cdn.example.com/foto-a.png",
      "https://cdn.example.com/foto-b.png",
    ])
    const lista = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!lista.ok) throw new Error(lista.message)
    const ideia = lista.ideias[0]!

    const primeira = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: ideia.id }, { portas })
    expect(primeira.ok && primeira.ideia.photo_url).toBe("https://cdn.example.com/foto-a.png")
    const outra = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: ideia.id, regerar: true }, { portas })
    expect(outra.ok).toBe(true)
    if (!outra.ok) throw new Error(outra.message)
    expect(outra.ideia.photo_url).toBe("https://cdn.example.com/foto-b.png")
    expect(pedidosImagem).toHaveLength(2)
  })

  it("porta de imagem fora do ar responde 502 door_failed e não grava foto", async () => {
    const { portas } = porta([RESPOSTA_VALIDA], [new Error("porta fora do ar")])
    const lista = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!lista.ok) throw new Error(lista.message)
    const r = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: lista.ideias[0]!.id }, { portas })
    expect(!r.ok && r.status).toBe(502)
    expect(!r.ok && r.code).toBe("door_failed")
    const [linha] = await db.query<{ photo_url: string | null; photo_meta: unknown }>(
      `select photo_url, photo_meta from content_ideas where id = $1`,
      [lista.ideias[0]!.id],
    )
    expect(linha.photo_url).toBeNull()
    expect(linha.photo_meta).toBeNull()
  })

  it("porta de imagem sem URL responde 502 bad_answer e não grava foto", async () => {
    const { portas, pedidosImagem } = porta([RESPOSTA_VALIDA], [""])
    const lista = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!lista.ok) throw new Error(lista.message)
    const r = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: lista.ideias[0]!.id }, { portas })
    expect(!r.ok && r.status).toBe(502)
    expect(!r.ok && r.code).toBe("bad_answer")
    expect(pedidosImagem).toHaveLength(1)
    const [linha] = await db.query<{ photo_url: string | null }>(
      `select photo_url from content_ideas where id = $1`,
      [lista.ideias[0]!.id],
    )
    expect(linha.photo_url).toBeNull()
  })

  it("foto de marca ou ideia alheia, inexistente ou inválida responde 404 sem chamar a porta", async () => {
    const { portas, pedidosImagem } = porta([RESPOSTA_VALIDA])
    const lista = await listarIdeias(db, actor, { brandKitId: kit }, { portas })
    if (!lista.ok) throw new Error(lista.message)
    const ideia = lista.ideias[0]!

    const deOutro = await gerarFotoIdeia(db, outro, { brandKitId: kit, ideiaId: ideia.id }, { portas })
    expect(!deOutro.ok && deOutro.status).toBe(404)

    const inexistente = await gerarFotoIdeia(
      db, actor, { brandKitId: kit, ideiaId: "00000000-0000-0000-0000-000000000000" }, { portas },
    )
    expect(!inexistente.ok && inexistente.status).toBe(404)

    const invalida = await gerarFotoIdeia(db, actor, { brandKitId: kit, ideiaId: "x" }, { portas })
    expect(!invalida.ok && invalida.status).toBe(404)

    expect(pedidosImagem).toHaveLength(0)
  })
})
