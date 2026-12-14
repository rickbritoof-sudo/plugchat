// Card art for the studio hub: the prompt per card, and the URL that fetches it.
//
// The hub used to show a lucide glyph on a grey square. The reference product shows real
// previews instead, and that is the only difference that makes a catalogue feel like a shop.
// This module is shared by the server (which generates) and the client (which lazily asks),
// so it must stay free of `node:` imports and of the database.
//
// Rule for every prompt: describe a photographable scene, never a word. Image models still
// invent lettering, so the prompt says "sem texto" and the card's own label carries the name.

import type { ItemId } from "./catalogo"

export const TIPOS_CARTAO = ["thumb", "banner"] as const
export type TipoCartao = (typeof TIPOS_CARTAO)[number]

export function tipoDoCartao(v: unknown): TipoCartao {
  return v === "banner" ? "banner" : "thumb"
}

/** The two crops. 4:3 for the grid cell, 21:9 for the strip above the brand list. */
export const CROPS: Record<TipoCartao, { aspect: string; pixels: string }> = {
  thumb: { aspect: "4:3", pixels: "800x600" },
  banner: { aspect: "21:9", pixels: "1680x720" },
}

const ESTILO =
  "Fotografia editorial, luz natural suave, fundo neutro de estúdio, paleta quente e terrosa, " +
  "foco nítido no objeto, sem texto, sem letras, sem logotipo, sem marca d'água."

/** One scene per card. The key is the catalogue id, so a new card cannot ship without art. */
export const CENAS: Record<ItemId, string> = {
  post: "uma fotografia impressa sobre uma mesa de madeira clara, cantos levemente levantados",
  carrossel: "três cartões quadrados enfileirados sobre mármore, o do meio avançado",
  quadrado: "um cartão quadrado centralizado em fundo liso, sombra curta e definida",
  panorama: "um painel horizontal largo apoiado numa parede clara, proporção de capa",
  banner: "uma faixa horizontal pendurada numa parede de concreto, luz lateral",
  campanha: "três enquadramentos diferentes do mesmo objeto lado a lado, como prova de campanha",
  fotos: "uma câmera analógica e fotos reveladas espalhadas sobre linho cru",
  editavel: "camadas de papel translúcido empilhadas, uma delas deslocada mostrando o desenho",
  adaptar: "um mesmo cartão refletido em três espelhos de formatos diferentes",
  texto: "uma página de caderno aberta com caneta-tinteiro ao lado, luz de janela",
  fio: "uma tira longa de papel dobrada em sanfona sobre fundo claro",
  email: "um envelope aberto com um cartão dobrado saindo, sobre mesa de madeira",
  site: "um laptop aberto numa mesa clara, tela ligada e desfocada, planta ao lado",
  video: "uma claquete de madeira ao lado de uma câmera em tripé, estúdio pequeno",
  reels: "um celular na vertical apoiado num suporte, luz de ring light ao fundo",
  musica: "fones de ouvido e um caderno de partitura sobre tecido cinza",
  cartaz: "um cartaz grande emoldurado apoiado numa parede, chão de cimento",
  flyer: "folhetos coloridos empilhados sobre balcão de loja, um deles aberto",
  encarte: "uma revista aberta mostrando uma grade de produtos, sobre mesa de mármore",
}

/** The prompt the image door receives. Kept short: the door's classifier likes neutral scenes. */
export function promptDoCartao(item: ItemId, tipo: TipoCartao): string {
  return `Composição ${CROPS[tipo].aspect}: ${CENAS[item]}. ${ESTILO}`
}

/** Where the browser asks for a card image. The route answers with a redirect to the storage URL. */
export function urlDoCartao(item: ItemId, tipo: TipoCartao = "thumb"): string {
  return `/api/estudio/cards/${item}${tipo === "thumb" ? "" : `?kind=${tipo}`}`
}

/** The `srcset` for a card: only the thumb is generated, the banner has its own card. */
export function srcDoCartao(item: ItemId, tipo: TipoCartao): string {
  return urlDoCartao(item, tipo)
}
