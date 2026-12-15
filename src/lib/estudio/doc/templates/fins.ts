// The closing archetype: always the last slide, always on the dark canvas. With a photo, the
// photo fills the sheet under a scrim; without one, the theme ink is the scene. The button is
// the accent pill and the logo falls back to the brand name set in tracked capitals.

import type { RenderCtx, TemplateDef } from "../tipos"
import { esc, fundoDoTemplate, midiaHtml, raiz, textoRico, tituloComDestaque } from "./comun"
import { urlPermitida } from "../sanitizar"

const px = (u: number, n: number) => Math.round(u * n)
const unidade = (ctx: RenderCtx) => Math.min(ctx.width, ctx.height) / 1080

const fimChamada: TemplateDef = (() => {
  const id = "fim-chamada" as const
  const fundos = ["escuro"] as const
  return {
    id,
    kind: "fim",
    nome: "Cena da marca + chamada",
    quando: "Sempre o último slide: uma cena, a chamada, o botão e o logo. Sem imagem, a chamada no fundo escuro.",
    fundos,
    campos: [
      { name: "titulo", hint: "pergunta ou chamada de até 10 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha a cor de destaque (o fim)" },
      { name: "texto", hint: "1 frase curta (até 140 caracteres)" },
      { name: "botao", hint: "texto do botão, 2–3 palavras (ex.: Link na bio, Peça já)" },
    ],
    ativos: [{ kinds: ["foto", "produto", "print"], min: 0, max: 1, hint: "a cena que combina com o tema (mascote, pessoa da marca, foto)" }],
    requisitos: [],
    render(campos, ctx) {
      if (!campos.titulo || !campos.titulo.trim()) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const url = campos.imagem ?? campos.imagens?.[0]
      const cena = url ? `<div class="bc-cena">${midiaHtml(url, "Cena da marca")}</div><div class="bc-scrim" aria-hidden="true"></div>` : ""
      const logo = [campos.logo, ctx.marca.logoUrl].find((v): v is string => Boolean(v && urlPermitida(v)))
      const marca = logo
        ? `<img class="bc-logo" src="${esc(logo)}" alt="${esc(ctx.marca.nome.slice(0, 80))}">`
        : `<div class="bc-marca-nome">${esc(ctx.marca.nome)}</div>`
      const texto = typeof campos.texto === "string" ? campos.texto : (campos.texto ?? []).join(" ")
      const markup = raiz(id, fundo, [
        cena,
        `<div class="bc-conteudo">`,
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo, campos.destaque)}</h1>`,
        texto ? `<p class="bc-par">${textoRico(texto)}</p>` : "",
        campos.botao ? `<div class="bc-botao">${esc(campos.botao)}</div>` : "",
        `</div>`,
        `<div class="bc-rodape">${marca}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 80)}px}`,
        `#slide.bc-tpl-${id} .bc-cena{position:absolute;inset:0}`,
        `#slide.bc-tpl-${id} .bc-cena .bc-midia{width:100%;height:100%;object-fit:cover;display:block}`,
        `#slide.bc-tpl-${id} .bc-scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,16,32,0.2),rgba(11,16,32,0.88))}`,
        `#slide.bc-tpl-${id} .bc-conteudo{position:relative;margin-top:auto;display:flex;flex-direction:column;gap:${px(u, 24)}px}`,
        `#slide.bc-tpl-${id} .bc-titulo{margin:0;font-size:${px(u, 86)}px;line-height:1.02;font-weight:800;letter-spacing:-0.035em}`,
        `#slide.bc-tpl-${id} .bc-destaque{color:var(--bc-realce)}`,
        `#slide.bc-tpl-${id} .bc-par{margin:0;font-size:${px(u, 31)}px;line-height:1.35;font-weight:600;opacity:0.86}`,
        `#slide.bc-tpl-${id} .bc-botao{align-self:flex-start;background:var(--bc-realce);color:var(--bc-sobre-realce);border-radius:999px;padding:${px(u, 22)}px ${px(u, 44)}px;font-size:${px(u, 32)}px;font-weight:800;line-height:1.1}`,
        `#slide.bc-tpl-${id} .bc-rodape{position:relative;margin-top:${px(u, 48)}px;display:flex;align-items:center;min-height:${px(u, 56)}px}`,
        `#slide.bc-tpl-${id} .bc-logo{height:${px(u, 56)}px;max-width:44%;object-fit:contain;display:block}`,
        `#slide.bc-tpl-${id} .bc-marca-nome{font-size:${px(u, 26)}px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase}`,
      ].join("")
      return { markup, css }
    },
  }
})()

export const FINS: readonly TemplateDef[] = [fimChamada]
