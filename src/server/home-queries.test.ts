import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "./db"
import { homeSummary, homeWeek } from "./queries"

/**
 * The home chart is a join against a calendar, and PostgreSQL rejects `day` as a bare
 * alias — syntax error only at runtime. These tests run the real SQL against PGlite:
 * seven columns, zeros kept, and nothing from another owner's account.
 */
describe("home queries", () => {
  let db: Db
  let dono: string
  let outro: string
  let automacao: string
  let automacaoAlheia: string

  const usuario = async (email: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into users (email, password_hash, timezone) values ($1, 'x', 'America/Sao_Paulo') returning id`,
      [email],
    )
    return row.id
  }

  const conta = async (userId: string, username: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, $2, $2, $3, now() + interval '30 days') returning id`,
      [userId, username, new Uint8Array([1, 2, 3])],
    )
    return row.id
  }

  const automacaoDe = async (contaId: string, nome: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into automations (ig_account_id, name, status) values ($1, $2, 'live') returning id`,
      [contaId, nome],
    )
    return row.id
  }

  const evento = (automationId: string, step: string, diasAtras: number) =>
    db.query(`insert into automation_events (automation_id, step, created_at) values ($1, $2, now() - ($3 || ' days')::interval)`, [
      automationId,
      step,
      diasAtras,
    ])

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
    dono = await usuario("dono@exemplo.br")
    outro = await usuario("outro@exemplo.br")
    const contaDono = await conta(dono, "padaria_ig")
    const contaOutro = await conta(outro, "invasor")
    automacao = await automacaoDe(contaDono, "boas-vindas")
    automacaoAlheia = await automacaoDe(contaOutro, "alheia")

    await evento(automacao, "triggered", 0)
    await evento(automacao, "dm_sent", 0)
    await evento(automacao, "triggered", 2)
    await evento(automacaoAlheia, "triggered", 0)
    await evento(automacao, "triggered", 9)
  })

  it("devolve sete dias, em ordem, com o zero no lugar", async () => {
    const semana = await homeWeek(dono, db)
    expect(semana).toHaveLength(7)
    expect(semana.map((d) => d.day)).toEqual([...semana.map((d) => d.day)].sort())
    expect(semana.every((d) => Number.isInteger(d.n))).toBe(true)
    expect(semana.reduce((soma, d) => soma + d.n, 0)).toBe(3)
  })

  it("conta o hoje no último dia e deixa o dia vazio em zero", async () => {
    const semana = await homeWeek(dono, db)
    expect(semana.at(-1)?.n).toBe(2)
    expect(semana.at(-3)?.n).toBe(1)
    expect(semana.some((d) => d.n === 0)).toBe(true)
  })

  it("não deixa evento de outro dono entrar na conta", async () => {
    const alheia = await homeWeek(outro, db)
    expect(alheia.reduce((soma, d) => soma + d.n, 0)).toBe(1)
    const donoSum = (await homeWeek(dono, db)).reduce((soma, d) => soma + d.n, 0)
    expect(donoSum).toBe(3)
  })

  it("homeSummary segue contando só o que é do dono", async () => {
    const resumo = await homeSummary(dono, db)
    expect(resumo.accounts).toBe(1)
    expect(resumo.automations).toBe(1)
    expect(resumo.live).toBe(1)
  })
})
