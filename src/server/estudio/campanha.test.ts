import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { criarCampanha, restantes, usadasNoMes } from "./jobs"
import type { Portas } from "./portas"
import { CAMPANHA, CAMPANHA_PECAS } from "@/lib/brand-contract"

const COPY = {
  headline: "Sexta começa com pão quente",
  slides: [{ headline: "Do forno às 6h", body: "Fermentação natural, sem pressa.", cta: "Passe por aqui" }],
  caption: "Nesta sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro", "#PaoQuente"],
}

/**
 * A door that answers instantly. `regra` sees the prompt and can return a canned answer or
 * an `ERRO:` line, so a test can fail one format without failing the others.
 */
function porta(regra?: (pedido: string) => string | null) {
  const pedidos: string[] = []
  const portas: Portas = {
    texto: async (pedido) => {
      pedidos.push(pedido)
      const especial = regra?.(pedido)
      if (especial?.startsWith("ERRO:")) throw new Error(especial.slice(5))
      return especial ?? JSON.stringify(COPY)
    },
    imagem: async () => "https://cdn.example.com/x.png",
  }
  return { portas, pedidos }
}

describe("campanha do estúdio", () => {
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
      safeZones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
    })
    if (!marca.ok) throw new Error(marca.message)
    kit = marca.kit.id
    const vinculo = await linkBrandAccounts(db, actor, kit, [conta])
    if (!vinculo.ok) throw new Error(vinculo.message)
  })

  const base = () => ({ accountId: conta, brandKitId: kit, idea: "sexta, pão quente às 6h" })

  it("uma ideia vira três jobs, um por formato, e cada um custa uma peça", async () => {
    const { portas, pedidos } = porta()
    const r = await criarCampanha(db, actor, base(), { portas })
    if (!r.ok) throw new Error(r.message)

    expect(r.campanha.jobs).toHaveLength(CAMPANHA_PECAS)
    expect(r.campanha.jobs.map((j) => j.format)).toEqual([...CAMPANHA])
    expect(r.campanha.jobs.every((j) => j.status === "copy")).toBe(true)
    expect(r.campanha.jobs.every((j) => j.copy?.headline === COPY.headline)).toBe(true)
    expect(r.campanha.falhas).toHaveLength(0)
    expect(r.campanha.restantes).toBe(20 - CAMPANHA_PECAS)
    expect(await usadasNoMes(db, conta)).toBe(CAMPANHA_PECAS)
    expect(await restantes(db, conta)).toBe(20 - CAMPANHA_PECAS)

    // One copy call per format, and each one names its own shape.
    expect(pedidos).toHaveLength(CAMPANHA_PECAS)
    expect(pedidos.some((p) => p.includes("1080×1350 (4:5)"))).toBe(true)
    expect(pedidos.some((p) => p.includes("1080×1080 (1:1)"))).toBe(true)
    expect(pedidos.some((p) => p.includes("1080×566 (1.91:1)"))).toBe(true)
  })

  it("sem teto para a campanha inteira, nenhum job nasce", async () => {
    await db.query(`update app_settings set value = '2' where key = 'estudio.teto_mensal'`)
    const { portas, pedidos } = porta()

    const r = await criarCampanha(db, actor, base(), { portas })
    expect(!r.ok && r.code).toBe("limit")
    expect(!r.ok && r.status).toBe(402)
    expect(pedidos).toHaveLength(0)
    expect(await db.query(`select 1 from generation_jobs`)).toHaveLength(0)
    expect(await restantes(db, conta)).toBe(2)
  })

  it("um formato que falha não derruba os outros, e o job dele fica failed", async () => {
    const { portas } = porta((pedido) => (pedido.includes("(1:1)") ? "isto não é json" : null))
    const r = await criarCampanha(db, actor, base(), { portas })
    if (!r.ok) throw new Error(r.message)

    expect(r.campanha.jobs.map((j) => j.format)).toEqual(["feed-4x5", "feed-191x100"])
    expect(r.campanha.falhas).toHaveLength(1)
    expect(r.campanha.falhas[0]).toContain("feed-1x1")
    // The failed piece was attempted, so it is spent: three rows, three pieces.
    expect(await usadasNoMes(db, conta)).toBe(CAMPANHA_PECAS)
    const [falho] = await db.query<{ status: string; error: string }>(
      `select status, error from generation_jobs where format = 'feed-1x1'`,
    )
    expect(falho.status).toBe("failed")
    expect(falho.error.length).toBeGreaterThan(0)
  })

  it("porta fora do ar: todos failed, nenhum copy, e o débito fica", async () => {
    const { portas } = porta(() => "ERRO: 503 service unavailable")
    const r = await criarCampanha(db, actor, base(), { portas })
    expect(!r.ok && r.code).toBe("door_failed")
    expect(await usadasNoMes(db, conta)).toBe(CAMPANHA_PECAS)
    const linhas = await db.query<{ status: string }>(`select status from generation_jobs`)
    expect(linhas).toHaveLength(CAMPANHA_PECAS)
    expect(linhas.every((l) => l.status === "failed")).toBe(true)
  })

  it("a ideia é obrigatória e não gasta peça", async () => {
    const { portas } = porta()
    const r = await criarCampanha(db, actor, { ...base(), idea: "  " }, { portas })
    expect(!r.ok && r.code).toBe("idea_required")
    expect(await usadasNoMes(db, conta)).toBe(0)
  })

  it("a marca é do dono: outra conta não gera campanha em cima dela", async () => {
    const { portas } = porta()
    const r = await criarCampanha(db, outro, base(), { portas })
    expect(!r.ok && r.code).toBe("not_found")
    expect(await usadasNoMes(db, conta)).toBe(0)
  })
})
