import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "./db"
import type { Actor } from "./coordinator-agents"
import {
  archiveBrandKit, createBrandKit, getBrandKit, kitDaConta, linkBrandAccounts, listBrandKits, updateBrandKit,
} from "./brand-kits"
import { criarLogo } from "./estudio/referencias"

describe("brand kits", () => {
  let db: Db
  let actor: Actor
  let outro: Actor
  let conta: string
  let contaThreads: string
  let contaAlheia: string

  const contaNova = async (userId: string, username: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, $2, $2, $3, now() + interval '30 days') returning id`,
      [userId, username, new Uint8Array([1, 2, 3])],
    )
    return row.id
  }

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
    conta = await contaNova(um, "padaria_ig")
    contaThreads = await contaNova(um, "padaria_th")
    contaAlheia = await contaNova(dois, "invasor")
  })

  // Each test opens its own in-memory database; nothing to close, the process drops it.

  const base = {
    name: "Padaria do Bairro",
    description: "pão de fermentação natural",
    tone: "direta e calorosa",
    formality: 2,
    colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
    safeZones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
    designDirectives: ["nunca mostrar preço na arte"],
    language: "pt",
  }

  it("cria a marca e devolve o contrato já legível", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)
    expect(r.kit.name).toBe("Padaria do Bairro")
    expect(r.kit.colors.primary).toBe("#2B1B12")
    expect(r.kit.safe_zones.feed).toEqual({ top: 8, bottom: 26, left: 6, right: 6 })
    expect(r.kit.design_directives).toEqual(["nunca mostrar preço na arte"])
    expect(r.kit.formality).toBe(2)
    expect(r.kit.accounts).toEqual([])

    const lista = await listBrandKits(db, actor)
    expect(lista).toHaveLength(1)
  })

  it("aplica padrão quando o dono deixa em branco", async () => {
    const r = await createBrandKit(db, actor, { name: "Sem nada" })
    if (!r.ok) throw new Error(r.message)
    expect(r.kit.language).toBe("pt")
    expect(r.kit.objective).toBe("engage")
    expect(r.kit.formality).toBe(3)
    expect(r.kit.colors).toEqual({ primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" })
    expect(r.kit.safe_zones).toEqual({})
    expect(r.kit.design_directives).toEqual([])
  })

  it("recusa nome repetido do mesmo dono, e libera depois de arquivar", async () => {
    const a = await createBrandKit(db, actor, base)
    if (!a.ok) throw new Error(a.message)
    const b = await createBrandKit(db, actor, base)
    expect(b.ok).toBe(false)
    expect(!b.ok && b.code).toBe("duplicate_name")

    await archiveBrandKit(db, actor, a.kit.id)
    const c = await createBrandKit(db, actor, base)
    expect(c.ok).toBe(true)
  })

  it("recusa cor que não é hex e zona que come a peça", async () => {
    const cor = await createBrandKit(db, actor, { ...base, name: "A", colors: { primary: "vermelho" } })
    expect(!cor.ok && cor.code).toBe("bad_colors")

    const zona = await createBrandKit(db, actor, { ...base, name: "B", safeZones: { feed: { top: 90, bottom: 0, left: 0, right: 0 } } })
    expect(!zona.ok && zona.code).toBe("bad_safe_zones")

    const quase = await createBrandKit(db, actor, { ...base, name: "C", colors: { primary: "#123456" } })
    expect(quase.ok && quase.kit.colors.primary).toBe("#123456")
  })

  it("aceita o mapa de zonas vazio que a tela manda quando tudo está em zero", async () => {
    // "Nova marca" nasce com 0/0/0/0 nas três proporções, e o diálogo tira os formatos zerados:
    // o que chega é {}. Isso é "não defini nada", não "mandei lixo".
    const r = await createBrandKit(db, actor, { ...base, name: "Sem zonas", safeZones: {} })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.kit.safe_zones).toEqual({})
  })

  it("não deixa outra instalação ler nem escrever a marca", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)

    expect(await getBrandKit(db, outro, r.kit.id)).toBeNull()
    expect(await listBrandKits(db, outro)).toEqual([])
    const upd = await updateBrandKit(db, outro, r.kit.id, { name: "Invadida" })
    expect(!upd.ok && upd.status).toBe(404)
    const arc = await archiveBrandKit(db, outro, r.kit.id)
    expect(!arc.ok && arc.status).toBe(404)
  })

  it("atualiza só o que veio, sem apagar o resto", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)
    const upd = await updateBrandKit(db, actor, r.kit.id, { tone: "seca e técnica" })
    if (!upd.ok) throw new Error(upd.message)
    expect(upd.kit.tone).toBe("seca e técnica")
    expect(upd.kit.name).toBe("Padaria do Bairro")
    expect(upd.kit.description).toBe("pão de fermentação natural")
  })

  it("liga Instagram e Threads do mesmo cliente a uma marca só", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)
    const l = await linkBrandAccounts(db, actor, r.kit.id, [conta, contaThreads])
    if (!l.ok) throw new Error(l.message)
    expect(l.kit.accounts.sort()).toEqual([conta, contaThreads].sort())

    // replacing the set is a replace, not an append
    const l2 = await linkBrandAccounts(db, actor, r.kit.id, [conta])
    expect(l2.ok && l2.kit.accounts).toEqual([conta])
  })

  it("não deixa vestir a marca numa conta de outra instalação", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)
    const l = await linkBrandAccounts(db, actor, r.kit.id, [conta, contaAlheia])
    expect(!l.ok && l.code).toBe("account_not_found")

    const vazio = await linkBrandAccounts(db, actor, r.kit.id, [])
    expect(!vazio.ok && vazio.code).toBe("no_accounts")
  })

  it("acha a marca que veste uma conta", async () => {
    const r = await createBrandKit(db, actor, base)
    if (!r.ok) throw new Error(r.message)
    await linkBrandAccounts(db, actor, r.kit.id, [conta, contaThreads])
    expect((await kitDaConta(db, actor, conta))?.id).toBe(r.kit.id)
    expect((await kitDaConta(db, actor, contaThreads))?.id).toBe(r.kit.id)
    expect(await kitDaConta(db, outro, conta)).toBeNull()

    await archiveBrandKit(db, actor, r.kit.id)
    expect(await kitDaConta(db, actor, conta)).toBeNull()
  })

  it("não guarda site que não é link", async () => {
    const r = await createBrandKit(db, actor, { ...base, website: "javascript:alert(1)" })
    expect(r.ok && r.kit.website).toBeNull()
    const ok = await createBrandKit(db, actor, { ...base, name: "Site bom", website: "https://padaria.exemplo.br" })
    expect(ok.ok && ok.kit.website).toBe("https://padaria.exemplo.br/")
  })

  it("guarda no máximo oito diretrizes", async () => {
    const muitas = Array.from({ length: 20 }, (_, i) => `regra ${i}`)
    const r = await createBrandKit(db, actor, { ...base, designDirectives: muitas })
    expect(r.ok && r.kit.design_directives).toHaveLength(8)
  })

  it("reivindica só a logo escolhida e deixa a trocada órfã", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    )
    const primeira = await criarLogo(db, actor, null, { bytes: png })
    const segunda = await criarLogo(db, actor, null, { bytes: png })
    if (!primeira.ok || !segunda.ok) throw new Error("logo não subiu")

    const r = await createBrandKit(db, actor, { ...base, logoId: segunda.logo.id })
    if (!r.ok) throw new Error(r.message)

    const linhas = await db.query<{ id: string; brand_kit_id: string | null }>(
      `select id, brand_kit_id from brand_logos order by created_at`,
    )
    expect(linhas.find((l) => l.id === primeira.logo.id)?.brand_kit_id).toBeNull()
    expect(linhas.find((l) => l.id === segunda.logo.id)?.brand_kit_id).toBe(r.kit.id)
    expect(r.kit.logo_id).toBe(segunda.logo.id)
  })

  it("carimba derived_at quando alguma resposta veio de arquivo", async () => {
    const r = await createBrandKit(db, actor, {
      ...base,
      origem: { tone: { fonte: "arquivo", nota: "briefing.md" } },
    })
    if (!r.ok) throw new Error(r.message)
    const [linha] = await db.query<{ derived_at: Date | null }>(
      `select derived_at from brand_kits where id = $1`, [r.kit.id],
    )
    expect(linha.derived_at).not.toBeNull()
  })

  it("editar reivindica a logo nova e recusa a que já é de outra marca", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    )
    const dona = await createBrandKit(db, actor, { ...base, name: "Marca A" })
    const vizinha = await createBrandKit(db, actor, { ...base, name: "Marca B" })
    if (!dona.ok || !vizinha.ok) throw new Error("kit não criou")
    const daVizinha = await criarLogo(db, actor, null, { bytes: png })
    if (!daVizinha.ok) throw new Error("logo não subiu")
    const minha = await criarLogo(db, actor, null, { bytes: png })
    if (!minha.ok) throw new Error("logo não subiu")

    expect((await updateBrandKit(db, actor, vizinha.kit.id, { logoId: daVizinha.logo.id })).ok).toBe(true)
    // Same owner, another kit's file: refused, not silently shared.
    const roubo = await updateBrandKit(db, actor, dona.kit.id, { logoId: daVizinha.logo.id })
    expect(!roubo.ok && roubo.code).toBe("logo_not_found")

    const ok = await updateBrandKit(db, actor, dona.kit.id, { logoId: minha.logo.id })
    expect(ok.ok && ok.kit.logo_id).toBe(minha.logo.id)
    const [linha] = await db.query<{ brand_kit_id: string | null }>(
      `select brand_kit_id from brand_logos where id = $1`, [minha.logo.id],
    )
    expect(linha.brand_kit_id).toBe(dona.kit.id)
  })
})

describe("brand kits no banco real", () => {
  it("o teto mensal e a marca convivem na mesma migração", async () => {
    const db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
    const [teto] = await db.query<{ value: string }>(`select value from app_settings where key = 'estudio.teto_mensal'`)
    expect(teto.value).toBe("20")
  })
})
