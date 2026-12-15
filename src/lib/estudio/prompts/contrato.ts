// The brand as a serialised prompt prefix. Every prompt of the editor starts with this block,
// built on the server from the kit row (never sent by the browser), so the plan, the image
// brief and the edit chat all wear the same brand.
//
// A brand kit can be nearly empty: the serialiser still emits the name, the default palette
// and the language, and omits the lines the owner never filled instead of printing "null".

import { zonaDa, type Formato, type Marca } from "@/lib/brand-contract"

export type EstiloMarca = {
  name?: string | null
  colors?: Partial<Marca["colors"]> | null
  visual_style?: string | null
  visual_description?: string | null
  design_directives?: string[] | null
}

export type ContratoOpts = {
  estilo?: EstiloMarca | null
  slide?: number
  total?: number
  /** Extra rules appended after the standard closing line. */
  regras?: string[]
}

const HEX = /^#[0-9a-fA-F]{6}$/

/**
 * A brand style only overrides what it actually defines. An empty style field never blanks
 * the kit's answer: the kit is the floor, the style is the seasonal look on top of it.
 */
export function marcaComEstilo(m: Marca, estilo?: EstiloMarca | null): Marca {
  if (!estilo) return m
  const cores = estilo.colors && typeof estilo.colors === "object" ? estilo.colors : {}
  const cor = (v: unknown, padrao: string) => (typeof v === "string" && HEX.test(v) ? v : padrao)
  const diretrizes = [
    ...m.design_directives,
    ...(Array.isArray(estilo.design_directives)
      ? estilo.design_directives.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : []),
  ]
  return {
    ...m,
    colors: {
      primary: cor(cores.primary, m.colors.primary),
      secondary: cor(cores.secondary, m.colors.secondary),
      accent: cor(cores.accent, m.colors.accent),
    },
    visual_style: typeof estilo.visual_style === "string" && estilo.visual_style.trim() ? estilo.visual_style.trim() : m.visual_style,
    visual_description:
      typeof estilo.visual_description === "string" && estilo.visual_description.trim()
        ? estilo.visual_description.trim()
        : m.visual_description,
    design_directives: [...new Set(diretrizes)].slice(0, 8),
  }
}

export function contratoDaMarca(m: Marca, f: Formato, opts: ContratoOpts = {}): string {
  const z = zonaDa(m, f)
  const linhas: (string | null)[] = [
    `Marca: ${m.name}${m.description ? ` — ${m.description}` : ""}`,
    m.sector ? `Setor: ${m.sector}` : null,
    m.ideal_customer ? `Público: ${m.ideal_customer}` : null,
    m.unique_value ? `Diferencial: ${m.unique_value}` : null,
    m.products ? `Produtos: ${m.products}` : null,
    m.pain_points ? `Dor do cliente: ${m.pain_points}` : null,
    m.desires ? `Desejo: ${m.desires}` : null,
    m.objections ? `Objeção comum: ${m.objections}` : null,
    m.locations.length
      ? `Endereços: ${m.locations.map((l) => (l.label ? `${l.label}: ${l.address}` : l.address)).join(" · ")}`
      : null,
    `Voz: ${m.tone ?? "direta"}, formalidade ${m.formality} de 5`,
    m.personality ? `Personalidade: ${m.personality}` : null,
    m.words_use ? `Usar: ${m.words_use}` : null,
    m.words_avoid ? `Evitar: ${m.words_avoid}` : null,
    `Cores: ${m.colors.primary} / ${m.colors.secondary} / ${m.colors.accent}`,
    m.visual_style || m.visual_description
      ? `Estilo visual: ${m.visual_style ?? "livre"}${m.visual_description ? ` — ${m.visual_description}` : ""}`
      : null,
    `Zona segura: topo ${z.top}% · base ${z.bottom}% · laterais ${z.left}%`,
    `Formato: ${f.width}×${f.height} (${f.ratio}) — ${f.destino}`,
    `Objetivo: ${m.objective === "sell" ? "vender" : "engajar"}`,
    `Idioma da peça: ${m.language}`,
    m.design_directives.length ? `Diretrizes: ${m.design_directives.join(" · ")}` : null,
    opts.slide ? `Slide ${opts.slide} de ${opts.total ?? opts.slide}: mantenha paleta, tipografia e luz dos outros.` : null,
    `Regras: não escreva texto renderizado dentro de imagens; nada de marcas, logos ou obras de terceiros; idioma da peça = ${m.language}; respeite a zona segura.`,
    ...(opts.regras ?? []),
  ]
  return linhas.filter((l): l is string => Boolean(l)).join("\n")
}
