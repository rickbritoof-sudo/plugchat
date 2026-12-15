import { describe, expect, it } from "vitest"
import { CORES_PADRAO } from "@/lib/brand-contract"
import {
  contraste, hexParaRgb, luminancia, misturar, normalizarHex, rgbParaHex,
  temaDaMarca, temaDasCores, variaveisTema,
} from "./tema"

describe("tema das cores da marca", () => {
  it("normaliza hex de 3 e 6 dígitos e cai no padrão com lixo", () => {
    expect(normalizarHex("#abc", "#000000")).toBe("#AABBCC")
    expect(normalizarHex(" #3d5bf5 ", "#000000")).toBe("#3D5BF5")
    expect(normalizarHex("red", "#123456")).toBe("#123456")
    expect(normalizarHex("url(x)", "#123456")).toBe("#123456")
    expect(normalizarHex(42, "#123456")).toBe("#123456")
  })

  it("mistura linearmente e limita o peso", () => {
    expect(misturar("#000000", "#FFFFFF", 0.5)).toBe("#808080")
    expect(misturar("#000000", "#FFFFFF", 0)).toBe("#000000")
    expect(misturar("#000000", "#FFFFFF", 1)).toBe("#FFFFFF")
    expect(misturar("#000000", "#FFFFFF", 9)).toBe("#FFFFFF")
    expect(misturar("#000000", "#FFFFFF", Number.NaN)).toBe("#000000")
  })

  it("calcula luminância e escolhe texto legível", () => {
    expect(luminancia("#FFFFFF")).toBeCloseTo(1, 5)
    expect(luminancia("#000000")).toBeCloseTo(0, 5)
    expect(contraste("#FFFFFF")).toBe("#0B1020")
    expect(contraste("#000000")).toBe("#FFFFFF")
    expect(hexParaRgb("#FF8000")).toEqual([255, 128, 0])
    expect(rgbParaHex([300, -5, 12.6])).toBe("#FF000D")
  })

  it("deriva o tema do kit e usa fallback em cores inválidas", () => {
    const tema = temaDasCores({ primary: "#F5C400", secondary: "#1F2937", accent: "#EF4444" })
    expect(tema.primaria).toBe("#F5C400")
    expect(tema.realce).toBe("#EF4444")
    expect(tema.acento).toBe("#1F2937")
    // Yellow primary gets dark ink on top, not white.
    expect(tema.sobrePrimaria).toBe("#0B1020")
    // Dark secondary/accent get white text.
    expect(tema.sobreAcento).toBe("#FFFFFF")

    const quebrado = temaDasCores({ primary: "red", secondary: undefined, accent: "<script>" })
    expect(quebrado.primaria).toBe(CORES_PADRAO.primary)
    expect(quebrado.acento).toBe(CORES_PADRAO.secondary)
    expect(quebrado.realce).toBe(CORES_PADRAO.accent)

    expect(temaDaMarca(null).primaria).toBe(CORES_PADRAO.primary)
  })

  it("emite as variáveis CSS escopadas no seletor pedido", () => {
    const css = variaveisTema(temaDasCores(null), "#slide")
    expect(css.startsWith("#slide{")).toBe(true)
    expect(css).toContain("--bc-primaria:#0B1020")
    expect(css).toContain("--bc-realce:#F58A3C")
    expect(css).toContain("--bc-fonte-manuscrita:")
    expect(css.endsWith("}")).toBe(true)
    expect(variaveisTema(temaDasCores(null)).startsWith(":root{")).toBe(true)
  })
})
