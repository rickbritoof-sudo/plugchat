// The seven body archetypes. Same contract as the covers: fields it reads, backgrounds it
// accepts, the requirements that come from confirmed brand data, and scoped CSS measured in
// `u = min(width, height) / 1080`.

import type { RenderCtx, TemplateDef } from "../tipos"
import {
  esc, fundoDoTemplate, midiaHtml, midiaUnicaHtml, midiasHtml, paragrafosHtml, raiz,
  temTitulo, textoRico, tituloComDestaque,
} from "./comun"

const px = (u: number, n: number) => Math.round(u * n)
const unidade = (ctx: RenderCtx) => Math.min(ctx.width, ctx.height) / 1080

/** Pill label with the optional icon, used by every body template. */
function pilulaHtml(rotulo: string | undefined, icone: string | undefined): string {
  if (!rotulo && !icone) return ""
  return `<div class="bc-pilula">${icone ? `<span class="bc-pilula-icone">${esc(icone)}</span>` : ""}${rotulo ? `<span>${esc(rotulo)}</span>` : ""}</div>`
}

const cssPilula = (id: string, u: number) => [
  `#slide.bc-tpl-${id} .bc-pilula{display:inline-flex;align-self:flex-start;align-items:center;gap:${px(u, 10)}px;background:var(--bc-realce);color:var(--bc-sobre-realce);border-radius:999px;padding:${px(u, 12)}px ${px(u, 26)}px;font-size:${px(u, 23)}px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;line-height:1.1}`,
  `#slide.bc-tpl-${id} .bc-pilula-icone{font-size:${px(u, 26)}px;line-height:1}`,
].join("")

const cssTipografia = (id: string, u: number) => [
  `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 70)}px;line-height:1.04;font-weight:800;letter-spacing:-0.03em}`,
  `#slide.bc-tpl-${id} .bc-destaque{color:var(--bc-acento)}`,
  `#slide.bc-tpl-${id} .bc-par{margin:0;font-size:${px(u, 31)}px;line-height:1.4;font-weight:600;color:inherit;opacity:0.8}`,
  `#slide.bc-tpl-${id} .bc-par strong{font-weight:800;opacity:1}`,
].join("")

