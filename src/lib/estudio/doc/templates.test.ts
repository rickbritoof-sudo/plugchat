// Every one of the fifteen archetypes renders valid, sanitised markup; required fields fail
// closed; the highlight wraps only a literal excerpt; user text never reaches the markup raw.

import { describe, expect, it } from "vitest"
import { sanitizarCss, sanitizarMarkup } from "./sanitizar"
import { temaDasCores } from "./tema"
import { TEMPLATES, TEMPLATE_FIM, templatePorId, templatesPorKind } from "./templates"
import type { Campos, RenderCtx, TemplateDef } from "./tipos"

const ctx = (width = 1080, height = 1350): RenderCtx => ({
  width,
  height,
  tema: temaDasCores(null),
  marca: { nome: "Padaria do Bairro", logoUrl: null },
})

const campos: Campos = {
  rotulo: "Novidade",
  icone: "★",
  titulo: "Plano de hoje especial",
  destaque: "especial",
  texto: ["Primeiro parágrafo com **negrito**.", "Segundo parágrafo."],
  botao: "Peça já",
  adesivo: "em minutos",
  anotacao: "sem improviso",
  itens: ["Rápido", "Seguro", "Bonito", "Local", "Barato"],
  cards: [
    { icone: "✓", titulo: "Pedido pronto", sub: "Qui, 12 de nov" },
    { icone: "★", titulo: "Entrega", sub: "Até 30 min" },
    { icone: "♥", titulo: "Agendado", sub: "Amanhã" },
  ],
  baloes: [
    { de: "pessoa", texto: "Tem pão quente?" },
    { de: "marca", texto: "Saiu agora do forno ✓" },
  ],
  depoimentos: [
    { nome: "Ana", texto: "Melhor pão do bairro." },
    { nome: "Bruno", texto: "Chega quentinho em casa." },
  ],
  numeros: [
    { valor: "98%", legenda: "clientes satisfeitos" },
    { valor: "+12 mil", legenda: "pedidos entregues" },
  ],
  marcados: [4, 7, 11, 14],
  imagem: "/api/estudio/midia/abc",
  imagens: [
    "/api/estudio/midia/a", "/api/estudio/midia/b", "/api/estudio/midia/c", "/api/estudio/midia/d",
  ],
}

const render = (tpl: TemplateDef, c: Campos = campos, c2: RenderCtx = ctx()) => {
  const r = tpl.render(c, c2)
  expect(r, tpl.id).not.toBeNull()
  return r!
}

describe("catálogo de templates", () => {
  it("são quinze: sete capas, sete miolos e um fechamento", () => {
    expect(TEMPLATES).toHaveLength(15)
    expect(templatesPorKind("capa")).toHaveLength(7)
    expect(templatesPorKind("miolo")).toHaveLength(7)
    expect(templatesPorKind("fim")).toHaveLength(1)
    expect(TEMPLATE_FIM).toBe("fim-chamada")
    expect(templatePorId("capa-lista")?.kind).toBe("capa")
    expect(templatePorId("nao-existe")).toBeNull()
    expect(templatePorId("toString")).toBeNull()
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(15)
  })

  for (const tpl of TEMPLATES) {
    describe(tpl.id, () => {
      it("renderiza markup e css válidos e idempotentes no sanitizador", () => {
        const r = render(tpl)
        expect(r.markup).toContain('id="slide"')
        expect(r.markup).toContain(`data-template="${tpl.id}"`)
        expect(r.markup).toContain(`bc-tpl-${tpl.id}`)
        expect(r.markup).toContain(`bc-fundo-${tpl.fundos[0]}`)
        expect(sanitizarMarkup(r.markup)).toBe(r.markup)
        expect(sanitizarCss(r.css)).toBe(r.css)
        expect(r.css).toContain(`#slide.bc-tpl-${tpl.id}`)
      })

      const usaTitulo = tpl.campos.some((c) => c.name === "titulo")
      const usaTexto = tpl.campos.some((c) => c.name === "texto")

      it("destaca o trecho exato do título e escapa o resto", () => {
        const r = render(tpl)
        if (usaTitulo) {
          expect(r.markup).toContain('<span class="bc-destaque">especial</span>')
        }
        const r2 = render(tpl, {
          ...campos,
          titulo: "Olá <script>alert(1)</script>",
          destaque: "",
          rotulo: '<img src=x onerror="alert(1)">',
          texto: "Texto <b onmouseover=alert(1)>ok</b>",
        })
        expect(r2.markup).not.toContain("<script")
        expect(r2.markup).not.toContain("<b onmouseover")
        expect(r2.markup).not.toContain("<img src=x")
        if (tpl.campos.some((c) => c.name === "rotulo")) {
          expect(r2.markup).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;")
        }
        if (usaTitulo) {
          expect(r2.markup).toContain("&lt;script&gt;")
          expect(r2.markup).toContain("Olá")
        }
        if (usaTexto) {
          expect(r2.markup).toContain("Texto &lt;b onmouseover=alert(1)&gt;ok&lt;/b&gt;")
        }
      })

      it(usaTitulo ? "sem título não renderiza" : "exige os dados confirmados do arquétipo", () => {
        if (usaTitulo) {
          expect(tpl.render({ ...campos, titulo: "" }, ctx())).toBeNull()
          expect(tpl.render({ ...campos, titulo: undefined }, ctx())).toBeNull()
        } else {
          expect(tpl.render({ ...campos, numeros: undefined }, ctx())).toBeNull()
          expect(tpl.render({ ...campos, numeros: [] }, ctx())).toBeNull()
        }
      })

      it("fundo fora da lista cai no primeiro permitido", () => {
        const proibido = tpl.fundos.includes("destaque") ? "claro" : "destaque"
        const r = tpl.render({ ...campos, fundo: proibido }, ctx())
        expect(r?.markup).toContain(`bc-fundo-${tpl.fundos[0]}`)
      })

      it("renderiza nos formatos 1:1, 9:16, 16:9 e 1.91:1", () => {
        for (const [w, h] of [[1080, 1080], [1080, 1920], [1200, 675], [1125, 600]]) {
          const r = tpl.render(campos, ctx(w, h))
          expect(r, `${tpl.id} @ ${w}x${h}`).not.toBeNull()
          expect(sanitizarMarkup(r!.markup)).toBe(r!.markup)
          expect(sanitizarCss(r!.css)).toBe(r!.css)
        }
      })
    })
  }
})

