// Sanitizer contract: model HTML and editor CSS are untrusted input. The tests pin the allowlist
// boundaries — XSS payloads vanish, selectors cannot escape the slide, CSS values cannot load
// external resources or run code, and legitimate template markup passes through untouched.

import { describe, expect, it } from "vitest"
import { sanitizarCss, sanitizarMarkup, urlPermitida } from "./sanitizar"

describe("sanitizarMarkup", () => {
  it("remove tags perigosas e todo o conteúdo delas", () => {
    const html =
      '<div class="ok">Oi<script>alert(1)</script><style>body{display:none}</style><iframe src="x"></iframe></div>'
    const saida = sanitizarMarkup(html)
    expect(saida).toBe('<div class="ok">Oi</div>')
    expect(saida).not.toMatch(/script|style|iframe|alert/i)
  })

  it("descarta atributos de evento e URLs javascript:", () => {
    const html = '<div onclick="alert(1)" onmouseover="x()"><a href="javascript:alert(1)">link</a></div>'
    const saida = sanitizarMarkup(html)
    expect(saida).not.toMatch(/onclick|onmouseover|javascript:/i)
    expect(saida).toContain("link")
  })

  it("só aceita imagem das rotas do estúdio ou data URL de upload", () => {
    expect(urlPermitida("/api/estudio/midia/abc")).toBe(true)
    expect(urlPermitida("/api/estudio/logo/abc-123?x=1")).toBe(true)
    expect(urlPermitida("https://evil.example/x.png")).toBe(false)
    expect(urlPermitida("//evil.example/x.png")).toBe(false)
    expect(urlPermitida("/api/estudio/../admin")).toBe(false)
    expect(urlPermitida("data:image/png;base64,AAAA")).toBe(true)
    expect(urlPermitida("data:text/html;base64,AAAA")).toBe(false)
    expect(urlPermitida("javascript:alert(1)")).toBe(false)
  })

  it("imagem externa ou sem src some; imagem permitida fica", () => {
    const externa = sanitizarMarkup('<img src="https://evil.example/a.png" alt="x">')
    expect(externa).toBe("")
    const local = sanitizarMarkup('<img class="bc-midia" src="/api/estudio/midia/a" alt="Foto &amp; cor">')
    expect(local).toBe('<img class="bc-midia" src="/api/estudio/midia/a" alt="Foto &amp; cor">')
  })

  it("balanceia tags abertas e ignora fechamentos órfãos", () => {
    expect(sanitizarMarkup("<div><p>Oi</div></span>")).toBe("<div><p>Oi</p></div>")
  })

  it("escapa texto solto com < e >", () => {
    expect(sanitizarMarkup("a < b > c")).toBe("a &lt; b &gt; c")
  })

  it("permite estilo inline sanitizado e rejeita position fixed e url()", () => {
    const saida = sanitizarMarkup(
      '<div style="color:red;position:fixed;background:url(https://x/y);gap:4px">x</div>',
    )
    expect(saida).toContain("color:red")
    expect(saida).toContain("gap:4px")
    expect(saida).not.toMatch(/fixed|url\(/i)
  })

  it("bloqueia payload dentro de comentário ou tag quebrada repetida", () => {
    const saida = sanitizarMarkup("<<script>script>alert(1)<</script>/script>")
    expect(saida).not.toMatch(/<script/i)
    expect(sanitizarMarkup("")).toBe("")
    expect(sanitizarMarkup(null as unknown as string)).toBe("")
  })

  it("é idempotente", () => {
    const uma = sanitizarMarkup('<div class="a b"><p>Oi <strong>forte</strong></p><br><img src="/api/estudio/midia/1"></div>')
    expect(sanitizarMarkup(uma)).toBe(uma)
  })
})

describe("sanitizarCss", () => {
  it("mantém regras escopadas em #slide ou .bc-slide", () => {
    const css = '#slide.bc-tpl-capa-lista .bc-titulo{font-size:78px;color:var(--bc-tinta)}'
    expect(sanitizarCss(css)).toBe(css)
  })

  it("descarta seletores fora do slide", () => {
    expect(sanitizarCss("body{display:none}#slide .x{color:red}.fora{color:blue}")).toBe("#slide .x{color:red}")
  })

  it("remove at-rules inteiras, inclusive blocos aninhados", () => {
    const css = '@import url("https://x/y.css");@media (max-width:600px){#slide{color:red}}@font-face{font-family:X;src:url(x)}#slide{color:blue}'
    expect(sanitizarCss(css)).toBe("#slide{color:blue}")
  })

  it("bloqueia url(), expression(), javascript: e behavior", () => {
    const css =
      "#slide{background:url(https://x/y.png);width:expression(alert(1));behavior:url(x);color:blue}"
    const saida = sanitizarCss(css)
    expect(saida).toBe("#slide{color:blue}")
  })

  it("rejeita position fixed e propriedades desconhecidas", () => {
    const saida = sanitizarCss("#slide{position:fixed;unknown-prop:1;display:flex}")
    expect(saida).toBe("#slide{display:flex}")
  })

  it("aceita variáveis CSS de marca", () => {
    const css = "#slide{--bc-primaria:#3D5BF5;--bc-fonte-texto:\"Inter\", sans-serif}"
    expect(sanitizarCss(css)).toBe(css)
  })

  it("descarta regras aninhadas e lixo sem explodir", () => {
    expect(sanitizarCss("#slide{a{color:red}}color:blue")).toBe("")
    expect(sanitizarCss("}}}")).toBe("")
    expect(sanitizarCss(null as unknown as string)).toBe("")
  })
})