const mioloRecurso: TemplateDef = (() => {
  const id = "miolo-recurso" as const
  const fundos = ["claro", "escuro"] as const
  return {
    id,
    kind: "miolo",
    nome: "Novidade com a tela real",
    quando: "Uma novidade ou recurso do produto, app ou site, mostrado numa tela real (print).",
    fundos,
    campos: [
      { name: "fundo", hint: "claro ou escuro (alterne entre os slides)" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula: o nome do recurso, 1–3 palavras" },
      { name: "titulo", hint: "frase de 6 a 12 palavras" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "texto", hint: "1 ou 2 parágrafos curtos (até 180 caracteres cada); **negrito** para nomes de telas" },
      { name: "itens", hint: "0 a 3 transformações curtas em pílulas (opcional)" },
    ],
    ativos: [{ kinds: ["print"], min: 1, max: 1, hint: "o print da tela do recurso" }],
    requisitos: ["imagem"],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const itens = (campos.itens ?? []).slice(0, 3)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        pilulaHtml(campos.rotulo, campos.icone),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        paragrafosHtml(campos.texto),
        itens.length ? `<div class="bc-itens">${itens.map((it) => `<span class="bc-item">${textoRico(it)}</span>`).join("")}</div>` : "",
        `</div>`,
        `<div class="bc-print">${midiaUnicaHtml(campos, "Print da tela do recurso")}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 26)}px}`,
        `#slide.bc-tpl-${id} .bc-topo{display:flex;flex-direction:column;gap:${px(u, 20)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-itens{display:flex;flex-wrap:wrap;gap:${px(u, 12)}px}`,
        `#slide.bc-tpl-${id} .bc-item{display:inline-flex;align-items:center;border-radius:999px;padding:${px(u, 12)}px ${px(u, 24)}px;background:var(--bc-suave);color:var(--bc-tinta);font-size:${px(u, 25)}px;font-weight:700;line-height:1.1}`,
        `#slide.bc-tpl-${id} .bc-print{flex:1;min-height:${px(u, 180)}px;border-radius:${px(u, 30)}px;overflow:hidden;background:var(--bc-branca);border:1px solid var(--bc-suave);box-shadow:0 ${px(u, 18)}px ${px(u, 44)}px rgba(0,0,0,0.14)}`,
        `#slide.bc-tpl-${id} .bc-print .bc-midia{width:100%;height:100%;object-fit:contain;object-position:top center;display:block}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloPasso: TemplateDef = (() => {
  const id = "miolo-passo" as const
  const fundos = ["claro", "escuro"] as const
  return {
    id,
    kind: "miolo",
    nome: "Texto em cima, tela embaixo",
    quando: "Um passo ou uma tela do produto, app ou site: o título explica, o print mostra. Bom para sequência de passos.",
    fundos,
    campos: [
      { name: "fundo", hint: "claro ou escuro (alterne entre os slides)" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula, 1–3 palavras" },
      { name: "titulo", hint: "frase de 4 a 9 palavras" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "texto", hint: "1 parágrafo curto (até 160 caracteres)" },
    ],
    ativos: [{ kinds: ["print"], min: 1, max: 1, hint: "print horizontal (desktop) da tela" }],
    requisitos: ["imagem"],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        pilulaHtml(campos.rotulo, campos.icone),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        paragrafosHtml(campos.texto),
        `</div>`,
        `<div class="bc-print">${midiaUnicaHtml(campos, "Print da tela do passo")}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 30)}px}`,
        `#slide.bc-tpl-${id} .bc-topo{display:flex;flex-direction:column;gap:${px(u, 20)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 78)}px}`,
        `#slide.bc-tpl-${id} .bc-print{flex:1;min-height:${px(u, 200)}px;border-radius:${px(u, 30)}px;overflow:hidden;background:var(--bc-branca);border:1px solid var(--bc-suave);box-shadow:0 ${px(u, 18)}px ${px(u, 44)}px rgba(0,0,0,0.14)}`,
        `#slide.bc-tpl-${id} .bc-print .bc-midia{width:100%;height:100%;object-fit:contain;object-position:center top;display:block}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloGrade: TemplateDef = (() => {
  const gradeId = "miolo-grade" as const
  const fundos = ["claro", "escuro"] as const
  return {
    id: gradeId,
    kind: "miolo",
    nome: "Grade de posts",
    quando: "Mostrar trabalho real: posts da marca ou de clientes.",
    fundos,
    campos: [
      { name: "fundo", hint: "claro ou escuro" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula, 1–3 palavras" },
      { name: "titulo", hint: "frase de até 8 palavras" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "texto", hint: "1 frase curta (até 90 caracteres)" },
    ],
    ativos: [{ kinds: ["foto", "print", "video"], min: 3, max: 6, hint: "3 ou 6 posts variados" }],
    requisitos: ["imagens"],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const midias = midiasHtml(campos, 3, 6)
      const linhas = midias.length > 3 ? 2 : 1
      const markup = raiz(gradeId, fundo, [
        `<div class="bc-topo">`,
        pilulaHtml(campos.rotulo, campos.icone),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        campos.texto ? `<p class="bc-frase">${textoRico(typeof campos.texto === "string" ? campos.texto : campos.texto[0] ?? "")}</p>` : "",
        `</div>`,
        `<div class="bc-grade bc-grade-${linhas}">${midias
          .map((m) => `<div class="bc-post">${m}</div>`)
          .join("")}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${gradeId}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 28)}px}`,
        `#slide.bc-tpl-${gradeId} .bc-topo{display:flex;flex-direction:column;gap:${px(u, 18)}px}`,
        cssPilula(gradeId, u),
        cssTipografia(gradeId, u),
        `#slide.bc-tpl-${gradeId} .bc-frase{margin:0;font-size:${px(u, 28)}px;line-height:1.35;font-weight:600;opacity:0.78}`,
        `#slide.bc-tpl-${gradeId} .bc-grade{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:1fr;gap:${px(u, 16)}px}`,
        `#slide.bc-tpl-${gradeId} .bc-post{border-radius:${px(u, 24)}px;overflow:hidden;background:var(--bc-suave)}`,
        `#slide.bc-tpl-${gradeId} .bc-post .bc-midia{width:100%;height:100%;object-fit:cover;display:block}`,
        `#slide.bc-tpl-${gradeId} .bc-placeholder{width:100%;height:100%}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloDepoimentos: TemplateDef = (() => {
  const id = "miolo-depoimentos" as const
  const fundos = ["escuro", "claro"] as const
  return {
    id,
    kind: "miolo",
    nome: "Depoimentos",
    quando: "Prova social com depoimentos reais (só os da lista de depoimentos confirmados).",
    fundos,
    campos: [
      { name: "fundo", hint: "escuro ou claro" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula, 1–3 palavras (ex.: Quem usa)" },
      { name: "titulo", hint: "frase de até 10 palavras" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "depoimentos", hint: "2 a 4 depoimentos confirmados: nome + texto" },
    ],
    ativos: [],
    requisitos: ["depoimentos"],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const depoimentos = (campos.depoimentos ?? []).slice(0, 4)
      if (!depoimentos.length) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        pilulaHtml(campos.rotulo, campos.icone),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        `<div class="bc-depoimentos">${depoimentos
          .map(
            (d) =>
              `<figure class="bc-dep"><span class="bc-aspas" aria-hidden="true">“</span><blockquote>${esc(d.texto)}</blockquote><figcaption>${d.nome ? esc(d.nome) : "Cliente"}</figcaption></figure>`,
          )
          .join("")}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 26)}px}`,
        `#slide.bc-tpl-${id} .bc-topo{display:flex;flex-direction:column;gap:${px(u, 18)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-depoimentos{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${px(u, 18)}px}`,
        `#slide.bc-tpl-${id} .bc-dep{margin:0;position:relative;background:var(--bc-branca);color:var(--bc-tinta);border-radius:${px(u, 26)}px;padding:${px(u, 26)}px ${px(u, 30)}px ${px(u, 22)}px ${px(u, 60)}px}`,
        `#slide.bc-tpl-${id} .bc-aspas{position:absolute;left:${px(u, 20)}px;top:${px(u, 8)}px;font-size:${px(u, 64)}px;line-height:1;font-weight:800;color:var(--bc-realce)}`,
        `#slide.bc-tpl-${id} blockquote{margin:0;font-size:${px(u, 28)}px;line-height:1.35;font-weight:600}`,
        `#slide.bc-tpl-${id} figcaption{margin-top:${px(u, 10)}px;font-size:${px(u, 22)}px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:var(--bc-apagada)}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloNumero: TemplateDef = (() => {
  const id = "miolo-numero" as const
  const fundos = ["claro", "escuro"] as const
  return {
    id,
    kind: "miolo",
    nome: "Número grande",
    quando: "Um número que impressiona (só os da lista de números confirmados).",
    fundos,
    campos: [
      { name: "fundo", hint: "claro ou escuro" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula, 1–3 palavras (ex.: Resultados reais)" },
      { name: "numeros", hint: "1 ou 2 números confirmados: valor + legenda (o 1º fica gigante)" },
      { name: "texto", hint: "frase de fechamento curta (até 100 caracteres; **negrito** no que importa)" },
    ],
    ativos: [],
    requisitos: ["numeros"],
    render(campos, ctx) {
      const numeros = (campos.numeros ?? []).slice(0, 2)
      if (!numeros.length) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const principal = numeros[0]
      const secundario = numeros[1]
      const tamanhoPrincipal = principal.valor.length <= 4 ? 260 : principal.valor.length <= 6 ? 200 : 148
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">${pilulaHtml(campos.rotulo, campos.icone)}</div>`,
        `<div class="bc-num-area">`,
        `<div class="bc-principal" style="font-size:${px(u, tamanhoPrincipal)}px">${esc(principal.valor)}</div>`,
        principal.legenda ? `<div class="bc-legenda">${esc(principal.legenda)}</div>` : "",
        secundario
          ? `<div class="bc-secundario"><span class="bc-sec-valor">${esc(secundario.valor)}</span>${secundario.legenda ? `<span class="bc-sec-legenda">${esc(secundario.legenda)}</span>` : ""}</div>`
          : "",
        paragrafosHtml(campos.texto),
        `</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 20)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-num-area{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${px(u, 16)}px}`,
        `#slide.bc-tpl-${id} .bc-principal{font-weight:800;line-height:0.92;letter-spacing:-0.045em;color:var(--bc-realce);white-space:nowrap}`,
        `#slide.bc-tpl-${id} .bc-legenda{font-size:${px(u, 34)}px;font-weight:700;line-height:1.2}`,
        `#slide.bc-tpl-${id} .bc-secundario{margin-top:${px(u, 22)}px;display:flex;align-items:baseline;gap:${px(u, 14)}px}`,
        `#slide.bc-tpl-${id} .bc-sec-valor{font-size:${px(u, 56)}px;font-weight:800;letter-spacing:-0.02em}`,
        `#slide.bc-tpl-${id} .bc-sec-legenda{font-size:${px(u, 26)}px;font-weight:600;opacity:0.75}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloNoticia: TemplateDef = (() => {
  const id = "miolo-noticia" as const
  const fundos = ["claro", "escuro"] as const
  return {
    id,
    kind: "miolo",
    nome: "Notícia",
    quando: "Uma notícia da semana: a marca/assunto na pílula, a imagem, o título com destaque e o resumo.",
    fundos,
    campos: [
      { name: "fundo", hint: "claro ou escuro (alterne)" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "a empresa ou o assunto (1–2 palavras)" },
      { name: "titulo", hint: "manchete de 6 a 12 palavras, termina com ! quando for novidade" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "texto", hint: "resumo em 1 parágrafo (até 260 caracteres)" },
    ],
    ativos: [{ kinds: ["foto", "produto", "print"], min: 0, max: 1, hint: "imagem da notícia (opcional)" }],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const url = campos.imagem ?? campos.imagens?.[0]
      const imagem = url ? `<div class="bc-foto">${midiaHtml(url, "Imagem da notícia")}</div>` : ""
      const markup = raiz(id, fundo, [
        `<div class="bc-topo">`,
        pilulaHtml(campos.rotulo, campos.icone),
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        `</div>`,
        imagem,
        `<div class="bc-corpo">${paragrafosHtml(campos.texto)}</div>`,
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;padding:${px(u, 76)}px;gap:${px(u, 26)}px}`,
        `#slide.bc-tpl-${id} .bc-topo{display:flex;flex-direction:column;gap:${px(u, 18)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-foto{flex:1;min-height:${px(u, 150)}px;border-radius:${px(u, 30)}px;overflow:hidden;background:var(--bc-suave)}`,
        `#slide.bc-tpl-${id} .bc-foto .bc-midia{width:100%;height:100%;object-fit:cover;display:block}`,
        `#slide.bc-tpl-${id} .bc-corpo{display:flex;flex-direction:column;gap:${px(u, 12)}px}`,
      ].join("")
      return { markup, css }
    },
  }
})()

