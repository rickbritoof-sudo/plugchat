import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit } from "../brand-kits"
import { criarReferencia } from "./referencias"

const BRIEF = new TextEncoder().encode("# Padaria do Bairro\n\nSobre\nPão de fermentação natural, assado de madrugada.")
const OUTRO = new TextEncoder().encode("# Padaria do Bairro\n\nSobre\nBolo de fubá e café coado.")

describe("brand references", () => {
  let db: Db
  let actor: Actor
  let outro: Actor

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
    actor = { userId: await usuario("dono@exemplo.br"), keyId: null, keyName: "panel" }
    outro = { userId: await usuario("outro@exemplo.br"), keyId: null, keyName: "panel" }
  })

  it("o mesmo arquivo na pilha sem dono é uma linha só", async () => {
    const a = await criarReferencia(db, actor, null, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    const b = await criarReferencia(db, actor, null, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    if (!a.ok || !b.ok) throw new Error("referência não gravou")
    expect(a.duplicada).toBe(false)
    expect(b.duplicada).toBe(true)
    expect(b.referencia.id).toBe(a.referencia.id)
    expect(b.referencia.chars).toBeGreaterThan(10)
  })

  it("o mesmo arquivo num kit salvo também não duplica", async () => {
    const kit = await createBrandKit(db, actor, { name: "Padaria do Bairro", language: "pt" })
    if (!kit.ok) throw new Error(kit.message)

    const a = await criarReferencia(db, actor, kit.kit.id, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    const b = await criarReferencia(db, actor, kit.kit.id, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    const c = await criarReferencia(db, actor, kit.kit.id, { nome: "outro.md", mime: "text/markdown", bytes: OUTRO })
    if (!a.ok || !b.ok || !c.ok) throw new Error("referência não gravou")

    expect(b.duplicada).toBe(true)
    expect(b.referencia.id).toBe(a.referencia.id)
    expect(c.duplicada).toBe(false)
    expect(c.referencia.id).not.toBe(a.referencia.id)

    const [conta] = await db.query<{ n: number }>(
      `select count(*)::int as n from brand_references where brand_kit_id = $1`, [kit.kit.id],
    )
    expect(conta.n).toBe(2)
  })

  it("o arquivo de outro dono não é encontrado pelo mesmo hash", async () => {
    const meu = await criarReferencia(db, actor, null, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    const dele = await criarReferencia(db, outro, null, { nome: "briefing.md", mime: "text/markdown", bytes: BRIEF })
    if (!meu.ok || !dele.ok) throw new Error("referência não gravou")
    expect(dele.duplicada).toBe(false)
    expect(dele.referencia.id).not.toBe(meu.referencia.id)
  })
})
