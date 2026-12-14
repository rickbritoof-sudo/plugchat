import { beforeEach, describe, expect, it } from "vitest"
import { migrate, openDb, type Db } from "../db"
import { cartoesSalvos, lerCartao, obterCartao } from "./card-images"

/** A door that counts calls and answers a distinct URL per prompt. */
function portaFalsa() {
  let chamadas = 0
  const imagem = async (pedido: string) => {
    chamadas++
    return `https://cdn.example.com/cartao-${chamadas}.png?p=${encodeURIComponent(pedido.slice(0, 12))}`
  }
  return { imagem, chamadas: () => chamadas }
}

describe("arte dos cartões do estúdio", () => {
  let db: Db

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    await migrate(db)
  })

  it("gera uma vez e serve do banco na segunda chamada", async () => {
    const porta = portaFalsa()
    const primeira = await obterCartao(db, "post", "thumb", porta.imagem)
    expect(porta.chamadas()).toBe(1)
    expect(primeira).toContain("cdn.example.com")

    const segunda = await obterCartao(db, "post", "thumb", porta.imagem)
    expect(porta.chamadas()).toBe(1)
    expect(segunda).toBe(primeira)

    expect(await lerCartao(db, "post", "thumb")).toBe(primeira)
  })

  it("guarda thumb e banner em linhas separadas", async () => {
    const porta = portaFalsa()
    const thumb = await obterCartao(db, "campanha", "thumb", porta.imagem)
    const banner = await obterCartao(db, "campanha", "banner", porta.imagem)
    expect(porta.chamadas()).toBe(2)
    expect(thumb).not.toBe(banner)
    expect(await lerCartao(db, "campanha", "thumb")).toBe(thumb)
    expect(await lerCartao(db, "campanha", "banner")).toBe(banner)
  })

  it("lista só as miniaturas já geradas, por id de cartão", async () => {
    const porta = portaFalsa()
    await obterCartao(db, "texto", "thumb", porta.imagem)
    await obterCartao(db, "site", "banner", porta.imagem)

    const mapa = await cartoesSalvos(db)
    expect(mapa.thumb.texto).toContain("cdn.example.com")
    // The banner is for the selected strip, not the grid.
    expect(mapa.thumb.site).toBeUndefined()
    expect(mapa.banner.site).toContain("cdn.example.com")
  })

  it("porta que falha não grava linha nenhuma", async () => {
    const quebrada = async () => {
      throw new Error("porta fora do ar")
    }
    await expect(obterCartao(db, "musica", "thumb", quebrada)).rejects.toThrow("porta fora do ar")
    expect(await lerCartao(db, "musica", "thumb")).toBeNull()
  })
})
