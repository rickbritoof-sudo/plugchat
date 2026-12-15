// The seven cover archetypes. Each one names what the cover is for in `quando`, declares the
// backgrounds it accepts and the fields it reads; the renderer returns scoped CSS plus markup.
//
// Proportions are derived from `u = min(width, height) / 1080`, so the same archetype holds on
// 4:5, 1:1, 9:16 and the wide 16:9 / 1.91:1 canvases without a second set of rules.

import type { RenderCtx, TemplateDef } from "../tipos"
import {
  esc, fundoDoTemplate, midiaUnicaHtml, midiasHtml, raiz, rotuloHtml, temTitulo, tituloComDestaque,
} from "./comun"

const px = (u: number, n: number) => Math.round(u * n)
const unidade = (ctx: RenderCtx) => Math.min(ctx.width, ctx.height) / 1080

const capaLista: TemplateDef = (() => {
  const id = "capa-lista" as const
  const fundos = ["claro"] as const
  return {
    id,
    kind: "capa",
    nome: "Foto + lista colorida",
    quando: "Lista de produtos, serviços, etapas ou recursos (4 ou 5 nomes curtos). Foto com a pessoa ou o produto à direita.",
    fundos,
    campos: [
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o sublinhado" },
      { name: "cards", hint: "4 ou 5 blocos: icone + titulo (1–2 palavras); sub vazio" },
    ],
    ativos: [{ kinds: ["foto", "produto", "foto-tela"], min: 1, max: 1, hint: "foto com espaço livre em cima e à esquerda" }],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const cards = (campos.cards ?? []).slice(0, 5)
      const markup = raiz(id, fundo, [
        `<div class="bc-foto">${midiaUnicaHtml(campos, "Foto da capa")}</div>`,
        `<div class="bc-conteudo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        cards.length
          ? `<ul class="bc-blocos">${cards
              .map(
                (c, i) =>
                  `<li class="bc-bloco"><span class="bc-bloco-num">${i + 1}</span><span class="bc-bloco-txt">${esc(c.titulo)}${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</span></li>`,
              )
              .join("")}</ul>`
          : "",
        `</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-foto{position:absolute;top:0;right:0;width:44%;height:100%;overflow:hidden}`,
        `#slide.bc-tpl-${id} .bc-conteudo{position:absolute;left:0;top:0;width:57%;height:100%;padding:${px(u, 86)}px ${px(u, 40)}px ${px(u, 80)}px ${px(u, 76)}px;display:flex;flex-direction:column;gap:${px(u, 34)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;gap:${px(u, 8)}px;background:var(--bc-tinta);color:var(--bc-papel);border-radius:999px;padding:${px(u, 10)}px ${px(u, 22)}px;font-size:${px(u, 21)}px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{margin-top:${px(u, 10)}px;font-size:${px(u, 78)}px;line-height:1.02;font-weight:800;letter-spacing:-0.03em}`,
        `#slide.bc-tpl-${id} .bc-destaque{background:linear-gradient(transparent 66%,var(--bc-realce) 66%,var(--bc-realce) 92%,transparent 92%)}`,
        `#slide.bc-tpl-${id} .bc-blocos{margin-top:auto;list-style:none;display:flex;flex-direction:column;gap:${px(u, 14)}px}`,
        `#slide.bc-tpl-${id} .bc-bloco{display:flex;align-items:center;gap:${px(u, 18)}px;background:var(--bc-suave);border-radius:${px(u, 22)}px;padding:${px(u, 16)}px ${px(u, 20)}px}`,
        `#slide.bc-tpl-${id} .bc-bloco-num{flex:0 0 auto;width:${px(u, 46)}px;height:${px(u, 46)}px;border-radius:50%;background:var(--bc-primaria);color:var(--bc-sobre-primaria);display:flex;align-items:center;justify-content:center;font-size:${px(u, 24)}px;font-weight:800}`,
        `#slide.bc-tpl-${id} .bc-bloco-txt{display:flex;flex-direction:column;font-size:${px(u, 31)}px;font-weight:800;line-height:1.1}`,
        `#slide.bc-tpl-${id} .bc-bloco-txt small{font-size:${px(u, 21)}px;font-weight:600;color:var(--bc-apagada)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaFichas: TemplateDef = (() => {
  const id = "capa-fichas" as const
  const fundos = ["claro"] as const
  return {
    id,
    kind: "capa",
    nome: "Foto + fichas de informação",
    quando: "O produto ou o serviço em uso: uma foto com 1 a 3 fichas curtas de informação real (pedido pronto, horário, entrega, agendado).",
    fundos,
    campos: [
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o sublinhado" },
      { name: "cards", hint: "1 a 3 fichas: icone + titulo (informação real, 1–3 palavras) + sub (detalhe curto)" },
      { name: "imagem", hint: "foto com a pessoa ou o produto à esquerda ou no centro" },
    ],
    ativos: [{ kinds: ["foto", "produto", "foto-tela"], min: 1, max: 1, hint: "foto com a pessoa ou o produto à esquerda" }],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const cards = (campos.cards ?? []).slice(0, 3)
      const markup = raiz(id, fundo, [
        `<div class="bc-conteudo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        `<div class="bc-foto">${midiaUnicaHtml(campos, "Foto do produto em uso")}</div>`,
        cards.length
          ? `<div class="bc-fichas">${cards
              .map(
                (c) =>
                  `<div class="bc-ficha"><span class="bc-ficha-icone">${esc(c.icone || "✓")}</span><div class="bc-ficha-txt"><strong>${esc(c.titulo)}</strong>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</div></div>`,
              )
              .join("")}</div>`
          : "",
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-conteudo{position:absolute;left:0;top:0;width:100%;padding:${px(u, 76)}px ${px(u, 76)}px 0;display:flex;flex-direction:column;gap:${px(u, 26)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;gap:${px(u, 8)}px;color:var(--bc-apagada);font-size:${px(u, 22)}px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 84)}px;line-height:1;font-weight:800;letter-spacing:-0.035em;max-width:88%}`,
        `#slide.bc-tpl-${id} .bc-destaque{box-shadow:inset 0 -${px(u, 12)}px 0 var(--bc-suave)}`,
        `#slide.bc-tpl-${id} .bc-foto{position:absolute;left:0;bottom:0;width:68%;height:57%;border-top-right-radius:${px(u, 70)}px;overflow:hidden}`,
        `#slide.bc-tpl-${id} .bc-fichas{position:absolute;right:${px(u, 66)}px;bottom:${px(u, 110)}px;width:46%;display:flex;flex-direction:column;gap:${px(u, 16)}px}`,
        `#slide.bc-tpl-${id} .bc-ficha{display:flex;align-items:center;gap:${px(u, 16)}px;background:var(--bc-branca);border:1px solid var(--bc-suave);border-radius:${px(u, 24)}px;padding:${px(u, 20)}px ${px(u, 22)}px;box-shadow:0 ${px(u, 12)}px ${px(u, 28)}px rgba(0,0,0,0.12)}`,
        `#slide.bc-tpl-${id} .bc-ficha-icone{flex:0 0 auto;width:${px(u, 48)}px;height:${px(u, 48)}px;border-radius:${px(u, 14)}px;background:var(--bc-realce);color:var(--bc-sobre-realce);display:flex;align-items:center;justify-content:center;font-size:${px(u, 24)}px;font-weight:800}`,
        `#slide.bc-tpl-${id} .bc-ficha-txt{display:flex;flex-direction:column;line-height:1.15}`,
        `#slide.bc-tpl-${id} .bc-ficha-txt strong{font-size:${px(u, 28)}px;font-weight:800;color:var(--bc-tinta)}`,
        `#slide.bc-tpl-${id} .bc-ficha-txt small{font-size:${px(u, 20)}px;font-weight:600;color:var(--bc-apagada)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaCelular: TemplateDef = (() => {
  const id = "capa-celular" as const
  const fundos = ["claro"] as const
  return {
    id,
    kind: "capa",
    nome: "Foto + tela no celular",
    quando: "Provar que é real: a pessoa mostra o celular com a tela da marca (app, site, post) de verdade.",
    fundos,
    campos: [
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o sublinhado" },
      { name: "cards", hint: "0 a 2 fichas de informação real (opcional)" },
      { name: "imagem", hint: "foto com o celular já mostrando uma tela real" },
    ],
    ativos: [{ kinds: ["foto-tela"], min: 1, max: 1, hint: "foto com o celular já mostrando uma tela real" }],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const cards = (campos.cards ?? []).slice(0, 2)
      const markup = raiz(id, fundo, [
        `<div class="bc-conteudo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        cards.length
          ? `<div class="bc-chips">${cards.map((c) => `<span class="bc-chip">${c.icone ? `<b>${esc(c.icone)}</b>` : ""}${esc(c.titulo)}</span>`).join("")}</div>`
          : "",
        `</div>`,
        `<div class="bc-celular"><span class="bc-notch" aria-hidden="true"></span><div class="bc-tela">${midiaUnicaHtml(campos, "Tela do celular")}</div></div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-conteudo{position:absolute;left:0;top:0;width:64%;height:100%;padding:${px(u, 100)}px ${px(u, 30)}px ${px(u, 90)}px ${px(u, 76)}px;display:flex;flex-direction:column;gap:${px(u, 30)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;background:var(--bc-suave);color:var(--bc-tinta);border-radius:999px;padding:${px(u, 10)}px ${px(u, 20)}px;font-size:${px(u, 21)}px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 82)}px;line-height:1.02;font-weight:800;letter-spacing:-0.035em}`,
        `#slide.bc-tpl-${id} .bc-destaque{color:var(--bc-acento)}`,
        `#slide.bc-tpl-${id} .bc-chips{margin-top:auto;display:flex;flex-direction:column;align-items:flex-start;gap:${px(u, 12)}px}`,
        `#slide.bc-tpl-${id} .bc-chip{display:inline-flex;align-items:center;gap:${px(u, 10)}px;background:var(--bc-branca);border:1px solid var(--bc-suave);border-radius:999px;padding:${px(u, 14)}px ${px(u, 24)}px;font-size:${px(u, 25)}px;font-weight:700;color:var(--bc-tinta)}`,
        `#slide.bc-tpl-${id} .bc-chip b{color:var(--bc-acento)}`,
        `#slide.bc-tpl-${id} .bc-celular{position:absolute;right:5%;top:50%;height:76%;width:auto;aspect-ratio:9/19;transform:translateY(-50%) rotate(4deg);background:var(--bc-tinta);border-radius:${px(u, 66)}px;padding:${px(u, 16)}px;box-shadow:0 ${px(u, 36)}px ${px(u, 70)}px rgba(0,0,0,0.22)}`,
        `#slide.bc-tpl-${id} .bc-notch{position:absolute;top:${px(u, 28)}px;left:50%;transform:translateX(-50%);width:34%;height:${px(u, 27)}px;border-radius:999px;background:var(--bc-tinta);z-index:2}`,
        `#slide.bc-tpl-${id} .bc-tela{width:100%;height:100%;border-radius:${px(u, 52)}px;overflow:hidden;background:var(--bc-papel)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaDialogo: TemplateDef = (() => {
  const id = "capa-dialogo" as const
  const fundos = ["escuro", "marca", "claro"] as const
  return {
    id,
    kind: "capa",
    nome: "Conversa com a marca",
    quando: "Mostrar como é simples: a pessoa pede, a marca resolve. A história em 3 a 5 balões curtos.",
    fundos,
    campos: [
      { name: "fundo", hint: "escuro, marca ou claro" },
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o destaque" },
      { name: "baloes", hint: "3 a 5 balões alternando pessoa e marca, cada um até 160 caracteres; o último é da marca" },
    ],
    ativos: [],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const baloes = (campos.baloes ?? []).slice(0, 5)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        baloes.length
          ? `<div class="bc-chat">${baloes.map((b) => `<div class="bc-balao bc-${b.de}">${esc(b.texto)}</div>`).join("")}</div>`
          : "",
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-topo{padding:${px(u, 90)}px ${px(u, 76)}px 0;display:flex;flex-direction:column;gap:${px(u, 24)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;background:var(--bc-realce);color:var(--bc-sobre-realce);border-radius:999px;padding:${px(u, 10)}px ${px(u, 22)}px;font-size:${px(u, 21)}px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 78)}px;line-height:1.02;font-weight:800;letter-spacing:-0.035em;max-width:90%}`,
        `#slide.bc-tpl-${id} .bc-chat{position:absolute;left:${px(u, 76)}px;right:${px(u, 76)}px;bottom:${px(u, 86)}px;display:flex;flex-direction:column;gap:${px(u, 18)}px}`,
        `#slide.bc-tpl-${id} .bc-balao{max-width:80%;padding:${px(u, 22)}px ${px(u, 30)}px;border-radius:${px(u, 30)}px;font-size:${px(u, 32)}px;font-weight:700;line-height:1.25}`,
        `#slide.bc-tpl-${id} .bc-pessoa{align-self:flex-start;background:var(--bc-papel);color:var(--bc-tinta);border-bottom-left-radius:${px(u, 8)}px}`,
        `#slide.bc-tpl-${id} .bc-marca{align-self:flex-end;background:var(--bc-realce);color:var(--bc-sobre-realce);border-bottom-right-radius:${px(u, 8)}px}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaCalendario: TemplateDef = (() => {
  const id = "capa-calendario" as const
  const fundos = ["marca", "escuro"] as const
  return {
    id,
    kind: "capa",
    nome: "Calendário em bolinhas",
    quando: "Constância, agenda e planejamento: o mês em bolinhas, dias marcados em branco e os especiais em destaque.",
    fundos,
    campos: [
      { name: "fundo", hint: "marca ou escuro" },
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o destaque" },
      { name: "adesivo", hint: "pílula curta sobre o calendário, até 40 caracteres" },
      { name: "anotacao", hint: "anotação à mão embaixo, até 60 caracteres" },
      { name: "marcados", hint: "dias do mês (1 a 30) que ficam marcados; opcional" },
    ],
    ativos: [],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const marcados = new Set(campos.marcados?.length ? campos.marcados : [4, 7, 11, 14, 18, 21, 25, 28])
      const primeiro = [...marcados].sort((a, b) => a - b)[0]

      // The cell is the largest square that fits both the sheet's width and the vertical room
      // left under the title block; 7 columns × 5 rows plus header and note always fit.
      const pad = px(u, 76)
      const padCal = px(u, 48)
      const gap = px(u, 16)
      const larguraCelula = (ctx.width - 2 * pad - 2 * padCal - 6 * gap) / 7
      const alturaLivre = ctx.height - px(u, 92 + 72 + 320 + 80 + 60 + 100)
      const celula = Math.max(px(u, 24), Math.floor(Math.min(larguraCelula, (alturaLivre - 4 * gap) / 5)))
      const larguraCal = 7 * celula + 6 * gap + 2 * padCal

      const dias = ["D", "S", "T", "Q", "Q", "S", "S"]
      const pontos = Array.from({ length: 30 }, (_, i) => {
        const dia = i + 1
        const cls = marcados.has(dia)
          ? dia === primeiro
            ? "bc-ponto bc-ponto-on bc-ponto-extra"
            : "bc-ponto bc-ponto-on"
          : "bc-ponto"
        return `<span class="${cls}"></span>`
      }).join("")
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        `<div class="bc-cal">`,
        campos.adesivo ? `<span class="bc-adesivo">${esc(campos.adesivo)}</span>` : "",
        `<div class="bc-dias" style="grid-template-columns:repeat(7,${celula}px);gap:${gap}px">${dias.map((d) => `<span>${d}</span>`).join("")}</div>`,
        `<div class="bc-pontos" style="grid-template-columns:repeat(7,${celula}px);gap:${gap}px">${pontos}</div>`,
        `</div>`,
        campos.anotacao ? `<div class="bc-anotacao">${esc(campos.anotacao)}</div>` : "",
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;align-items:center;padding:${px(u, 92)}px ${pad}px ${px(u, 72)}px}`,
        `#slide.bc-tpl-${id} .bc-topo{align-self:stretch;display:flex;flex-direction:column;gap:${px(u, 22)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;color:inherit;opacity:0.75;font-size:${px(u, 22)}px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 82)}px;line-height:1.02;font-weight:800;letter-spacing:-0.035em;max-width:92%}`,
        `#slide.bc-tpl-${id} .bc-cal{position:relative;margin-top:auto;margin-bottom:${px(u, 80)}px;width:${larguraCal}px;background:var(--bc-papel);color:var(--bc-tinta);border-radius:${px(u, 42)}px;padding:${px(u, 54)}px ${padCal}px ${px(u, 44)}px}`,
        `#slide.bc-tpl-${id} .bc-adesivo{position:absolute;top:-${px(u, 26)}px;right:${px(u, 44)}px;background:var(--bc-realce);color:var(--bc-sobre-realce);border-radius:999px;padding:${px(u, 14)}px ${px(u, 30)}px;font-size:${px(u, 27)}px;font-weight:800;transform:rotate(-3deg)}`,
        `#slide.bc-tpl-${id} .bc-dias{display:grid;justify-content:center;margin-bottom:${px(u, 18)}px;text-align:center;font-size:${Math.max(10, px(u, 20))}px;font-weight:800;color:var(--bc-apagada)}`,
        `#slide.bc-tpl-${id} .bc-pontos{display:grid;justify-content:center}`,
        `#slide.bc-tpl-${id} .bc-ponto{width:${celula}px;height:${celula}px;border-radius:50%;background:var(--bc-suave)}`,
        `#slide.bc-tpl-${id} .bc-ponto-on{background:var(--bc-tinta)}`,
        `#slide.bc-tpl-${id} .bc-ponto-extra{background:var(--bc-realce);box-shadow:0 0 0 ${Math.max(2, px(u, 6))}px var(--bc-suave)}`,
        `#slide.bc-tpl-${id} .bc-anotacao{position:absolute;left:${px(u, 100)}px;bottom:${px(u, 44)}px;font-family:var(--bc-fonte-manuscrita);font-size:${px(u, 38)}px;font-weight:700;transform:rotate(-2deg)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaPortfolio: TemplateDef = (() => {
  const id = "capa-portfolio" as const
  const fundos = ["marca", "escuro", "destaque"] as const
  return {
    id,
    kind: "capa",
    nome: "Leque de trabalhos",
    quando: "Prova social ou portfólio: 4 posts e vídeos reais da marca ou de clientes em leque.",
    fundos,
    campos: [
      { name: "fundo", hint: "marca, escuro ou destaque" },
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 7 palavras", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o destaque" },
      { name: "adesivo", hint: "pílula curta embaixo, até 40 caracteres" },
      { name: "imagens", hint: "4 imagens de posts reais" },
    ],
    ativos: [{ kinds: ["foto", "print", "video"], min: 4, max: 4, hint: "posts variados, pelo menos um vídeo quando houver" }],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const cartoes = midiasHtml(campos, 4, 4, "bc-midia")
      const alturaLeque = Math.round(ctx.height * 0.42)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        `<div class="bc-leque">${cartoes.map((m, i) => `<div class="bc-cartao bc-cartao-${i + 1}">${m}</div>`).join("")}</div>`,
        campos.adesivo ? `<div class="bc-adesivo">${esc(campos.adesivo)}</div>` : "",
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-topo{padding:${px(u, 92)}px ${px(u, 76)}px 0;display:flex;flex-direction:column;gap:${px(u, 22)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;color:inherit;opacity:0.75;font-size:${px(u, 22)}px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 82)}px;line-height:1.02;font-weight:800;letter-spacing:-0.035em;max-width:90%}`,
        `#slide.bc-tpl-${id} .bc-leque{position:absolute;left:${px(u, 40)}px;right:${px(u, 40)}px;bottom:${px(u, 190)}px;height:${alturaLeque}px}`,
        `#slide.bc-tpl-${id} .bc-cartao{position:absolute;left:50%;bottom:0;height:76%;width:auto;aspect-ratio:4/5;border-radius:${px(u, 30)}px;overflow:hidden;border:${px(u, 10)}px solid var(--bc-papel);background:var(--bc-papel);box-shadow:0 ${px(u, 24)}px ${px(u, 50)}px rgba(0,0,0,0.25)}`,
        `#slide.bc-tpl-${id} .bc-cartao-1{transform:translateX(-158%) rotate(-16deg)}`,
        `#slide.bc-tpl-${id} .bc-cartao-2{transform:translateX(-86%) rotate(-5deg)}`,
        `#slide.bc-tpl-${id} .bc-cartao-3{transform:translateX(-14%) rotate(5deg)}`,
        `#slide.bc-tpl-${id} .bc-cartao-4{transform:translateX(58%) rotate(16deg)}`,
        `#slide.bc-tpl-${id} .bc-adesivo{position:absolute;left:50%;bottom:${px(u, 86)}px;transform:translateX(-50%);background:var(--bc-papel);color:var(--bc-tinta);border-radius:999px;padding:${px(u, 14)}px ${px(u, 30)}px;font-size:${px(u, 26)}px;font-weight:800;white-space:nowrap}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const capaSelos: TemplateDef = (() => {
  const id = "capa-selos" as const
  const fundos = ["marca", "escuro"] as const
  return {
    id,
    kind: "capa",
    nome: "Palavras em selos",
    quando: "Produtos, formatos, segmentos ou recursos: as palavras-chave viram selos inclinados. Fundo de cor chapada.",
    fundos,
    campos: [
      { name: "fundo", hint: "marca ou escuro" },
      { name: "rotulo", hint: "rótulo do topo, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 9 palavras (cabe em 3 linhas)", obrigatorio: true },
      { name: "destaque", hint: "trecho exato do título que ganha o destaque (de preferência o fim)" },
      { name: "itens", hint: "5 a 8 selos de 1–3 palavras (até 18 caracteres cada)" },
      { name: "anotacao", hint: "anotação à mão curta (opcional), até 18 caracteres" },
    ],
    ativos: [],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const itens = (campos.itens ?? []).slice(0, 8)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        rotuloHtml(campos),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        itens.length ? `<div class="bc-selos">${itens.map((it, i) => `<span class="bc-selo bc-selo-${i % 4}">${esc(it)}</span>`).join("")}</div>` : "",
        campos.anotacao ? `<div class="bc-anotacao">${esc(campos.anotacao)}</div>` : "",
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id} .bc-topo{padding:${px(u, 86)}px ${px(u, 76)}px 0;display:flex;flex-direction:column;gap:${px(u, 22)}px}`,
        `#slide.bc-tpl-${id} .bc-rotulo{display:inline-flex;align-self:flex-start;align-items:center;color:inherit;opacity:0.75;font-size:${px(u, 22)}px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase}`,
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 82)}px;line-height:1;font-weight:800;letter-spacing:-0.035em;max-width:94%}`,
        `#slide.bc-tpl-${id} .bc-selos{position:absolute;left:${px(u, 60)}px;right:${px(u, 60)}px;bottom:${px(u, 130)}px;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:${px(u, 20)}px}`,
        `#slide.bc-tpl-${id} .bc-selo{display:inline-flex;align-items:center;border-radius:999px;padding:${px(u, 18)}px ${px(u, 36)}px;font-size:${px(u, 36)}px;font-weight:800;letter-spacing:-0.02em;white-space:nowrap}`,
        `#slide.bc-tpl-${id} .bc-selo-0{background:var(--bc-papel);color:var(--bc-tinta);transform:rotate(-5deg)}`,
        `#slide.bc-tpl-${id} .bc-selo-1{background:var(--bc-realce);color:var(--bc-sobre-realce);transform:rotate(4deg)}`,
        `#slide.bc-tpl-${id} .bc-selo-2{background:var(--bc-acento);color:var(--bc-sobre-acento);transform:rotate(3deg)}`,
        `#slide.bc-tpl-${id} .bc-selo-3{background:transparent;color:inherit;border:${px(u, 3)}px solid currentColor;transform:rotate(-3deg)}`,
        `#slide.bc-tpl-${id} .bc-anotacao{position:absolute;right:${px(u, 86)}px;bottom:${px(u, 62)}px;font-family:var(--bc-fonte-manuscrita);font-size:${px(u, 36)}px;font-weight:700;transform:rotate(-3deg)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

export const CAPAS: readonly TemplateDef[] = [
  capaLista, capaFichas, capaCelular, capaDialogo, capaCalendario, capaPortfolio, capaSelos,
]
