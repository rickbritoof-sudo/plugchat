// Freio contra tentativas de adivinhar senha. O estado fica no banco, e não na memória,
// porque cada requisição pode cair em uma função diferente na Vercel.

import type { Db } from "./db"

/** Tentativas por IP em 15 minutos antes de o IP ser bloqueado. */
export const PER_IP = 5
/** Senhas conferidas em uma hora, somando todos os IPs, antes de fechar o login. */
export const GLOBAL_PER_HOUR = 30

export type Attempt = { id: string; blocked: boolean }

type Counters = { from_ip: number; checked_last_hour: number }

/**
 * Registra a tentativa ANTES de conferir a senha, para que tentativas simultâneas
 * enxerguem umas às outras. Tentativa bloqueada também conta: insistir aumenta o castigo.
 */
export async function startAttempt(db: Db, ip: string, email: string): Promise<Attempt> {
  const [registered] = await db.query<{ id: string }>(
    `insert into login_attempts (ip, email) values ($1, $2) returning id`,
    [ip, email],
  )

  const [counters] = await db.query<Counters>(
    `select
       (select count(*) from login_attempts
         where ip = $1 and at > now() - interval '15 minutes')::int as from_ip,
       (select count(*) from login_attempts
         where checked and at > now() - interval '1 hour')::int as checked_last_hour`,
    [ip],
  )

  const blocked = counters.from_ip > PER_IP || counters.checked_last_hour >= GLOBAL_PER_HOUR

  // Só entra no limite global quando a senha vai ser conferida: um único IP insistente
  // não consegue trancar o dono para fora.
  if (!blocked) {
    await db.query(`update login_attempts set checked = true where id = $1`, [registered.id])
  }

  return { id: String(registered.id), blocked }
}

/** Login deu certo: as tentativas daquele IP são apagadas. */
export async function clearAttempts(db: Db, ip: string) {
  await db.query(`delete from login_attempts where ip = $1`, [ip])
}

/** Limpeza: tentativa com mais de um dia não serve mais para nada. */
export async function pruneAttempts(db: Db) {
  await db.query(`delete from login_attempts where at < now() - interval '1 day'`)
}
