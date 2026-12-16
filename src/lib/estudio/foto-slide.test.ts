import { describe, expect, it } from "vitest"
import { FOTO_SLIDE_MAX_BYTES, FOTO_SLIDE_LADO, fotoCabe, proximoLado } from "./foto-slide"

describe("foto por slide", () => {
  it("aceita imagem até 1 MB e recusa arquivo vazio, grande ou que não é imagem", () => {
    expect(FOTO_SLIDE_MAX_BYTES).toBe(1024 * 1024)
    expect(fotoCabe({ size: 1, type: "image/jpeg" })).toBe(true)
    expect(fotoCabe({ size: FOTO_SLIDE_MAX_BYTES, type: "image/png" })).toBe(true)
    expect(fotoCabe({ size: FOTO_SLIDE_MAX_BYTES + 1, type: "image/png" })).toBe(false)
    expect(fotoCabe({ size: 0, type: "image/jpeg" })).toBe(false)
    expect(fotoCabe({ size: 1000, type: "application/pdf" })).toBe(false)
    expect(fotoCabe({ size: 1000 })).toBe(true)
  })

  it("encolhe o lado em 10% e nunca abaixo de 320 px", () => {
    expect(FOTO_SLIDE_LADO).toBe(1600)
    expect(proximoLado(1600)).toBe(1440)
    expect(proximoLado(350)).toBe(320)
    expect(proximoLado(320)).toBe(320)
  })
})
