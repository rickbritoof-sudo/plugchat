import { describe, expect, it } from "vitest"
import { FORMATOS } from "@/lib/brand-contract"
import {
  CATALOGO,
  FILTROS,
  abreFluxo,
  estaPronto,
  inicialDaPeca,
  itemPorId,
  itensDoFiltro,
  linkDaPeca,
  rotaDoItem,
  slidesDoItem,
  tipoDoFiltro,
} from "./catalogo"

describe("catálogo do estúdio", () => {
  it("só oferece formato que existe no contrato", () => {
    for (const i of CATALOGO) {
      if (i.formato === null) continue
      expect(Object.hasOwn(FORMATOS, i.formato)).toBe(true)
    }
  })

  it("tem os onze prontos no topo, na ordem do produto", () => {
    expect(CATALOGO.slice(0, 11).map((i) => i.id)).toEqual([
      "post", "carrossel", "quadrado", "panorama", "banner", "cartaz", "flyer", "encarte", "texto", "fio", "fotos",
    ])
    expect(CATALOGO.slice(0, 11).every((i) => i.formato !== null)).toBe(true)
  })

  it("não repete id", () => {
    const ids = CATALOGO.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("cada aba devolve só os seus cards", () => {
    for (const f of FILTROS) {
      if (f === "todos") continue
      const lista = itensDoFiltro(f)
      expect(lista.length).toBeGreaterThan(0)
      expect(lista.every((i) => i.filtro === f)).toBe(true)
    }
    expect(itensDoFiltro("todos")).toHaveLength(CATALOGO.length)
  })

  it("lê o id da URL sem explodir com lixo", () => {
    expect(itemPorId("post")?.id).toBe("post")
    expect(itemPorId("story")).toBeNull()
    expect(itemPorId(undefined)).toBeNull()
    expect(itemPorId(42)).toBeNull()
  })

  it("lê a aba da URL sem explodir com lixo", () => {
    expect(tipoDoFiltro("video")).toBe("video")
    expect(tipoDoFiltro("audio")).toBe("todos")
    expect(tipoDoFiltro(null)).toBe("todos")
  })

  it("o formato largo aceita um slide só", () => {
    const largo = itemPorId("panorama")!
    expect(slidesDoItem({ ...largo, slides: 5 })).toBe(1)
    expect(slidesDoItem({ ...largo, slides: 0 })).toBe(1)
    expect(slidesDoItem({ ...largo, slides: 99 })).toBe(1)
  })

  it("o carrossel começa com quatro slides e não passa de seis", () => {
    const carrossel = itemPorId("carrossel")!
    expect(carrossel.slides).toBe(4)
    expect(slidesDoItem({ ...carrossel, slides: 9 })).toBe(6)
  })

  it("cartaz, flyer e encarte abrem um slide só, no formato de impresso", () => {
    for (const id of ["cartaz", "flyer", "encarte"] as const) {
      const i = itemPorId(id)!
      expect(i.formato && FORMATOS[i.formato].destino).toBe("impresso")
      expect(slidesDoItem({ ...i, slides: 4 })).toBe(1)
    }
  })

  it("o banner usa o formato largo e não aceita segundo slide", () => {
    const banner = itemPorId("banner")!
    expect(banner.formato).toBe("feed-191x100")
    expect(slidesDoItem({ ...banner, slides: 3 })).toBe(1)
  })

  it("o fio abre com cinco partes, no formato de texto", () => {
    const fio = itemPorId("fio")!
    expect(fio.formato).toBe("text-fio")
    expect(fio.slides).toBe(5)
    expect(slidesDoItem(fio)).toBe(5)
    expect(FORMATOS["text-fio"].destino).toBe("texto")
  })

  it("post, carrossel e quadrado abrem a tela de criação com preset, slides e ideia", () => {
    const carrossel = itemPorId("carrossel")!
    const url = new URL(linkDaPeca("abc", carrossel, "sexta, pão quente"), "https://x.test")
    expect(url.pathname).toBe("/estudio/abc/criar")
    expect(url.searchParams.get("formato")).toBe("carrossel")
    expect(url.searchParams.has("slides")).toBe(false)
    expect(url.searchParams.get("ideia")).toBe("sexta, pão quente")

    const cinco = new URL(linkDaPeca("abc", { ...carrossel, slides: 5 }, ""), "https://x.test")
    expect(cinco.searchParams.get("slides")).toBe("5")

    const quadrado = new URL(linkDaPeca("abc", itemPorId("quadrado")!, ""), "https://x.test")
    expect(quadrado.pathname).toBe("/estudio/abc/criar")
    expect(quadrado.searchParams.get("formato")).toBe("quadrado")
  })

  it("formatos fora dos presets continuam abrindo a tela da peça", () => {
    const banner = itemPorId("banner")!
    const url = new URL(linkDaPeca("abc", banner, "promo"), "https://x.test")
    expect(url.pathname).toBe("/estudio/abc")
    expect(url.searchParams.get("formato")).toBe("feed-191x100")
    expect(url.searchParams.get("slides")).toBe("1")
    expect(url.searchParams.get("ideia")).toBe("promo")
  })

  it("ideia vazia não vira parâmetro", () => {
    const post = itemPorId("post")!
    const url = new URL(linkDaPeca("abc", post, "   "), "https://x.test")
    expect(url.searchParams.has("ideia")).toBe(false)
  })

  it("campanha abre fluxo sem formato e tem tela própria", () => {
    const campanha = itemPorId("campanha")!
    expect(campanha.formato).toBeNull()
    // It has no format, so it is not a piece — but it is not "em breve" either.
    expect(estaPronto(campanha)).toBe(false)
    expect(abreFluxo(campanha)).toBe(true)
    expect(estaPronto(itemPorId("post")!)).toBe(true)

    const url = new URL(rotaDoItem("abc", campanha, "sexta, pão quente"), "https://x.test")
    expect(url.pathname).toBe("/estudio/abc/campanha")
    expect(url.searchParams.get("ideia")).toBe("sexta, pão quente")
  })

  it("campanha sem ideia abre limpa, e as outras rotas continuam sendo a peça", () => {
    const campanha = itemPorId("campanha")!
    expect(rotaDoItem("abc", campanha, "   ")).toBe("/estudio/abc/campanha")

    const post = itemPorId("post")!
    expect(rotaDoItem("abc", post, "promo")).toBe(linkDaPeca("abc", post, "promo"))
  })

  it("post editável abre a tela de criação no modo editável e não é mais 'em breve'", () => {
    const editavel = itemPorId("editavel")!
    expect(editavel.formato).toBeNull()
    expect(estaPronto(editavel)).toBe(false)
    expect(abreFluxo(editavel)).toBe(true)
    const url = new URL(rotaDoItem("abc", editavel, "  promo  "), "https://x.test")
    expect(url.pathname).toBe("/estudio/abc/criar")
    expect(url.searchParams.get("formato")).toBe("post")
    expect(url.searchParams.get("modo")).toBe("editavel")
    expect(url.searchParams.get("ideia")).toBe("promo")
  })

  it("a peça abre com o que veio da URL, e o resto cai no padrão", () => {
    expect(inicialDaPeca({ formato: "feed-1x1", slides: "3", ideia: "  promo  " })).toEqual({
      formato: "feed-1x1",
      slides: 3,
      ideia: "promo",
    })
    expect(inicialDaPeca({})).toEqual({ formato: "feed-4x5", slides: 1, ideia: "" })
    expect(inicialDaPeca({ formato: "story-9x16", slides: "0" })).toEqual({
      formato: "feed-4x5",
      slides: 1,
      ideia: "",
    })
    expect(inicialDaPeca({ formato: "feed-191x100", slides: "4" }).slides).toBe(1)
    expect(inicialDaPeca({ formato: "print-a3", slides: "4" }).slides).toBe(1)
    expect(inicialDaPeca({ formato: "print-a3", slides: "4" }).formato).toBe("print-a3")
    expect(inicialDaPeca({ formato: "text-fio", slides: "1" }).slides).toBe(2)
    expect(inicialDaPeca({ formato: "text-fio", slides: "7" }).slides).toBe(7)
    expect(inicialDaPeca({ formato: "foto-4x5", slides: "4" }).slides).toBe(1)
  })
})
