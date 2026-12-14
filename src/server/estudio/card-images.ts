// The cache in front of the image door for the hub cards.
//
// Three layers, in the order they are tried:
//   1. `estudio_card_images` — the URL of a picture that already exists (a page view costs one
//      select, no generation);
//   2. an in-flight promise — two cards asking for the same id in the same second share one call;
//   3. the door — `portas().imagem`, measured ~11 s per picture with the fast image model.
//
// The cache stores the provider URL, not bytes. The storage is public and the URL is stable, so
// copying the file would only duplicate what the CDN already serves. `regenerar` replaces the
// row instead of appending, because the newest picture is the one the card should show.

import type { Db } from '@/server/db'
import type { ItemId } from '@/lib/estudio/catalogo'
import { promptDoCartao, type TipoCartao } from '@/lib/estudio/card-images'
import { MODELO_CARTAO, portas, type PortaImagem } from './portas'

export type Cartao = { url: string; criadoEm: string }

/** Four at a time: the door measured 8 parallel calls in a row, and the grid is twelve cards. */
const MAX_PARALELAS = 4
const EM_VOO = new Map<string, Promise<string>>()
let ativas = 0
const esperando: (() => void)[] = []

const chave = (item: ItemId, tipo: TipoCartao) => `${item}:${tipo}`

async function adquirir(): Promise<void> {
  if (ativas < MAX_PARALELAS) {
    ativas++
    return
  }
  await new Promise<void>((ok) => esperando.push(ok))
}

function liberar(): void {
  const proximo = esperando.shift()
  // Hand the slot over instead of decrementing: the waiter already owns it.
  if (proximo) proximo()
  else ativas--
}

export type Cartoes = {
  thumb: Partial<Record<ItemId, string>>
  banner: Partial<Record<ItemId, string>>
}

/** Every URL already generated, split by crop. The hub asks once per page view. */
export async function cartoesSalvos(db: Db): Promise<Cartoes> {
  const linhas = await db.query<{ item_id: string; kind: TipoCartao; url: string }>(
    `select item_id, kind, url from estudio_card_images order by created_at`,
  )
  const mapa: Cartoes = { thumb: {}, banner: {} }
  for (const r of linhas) mapa[r.kind][r.item_id as ItemId] = r.url
  return mapa
}

/** The cached row for one card, or null when it was never generated. */
export async function lerCartao(db: Db, item: ItemId, tipo: TipoCartao): Promise<string | null> {
  const [linha] = await db.query<{ url: string }>(
    `select url from estudio_card_images where item_id = $1 and kind = $2`,
    [item, tipo],
  )
  return linha?.url ?? null
}

/**
 * The URL for a card, generating it when missing. `imagem` is injectable so a test never calls
 * the door; production passes the default.
 */
export async function obterCartao(
  db: Db,
  item: ItemId,
  tipo: TipoCartao = 'thumb',
  imagem: PortaImagem = portas().imagem,
): Promise<string> {
  const salvo = await lerCartao(db, item, tipo)
  if (salvo) return salvo

  const id = chave(item, tipo)
  const pendente = EM_VOO.get(id)
  if (pendente) return pendente

  const trabalho = (async () => {
    await adquirir()
    try {
      // Another request may have finished while this one waited for a slot.
      const agora = await lerCartao(db, item, tipo)
      if (agora) return agora

      const prompt = promptDoCartao(item, tipo)
      const url = await imagem(prompt, MODELO_CARTAO)
      if (!url) throw new Error(`card ${id}: a porta não devolveu imagem`)

      await db.query(
        `insert into estudio_card_images (item_id, kind, url, prompt)
         values ($1, $2, $3, $4)
         on conflict (item_id, kind) do update
           set url = excluded.url, prompt = excluded.prompt, created_at = now()`,
        [item, tipo, url, prompt],
      )
      return url
    } finally {
      liberar()
    }
  })().finally(() => EM_VOO.delete(id))

  EM_VOO.set(id, trabalho)
  return trabalho
}
