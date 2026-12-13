import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { FORMATO_FOTO, VARIACOES, gerarFotos } from "./fotos"
import { restantes } from "./jobs"
import type { PortasFotos } from "./portas"

const DESCRICAO = "turquoise glazed ceramic teapot shaped like an octopus, glossy finish"

/** Doors that answer instantly and record every prompt. */
function portas(opcoes: { visao?: string; imagens?: number } = {}) {
  const pedidos: { visao: string[]; imagem: string[] } = { visao: [], imagem: [] }
  const total = opcoes.imagens ?? VARIACOES
  let i = 0
  const portas: PortasFotos = {
    visao: async (_imagem, pedido) => {
      pedidos.visao.push(pedido)
      const r = opcoes.visao ?? DESCRICAO
      if (r.startsWith("ERRO:")) throw new Error(r.slice(5))
      return r
    },
    imagem: async (pedido) => {
      pedidos.imagem.push(pedido)
      if (i++ >= total) throw new Error("porta imagem: sem url")
      return `https://cdn.example.com/cena-${i}.png`
    },
  }
  return { portas, pedidos }
}

const IMAGEM = `data:image/jpeg;base64,${"A".repeat(400)}`

describe("fotos do estúdio", () => {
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
  })

  const base = () => ({ accountId: conta, brandKitId: kit, imagem: IMAGEM, cena: "mesa de madeira num jardim" })

  it("lê a foto, gera três cenas e grava num job só", async () => {
    const { portas: p, pedidos } = portas()
    const r = await gerarFotos(db, actor, base(), { portas: p })
    if (!r.ok) throw new Error(r.message)

    expect(r.fotos.fotos).toHaveLength(VARIACOES)
    expect(r.fotos.descricao).toBe(DESCRICAO)
    expect(r.fotos.restantes).toBe(19)
    // One vision call, one image call per variation.
    expect(pedidos.visao).toHaveLength(1)
    expect(pedidos.imagem).toHaveLength(VARIACOES)

    const [job] = await db.query<{ format: string; status: string; media: string[]; idea: string }>(
      `select format, status, media, idea from generation_jobs where id = $1`, [r.fotos.jobId],
    )
    expect(job.format).toBe(FORMATO_FOTO.id)
    expect(job.status).toBe("art")
    expect(job.media).toHaveLength(VARIACOES)
    expect(job.idea).toBe("mesa de madeira num jardim")
  })

  it("a descrição vai na frente da cena, para o produto não ser reinventado", async () => {
    const { portas: p, pedidos } = portas()
    await gerarFotos(db, actor, base(), { portas: p })
    const pedido = pedidos.imagem[0]
    expect(pedido).toContain(`Assunto: exatamente este produto — ${DESCRICAO}`)
    expect(pedido).toContain("Cena: mesa de madeira num jardim")
    expect(pedido).toContain("Sem texto")
    expect(pedido).toContain("Marca: Padaria do Bairro")
    // A photo has no headline to protect: no safe zone, no format line.
    expect(pedido).not.toContain("Zona segura")
    expect(pedido).not.toContain("Formato:")
    // And each cut asks for a different framing.
    expect(new Set(pedidos.imagem).size).toBe(VARIACOES)
  })

  it("recusa o que não é imagem antes de chamar qualquer porta", async () => {
    const { portas: p, pedidos } = portas()
    const r = await gerarFotos(db, actor, { ...base(), imagem: "https://x.test/foto.jpg" }, { portas: p })
    expect(!r.ok && r.code).toBe("bad_image")
    expect(pedidos.visao).toHaveLength(0)
    expect(await restantes(db, conta)).toBe(20)
  })

  it("exige a cena", async () => {
    const { portas: p } = portas()
    const r = await gerarFotos(db, actor, { ...base(), cena: "  " }, { portas: p })
    expect(!r.ok && r.code).toBe("bad_scene")
  })

  it("foto que a visão não lê não custa peça do teto", async () => {
    const { portas: p } = portas({ visao: "ERRO: 429 rate_limited" })
    const r = await gerarFotos(db, actor, base(), { portas: p })
    expect(!r.ok && r.code).toBe("door_failed")
    expect(await restantes(db, conta)).toBe(20)
    expect(await db.query(`select 1 from generation_jobs`)).toHaveLength(0)
  })

  it("visão que devolve lixo também não custa peça", async () => {
    const { portas: p } = portas({ visao: "curto" })
    const r = await gerarFotos(db, actor, base(), { portas: p })
    expect(!r.ok && r.code).toBe("bad_answer")
    expect(await restantes(db, conta)).toBe(20)
  })

  it("uma cena que falha não apaga as outras", async () => {
    const { portas: p } = portas({ imagens: 2 })
    const r = await gerarFotos(db, actor, base(), { portas: p })
    if (!r.ok) throw new Error(r.message)
    expect(r.fotos.fotos).toHaveLength(2)
    expect(await restantes(db, conta)).toBe(19)
  })

  it("todas as cenas falhando marcam o job como failed e mantêm o débito", async () => {
    const { portas: p } = portas({ imagens: 0 })
    const r = await gerarFotos(db, actor, base(), { portas: p })
    expect(!r.ok && r.code).toBe("door_failed")
    expect(await restantes(db, conta)).toBe(19)
    const [job] = await db.query<{ status: string; error: string }>(
      `select status, error from generation_jobs`,
    )
    expect(job.status).toBe("failed")
    expect(job.error.length).toBeGreaterThan(0)
  })

  it("a marca é do dono: outra conta não gera em cima dela", async () => {
    const { portas: p } = portas()
    const r = await gerarFotos(db, outro, base(), { portas: p })
    expect(!r.ok && r.code).toBe("not_found")
  })
})
