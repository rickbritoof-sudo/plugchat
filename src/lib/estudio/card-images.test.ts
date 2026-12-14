import { describe, expect, it } from "vitest"
import { CATALOGO } from "./catalogo"
import { CENAS, CROPS, promptDoCartao, tipoDoCartao, urlDoCartao } from "./card-images"

describe("arte dos cartões", () => {
  it("tem uma cena para cada cartão do catálogo, sem sobra", () => {
    expect(Object.keys(CENAS).sort()).toEqual(CATALOGO.map((i) => i.id).sort())
  })

  it("pede o formato certo e proíbe texto na imagem", () => {
    const prompt = promptDoCartao("post", "thumb")
    expect(prompt).toContain(CROPS.thumb.aspect)
    expect(prompt).toContain("sem texto")
    expect(promptDoCartao("post", "banner")).toContain(CROPS.banner.aspect)
  })

  it("monta a URL da rota com o kind só quando não é thumb", () => {
    expect(urlDoCartao("post")).toBe("/api/estudio/cards/post")
    expect(urlDoCartao("post", "thumb")).toBe("/api/estudio/cards/post")
    expect(urlDoCartao("post", "banner")).toBe("/api/estudio/cards/post?kind=banner")
  })

  it("cai em thumb para qualquer coisa que não seja banner", () => {
    expect(tipoDoCartao("banner")).toBe("banner")
    expect(tipoDoCartao("thumb")).toBe("thumb")
    expect(tipoDoCartao(null)).toBe("thumb")
    expect(tipoDoCartao("x")).toBe("thumb")
  })
})