describe("regras por arquétipo", () => {
  it("depoimentos e números exigem dados confirmados", () => {
    const dep = templatePorId("miolo-depoimentos")!
    const num = templatePorId("miolo-numero")!
    expect(dep.render({ ...campos, depoimentos: undefined }, ctx())).toBeNull()
    expect(dep.render({ ...campos, depoimentos: [] }, ctx())).toBeNull()
    expect(num.render({ ...campos, numeros: undefined }, ctx())).toBeNull()
    expect(num.render({ ...campos, numeros: [] }, ctx())).toBeNull()
    expect(dep.requisitos).toContain("depoimentos")
    expect(num.requisitos).toContain("numeros")
  })

  it("fechamento usa o logo do campo, depois o da marca, e cai no nome", () => {
    const fim = templatePorId("fim-chamada")!
    const semLogo = render(fim)
    expect(semLogo.markup).toContain("Padaria do Bairro")
    expect(semLogo.markup).not.toContain("bc-logo")

    const comLogoMarca = fim.render(campos, { ...ctx(), marca: { nome: "Padaria", logoUrl: "/api/estudio/logo/xyz" } })
    expect(comLogoMarca?.markup).toContain('<img class="bc-logo" src="/api/estudio/logo/xyz"')
    expect(comLogoMarca?.markup).toContain('alt="Padaria"')

    const campoVence = fim.render({ ...campos, logo: "/api/estudio/logo/campo" }, ctx())
    expect(campoVence?.markup).toContain("/api/estudio/logo/campo")

    const logoInvalido = fim.render(
      { ...campos, logo: "https://evil.example/logo.png" },
      { ...ctx(), marca: { nome: "Padaria", logoUrl: "javascript:alert(1)" } },
    )
    expect(logoInvalido?.markup).not.toContain("bc-logo")
    expect(logoInvalido?.markup).toContain("Padaria")
  })

  it("calendário calcula os pontos para caber no formato", () => {
    const cal = templatePorId("capa-calendario")!
    const r = render(cal, { ...campos, fundo: "marca" })
    expect(r.markup).toContain("bc-fundo-marca")
    expect(r.markup).toContain("grid-template-columns:repeat(7,")
    const pontos = r.markup.match(/class="bc-ponto(?: |")/g) ?? []
    expect(pontos).toHaveLength(30)
    const marcados = r.markup.match(/bc-ponto-on/g) ?? []
    expect(marcados).toHaveLength(4)
    expect(r.markup).toContain("bc-ponto-extra")
  })

  it("grade de posts usa placeholder quando faltam imagens e corta no máximo seis", () => {
    const grade = templatePorId("miolo-grade")!
    const semFotos = render(grade, { ...campos, imagem: undefined, imagens: undefined })
    expect(semFotos.markup.match(/bc-placeholder-\d/g)?.length).toBe(3)
    const cheia = render(grade, {
      ...campos,
      imagens: Array.from({ length: 9 }, (_, i) => `/api/estudio/midia/${i}`),
    })
    expect(cheia.markup.match(/<img /g)?.length).toBe(6)
  })

  it("recurso aceita itens opcionais e renderiza negrito no parágrafo", () => {
    const rec = templatePorId("miolo-recurso")!
    const r = render(rec)
    expect(r.markup).toContain("<strong>negrito</strong>")
    expect(r.markup.match(/class="bc-item"/g)?.length).toBe(3)
    const semItens = rec.render({ ...campos, itens: undefined }, ctx())
    expect(semItens?.markup).not.toContain("bc-itens")
  })

  it("diálogo alterna pessoa e marca", () => {
    const dlg = templatePorId("capa-dialogo")!
    const r = render(dlg, { ...campos, fundo: "escuro" })
    expect(r.markup).toContain("bc-balao bc-pessoa")
    expect(r.markup).toContain("bc-balao bc-marca")
    expect(r.markup).toContain("bc-fundo-escuro")
  })
})
