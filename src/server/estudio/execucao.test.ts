import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import type { Actor } from "../coordinator-agents"
import { createBrandKit, linkBrandAccounts } from "../brand-kits"
import { avancarJob } from "./execucao"
import { criarJobEditor, lerDocJob, type DepsEditor } from "./editor"
import { usadasNoMes } from "./jobs"
import type { Portas } from "./portas"

const DATA_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z0k8AAAAASUVORK5CYII="

const PLANO = JSON.stringify({
  concept: "Pão quente na sexta",
  caption: "Na sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro"],
  slides: [
    {
      number: 1, template: "capa-lista", fundo: "claro",
      campos: { rotulo: "Padaria", titulo: "Pão quente às 6h", itens: ["Fermentação natural"] },
      headline: "Pão quente às 6h", body: "Do forno direto para o balcão.",
      cena: "balcão de padaria com pães quentes, luz da manhã",
    },
    {
      number: 2, template: "fim-chamada", fundo: "escuro",
      campos: { titulo: "Quer o pão de amanhã?", botao: "Chame no direct" },
      headline: "Quer o pão de amanhã?", body: "Reserve pelo direct.",
    },
  ],
})

const COPY = JSON.stringify({
  headline: "Sexta começa com pão quente",
  slides: [{ headline: "Do forno às 6h", body: "Fermentação natural, sem pressa.", cta: "Passe por aqui" }],
  caption: "Nesta sexta o pão sai às 6h. Traga o café.",
  hashtags: ["#PadariaDoBairro"],
})

function porta(respostas: string[]) {
  const pedidos: string[] = []
  let i = 0
  const portas: Portas = {
    texto: async (pedido) => {
      pedidos.push(pedido)
      return respostas[Math.min(i++, respostas.length - 1)]
    },
    imagem: async () => DATA_PNG,
  }
  const deps: DepsEditor = { portas }
  return { deps, pedidos }
}

describe("avanço de estágio do job", () => {
  let db: Db
  let actor: Actor
  let conta: string
  let kit: string

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
    const [u] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ('dono@exemplo.br', 'x', 'America/Sao_Paulo') returning id`,
    )
    actor = { userId: u.id, keyId: null, keyName: "panel" }
    const [a] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, 'ig_1', 'padaria_ig', $2, now() + interval '30 days') returning id`,
      [actor.userId, new Uint8Array([1, 2, 3])],
    )
    conta = a.id
    const marca = await createBrandKit(db, actor, { name: "Padaria do Bairro", language: "pt" })
    if (!marca.ok) throw new Error(marca.message)
    kit = marca.kit.id
    const vinculo = await linkBrandAccounts(db, actor, kit, [conta])
    if (!vinculo.ok) throw new Error(vinculo.message)
  })

  it("modo editável: criarJobEditor para no plano, avancarJob desenha e o pronto não chama porta", async () => {
    const p = porta([PLANO])
    const criado = await criarJobEditor(db, actor, {
      accountId: conta, brandKitId: kit, format: "feed-4x5", idea: "pão quente às 6h",
      slideCount: 2, mode: "editavel", quality: "fast",
    }, p.deps)
    if (!criado.ok) throw new Error(criado.message)
    expect(criado.job.status).toBe("copy")

    const pronto = await avancarJob(db, actor, criado.job.id, p.deps)
    if (!pronto.ok) throw new Error(pronto.message)
    expect(pronto.job.status).toBe("ready")
    expect(pronto.job.doc.slides.every((s) => s.status === "pronto")).toBe(true)

    const chamadas = p.pedidos.length
    const denovo = await avancarJob(db, actor, criado.job.id, porta([]).deps)
    if (!denovo.ok) throw new Error(denovo.message)
    expect(denovo.job.status).toBe("ready")
    expect(p.pedidos).toHaveLength(chamadas)
    expect(await usadasNoMes(db, conta)).toBe(1)
  })

  it("estilo do kit sobrescreve a paleta e diretrizes no contrato; estilo de outro kit é ignorado", async () => {
    const [estilo] = await db.query<{ id: string }>(
      `insert into brand_styles (brand_kit_id, name, colors, design_directives)
       values ($1, 'Verão', '{"primary":"#112233","secondary":"#445566"}'::jsonb, '["Margem larga"]'::jsonb)
       returning id`,
      [kit],
    )
    const p = porta([PLANO])
    const criado = await criarJobEditor(db, actor, {
      accountId: conta, brandKitId: kit, format: "feed-4x5", idea: "pão quente às 6h",
      slideCount: 2, mode: "editavel", quality: "fast", estiloId: estilo.id,
    }, p.deps)
    if (!criado.ok) throw new Error(criado.message)
    expect(criado.job.doc.estiloId).toBe(estilo.id)
    expect(p.pedidos[0]).toContain("Cores: #112233 / #445566")
    expect(p.pedidos[0]).toContain("Margem larga")

    const [outraMarca] = await db.query<{ id: string }>(
      `insert into brand_kits (user_id, name) values ($1, 'Outra') returning id`, [actor.userId],
    )
    const [estiloAlheio] = await db.query<{ id: string }>(
      `insert into brand_styles (brand_kit_id, name) values ($1, 'Alheio') returning id`, [outraMarca.id],
    )
    const p2 = porta([PLANO])
    const criado2 = await criarJobEditor(db, actor, {
      accountId: conta, brandKitId: kit, format: "feed-4x5", idea: "pão quente às 6h",
      slideCount: 2, mode: "editavel", quality: "fast", estiloId: estiloAlheio.id,
    }, p2.deps)
    if (!criado2.ok) throw new Error(criado2.message)
    expect(criado2.job.doc.estiloId).toBeNull()
    expect(p2.pedidos[0]).not.toContain("Margem larga")
  })

  it("modo zero: avancarJob termina a peça com rota privada e job de outro dono dá 404", async () => {
    const p = porta([COPY])
    const criado = await criarJobEditor(db, actor, {
      accountId: conta, brandKitId: kit, format: "feed-1x1", idea: "pão quente",
      slideCount: 1, mode: "zero", quality: "fast",
    }, p.deps)
    if (!criado.ok) throw new Error(criado.message)

    const r = await avancarJob(db, actor, criado.job.id, p.deps)
    if (!r.ok) throw new Error(r.message)
    expect(r.job.status).toBe("ready")
    expect(r.job.media[0]).toMatch(/^\/api\/estudio\/doc-imagem\/[0-9a-f-]{36}$/)

    const [outro] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ('outro@exemplo.br', 'x', 'America/Sao_Paulo') returning id`,
    )
    const negado = await avancarJob(db, { userId: outro.id, keyId: null, keyName: "panel" }, criado.job.id, p.deps)
    expect(!negado.ok && negado.status).toBe(404)
    expect(await lerDocJob(db, actor, criado.job.id)).not.toBeNull()
  })
})
