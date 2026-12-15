import { describe, expect, it } from "vitest"
import { FORMATOS } from "@/lib/brand-contract"
import {
  FORMATOS_POST_LISTA, contratoDoFormatoPost, formatoPostDoContrato, formatoPostPorId,
  slidesDoFormato,
} from "./formatos"

describe("formatos do editor de posts", () => {
  it("tem os oito formatos do editor, todos apoiados no contrato", () => {
    expect(FORMATOS_POST_LISTA).toHaveLength(8)
    for (const f of FORMATOS_POST_LISTA) {
      const contrato = FORMATOS[f.formatoId]
      expect(contrato, f.id).toBeTruthy()
      expect(f.width).toBe(contrato.width)
      expect(f.height).toBe(contrato.height)
      expect(f.ratio).toBe(contrato.ratio)
      expect(contratoDoFormatoPost(f)).toBe(contrato)
    }
    expect(formatoPostPorId("story")).toMatchObject({ formatoId: "stories-unico", width: 1080, height: 1920 })
    expect(formatoPostPorId("post")).toMatchObject({ formatoId: "feed-4x5", carrossel: false })
    expect(formatoPostPorId("carrossel")).toMatchObject({ formatoId: "feed-4x5", carrossel: true })
    expect(formatoPostPorId("whatsapp")).toMatchObject({ formatoId: "whatsapp-banner", width: 1125, height: 600 })
    expect(formatoPostPorId("toString")).toBeNull()
    expect(formatoPostPorId(42)).toBeNull()
  })

  it("limita a quantidade de slides à faixa de cada formato", () => {
    const carrossel = formatoPostPorId("carrossel")!
    expect(slidesDoFormato(carrossel, 5)).toBe(5)
    expect(slidesDoFormato(carrossel, 99)).toBe(10)
    expect(slidesDoFormato(carrossel, 1)).toBe(2)
    expect(slidesDoFormato(carrossel, "abc")).toBe(5)
    expect(slidesDoFormato(formatoPostPorId("post")!, 4)).toBe(1)
    expect(slidesDoFormato(formatoPostPorId("landscape")!, 3)).toBe(1)
    expect(slidesDoFormato(formatoPostPorId("story-carrossel")!, 3)).toBe(3)
  })

  it("volta do contrato para o formato do editor conforme a contagem de slides", () => {
    expect(formatoPostDoContrato("feed-4x5", 1)?.id).toBe("post")
    expect(formatoPostDoContrato("feed-4x5", 4)?.id).toBe("carrossel")
    expect(formatoPostDoContrato("stories-unico", 1)?.id).toBe("story")
    expect(formatoPostDoContrato("stories-carrossel", 3)?.id).toBe("story-carrossel")
    expect(formatoPostDoContrato("stories-carrossel", 1)?.id).toBe("story-carrossel")
    expect(formatoPostDoContrato("post-landscape", 1)?.id).toBe("landscape")
    expect(formatoPostDoContrato("nao-existe", 1)).toBeNull()
  })
})