const mioloTexto: TemplateDef = (() => {
  const id = "miolo-texto" as const
  const fundos = ["claro", "escuro", "marca"] as const
  return {
    id,
    kind: "miolo",
    nome: "Só texto",
    quando: "Uma ideia que não precisa de imagem: título grande e um parágrafo.",
    fundos,
    campos: [
      { name: "fundo", hint: "claro, escuro ou marca" },
      { name: "icone", hint: "ícone da pílula" },
      { name: "rotulo", hint: "texto da pílula, 1–3 palavras" },
      { name: "titulo", hint: "frase de 5 a 12 palavras" },
      { name: "destaque", hint: "trecho exato do título com o destaque" },
      { name: "texto", hint: "1 ou 2 parágrafos (até 220 caracteres cada)" },
    ],
    ativos: [],
    requisitos: [],
    render(campos, ctx) {
      if (!temTitulo(campos)) return null
      const u = unidade(ctx)
      const fundo = fundoDoTemplate(campos, fundos)
      const markup = raiz(id, fundo, [
        `<div class="bc-pilula">${campos.icone ? `<span class="bc-pilula-icone">${esc(campos.icone)}</span>` : ""}${campos.rotulo ? `<span>${esc(campos.rotulo)}</span>` : ""}</div>`,
        `<h1 class="bc-titulo">${tituloComDestaque(campos.titulo ?? "", campos.destaque)}</h1>`,
        paragrafosHtml(campos.texto),
      ].join(""))
      const css = [
        `#slide.bc-tpl-${id}{display:flex;flex-direction:column;justify-content:center;padding:${px(u, 86)}px;gap:${px(u, 30)}px}`,
        cssPilula(id, u),
        cssTipografia(id, u),
        `#slide.bc-tpl-${id} .bc-titulo{font-size:${px(u, 88)}px;line-height:1.02;letter-spacing:-0.04em}`,
        `#slide.bc-tpl-${id} .bc-par{font-size:${px(u, 35)}px;line-height:1.4}`,
      ].join("")
      return { markup, css }
    },
  }
})()

export const MIOLOS: readonly TemplateDef[] = [
  mioloRecurso, mioloPasso, mioloGrade, mioloDepoimentos, mioloNumero, mioloNoticia, mioloTexto,
]
