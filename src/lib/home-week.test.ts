import { describe, expect, it } from "vitest"
import { weekBars, weekPeak } from "./home-week"

const day = (n: number, i = 0) => ({ day: `2026-12-${String(i + 6).padStart(2, "0")}`, n })

describe("weekBars", () => {
  it("põe o dia mais cheio em 100 e o vazio no piso", () => {
    const bars = weekBars([day(0, 0), day(2, 1), day(8, 2)])
    expect(bars.map((b) => b.height)).toEqual([6, 25, 100])
    expect(bars.map((b) => b.n)).toEqual([0, 2, 8])
  })

  it("uma semana inteira em zero é uma linha reta, não uma divisão por zero", () => {
    const bars = weekBars([day(0, 0), day(0, 1), day(0, 2)])
    expect(bars.every((b) => b.height === 6)).toBe(true)
  })

  it("marca só o último dia como hoje", () => {
    const bars = weekBars([day(1, 0), day(3, 1), day(0, 2)])
    expect(bars.map((b) => b.today)).toEqual([false, false, true])
  })

  it("não devolve altura acima de 100 nem abaixo do piso", () => {
    const bars = weekBars([day(1, 0), day(100, 1)])
    expect(bars.every((b) => b.height >= 6 && b.height <= 100)).toBe(true)
  })
})

describe("weekPeak", () => {
  it("devolve o dia mais movimentado", () => {
    expect(weekPeak([day(0, 0), day(4, 1), day(1, 2)])?.n).toBe(4)
  })

  it("semana vazia não tem pico", () => {
    expect(weekPeak([day(0, 0), day(0, 1)])).toBeNull()
    expect(weekPeak([])).toBeNull()
  })
})
