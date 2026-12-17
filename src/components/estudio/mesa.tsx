"use client"

// The studio hub table: one brand chip on top, a centred headline, the type pills, the idea
// card with the five controls inside, and the compact shortcut strip below. The five controls
// mirror the creation screen (`criarInicial` reads the same names from the URL), so the piece
// opens exactly as the dock promised. One brand opens the creation screen directly; several
// brands swap through the chip without leaving the page.

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ImageIcon,
  LayersIcon,
  LayoutGridIcon,
  MonitorIcon,
  PaletteIcon,
  SmartphoneIcon,
  SparklesIcon,
  SquareIcon,
  Wand2Icon,
  ZapIcon,
} from "lucide-react"
import { Atalhos } from "@/components/estudio/catalogo"
import { Mural } from "@/components/estudio/mural"
import { useT } from "@/components/i18n"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Messages } from "@/lib/i18n"
import { fmt } from "@/lib/i18n/locale"
import { FORMATOS } from "@/lib/brand-contract"
import { cn } from "@/lib/utils"
import {
  PRESETS_CRIACAO,
  limitesDeSlides,
  presetPorId,
  type ModoCriacao,
  type PresetId,
  type QualidadeCriacao,
} from "@/lib/estudio/criacao"
import { rotaDaCriacao, type ItemId } from "@/lib/estudio/catalogo"
import type { KitView } from "@/server/brand-kits"
import type { IdeiaView } from "@/server/estudio/ideias"
import { MarcaDialogo, type ContaLigavel } from "@/app/[lang]/(app)/estudio/marca-dialogo"

export type MesaEstilo = { id: string; brand_kit_id: string; name: string; is_default: boolean }

export type MesaProps = {
  marcas: KitView[]
  contas: ContaLigavel[]
  estilos: MesaEstilo[]
  /** Pieces left this month, keyed by account id. Only linked accounts are counted. */
  restantesPorConta: Record<string, number>
  /** Card art already generated, keyed by card id. */
  imagens: Partial<Record<ItemId, string>>
  marcaInicial: string | null
  ideiaInicial: string
  /** Ideas of the initial brand, loaded by the page; null when the door failed. */
  ideiasIniciais: IdeiaView[] | null
  /** The brand id those initial ideas belong to; null when there is none. */
  marcaDasIdeias: string | null
  erroIdeiasInicial: string | null
}

const ICONE_PRESET: Record<PresetId, typeof ImageIcon> = {
  post: ImageIcon,
  carrossel: LayoutGridIcon,
  story: SmartphoneIcon,
  stories: LayersIcon,
  quadrado: SquareIcon,
  landscape: MonitorIcon,
}

function rotuloPreset(t: Messages, id: PresetId): string {
  switch (id) {
    case "post":
      return t.estudio.criarPresetPost
    case "carrossel":
      return t.estudio.criarPresetCarrossel
    case "story":
      return t.estudio.criarPresetStory
    case "stories":
      return t.estudio.criarPresetStories
    case "quadrado":
      return t.estudio.criarPresetQuadrado
    case "landscape":
      return t.estudio.criarPresetLandscape
  }
}

/** The three brand colours in one hairline ring: readable on light and dark. */
function Swatches({ cores }: { cores: KitView["colors"] }) {
  return (
    <span
      className="flex h-4 w-7 shrink-0 overflow-hidden rounded-full ring-1 ring-foreground/10"
      aria-hidden
    >
      {[cores.primary, cores.secondary, cores.accent].map((cor, i) => (
        <span key={i} className="h-full flex-1 first:flex-2" style={{ backgroundColor: cor }} />
      ))}
    </span>
  )
}

/** One pill-shaped native select: the real control stays accessible, the pill is the look. */
function DockSelect({
  icon: Icon,
  label,
  value,
  onChange,
  disabled,
  children,
}: {
  icon: typeof ImageIcon
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <span className="relative inline-flex h-9 min-w-0 items-center">
      <Icon
        className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
        aria-hidden
      />
      <select
        aria-label={label}
        title={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 max-w-full cursor-pointer appearance-none truncate rounded-full border border-border bg-card pr-7 pl-8 text-xs font-medium text-foreground outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        {children}
      </select>
      <ChevronDownIcon
        className="pointer-events-none absolute right-2.5 size-3.5 text-muted-foreground"
        aria-hidden
      />
    </span>
  )
}

export function Mesa({
  marcas,
  contas,
  estilos,
  restantesPorConta,
  imagens,
  marcaInicial,
  ideiaInicial,
  ideiasIniciais,
  marcaDasIdeias,
  erroIdeiasInicial,
}: MesaProps) {
  const { t } = useT()
  const router = useRouter()

  const primeira = marcaInicial && marcas.some((m) => m.id === marcaInicial) ? marcaInicial : marcas[0]?.id ?? null
  const [marcaId, setMarcaId] = useState<string | null>(primeira)
  const marca = marcas.find((m) => m.id === marcaId) ?? null

  const [preset, setPreset] = useState<PresetId>("post")
  const [slides, setSlides] = useState(1)
  const [modo, setModo] = useState<ModoCriacao>("zero")
  const [qualidade, setQualidade] = useState<QualidadeCriacao>("fast")
  const [estiloId, setEstiloId] = useState("")
  const [ideia, setIdeia] = useState(() => ideiaInicial.trim().slice(0, 240))

  const formato = presetPorId(preset)?.formato ?? "feed-4x5"
  const limites = limitesDeSlides(formato)
  const ficha = FORMATOS[formato]
  const estilosDaMarca = marca ? estilos.filter((e) => e.brand_kit_id === marca.id) : []
  const estiloAtual = estilosDaMarca.some((e) => e.id === estiloId) ? estiloId : ""
  const contaDaMarca = marca ? contas.find((c) => marca.accounts.includes(c.id)) ?? null : null
  const restantes = contaDaMarca ? (restantesPorConta[contaDaMarca.id] ?? 0) : 0
  const semSaldo = Boolean(contaDaMarca) && restantes <= 0
  const pronto = Boolean(marca && contaDaMarca && !semSaldo)

  const url = marca && pronto
    ? rotaDaCriacao(marca.id, preset, ideia, modo === "editavel" ? "editavel" : undefined, {
        slides: limites.permite ? slides : undefined,
        qualidade,
        estiloId: estiloAtual || undefined,
      })
    : null

  const escolherPreset = (id: PresetId) => {
    const p = presetPorId(id)
    if (!p) return
    setPreset(p.id)
    const l = limitesDeSlides(p.formato)
    setSlides(l.permite ? Math.min(l.max, Math.max(1, p.slides)) : 1)
  }

  const trocarMarca = (id: string) => {
    setMarcaId(id)
    setEstiloId("")
  }

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (url) router.push(url)
  }

  return (
    <div className="mx-auto grid w-full max-w-[980px] justify-items-stretch gap-6">
      <div className="flex justify-center">
        {marca ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {marcas.length > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`${t.estudio.mesaBrandPick}: ${marca.name}`}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card pr-3 pl-2 text-sm font-semibold shadow-xs transition-colors hover:bg-muted/50 data-popup-open:bg-muted"
                >
                  <Swatches cores={marca.colors} />
                  <span className="max-w-48 truncate">{marca.name}</span>
                  <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="w-64">
                  {marcas.map((m) => (
                    <DropdownMenuItem key={m.id} onClick={() => trocarMarca(m.id)}>
                      <Swatches cores={m.colors} />
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      {m.id === marca.id && <CheckIcon className="size-4" aria-hidden />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card pr-3 pl-2 text-sm font-semibold">
                <Swatches cores={marca.colors} />
                <span className="max-w-56 truncate">{marca.name}</span>
              </span>
            )}
            <MarcaDialogo kit={marca} contas={contas} />
          </div>
        ) : null}
      </div>

      <header className="grid justify-items-center gap-2 text-center">
        <h1 className="text-[40px] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
          {t.estudio.mesaTitle}
        </h1>
        <p className="text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base">
          {t.estudio.mesaSubtitle}
        </p>
      </header>

      <div
        role="radiogroup"
        aria-label={t.estudio.mesaTypeLabel}
        className="flex flex-wrap items-center justify-center gap-2"
      >
        {PRESETS_CRIACAO.map((p) => {
          const ativo = p.id === preset
          const Icone = ICONE_PRESET[p.id]
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={ativo}
              onClick={() => escolherPreset(p.id)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                ativo
                  ? "border-foreground/25 bg-foreground text-background shadow-xs"
                  : "border-border bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground",
              )}
            >
              <Icone className="size-4" aria-hidden />
              {rotuloPreset(t, p.id)}
            </button>
          )
        })}
      </div>

      {!marca ? (
        <section className="mx-auto grid w-full max-w-[980px] justify-items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center">
          <PaletteIcon className="size-8 text-muted-foreground" aria-hidden />
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold">{t.estudio.mesaNoBrandTitle}</h2>
            <p className="max-w-md text-sm text-muted-foreground">{t.estudio.mesaNoBrandText}</p>
          </div>
          <MarcaDialogo kit={null} contas={contas} />
        </section>
      ) : (
        <form
          onSubmit={enviar}
          className="mx-auto grid w-full max-w-[980px] gap-3 rounded-2xl border border-border bg-card p-3 shadow-[var(--tk-shadow-surface)] sm:p-4"
        >
          <label htmlFor="mesa-ideia" className="sr-only">
            {t.estudio.mesaIdeaLabel}
          </label>
          <textarea
            id="mesa-ideia"
            value={ideia}
            maxLength={240}
            rows={3}
            placeholder={t.estudio.mesaIdeaPlaceholder}
            onChange={(e) => setIdeia(e.target.value.slice(0, 240))}
            className="min-h-24 w-full resize-none rounded-xl border border-border bg-background px-3.5 py-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20"
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <DockSelect
                icon={ImageIcon}
                label={t.estudio.criarFormat}
                value={preset}
                onChange={(v) => escolherPreset(v as PresetId)}
              >
                {PRESETS_CRIACAO.map((p) => (
                  <option key={p.id} value={p.id}>
                    {rotuloPreset(t, p.id)} · {FORMATOS[p.formato].ratio}
                  </option>
                ))}
              </DockSelect>

              <DockSelect
                icon={LayersIcon}
                label={t.estudio.criarSlides}
                value={String(slides)}
                disabled={!limites.permite}
                onChange={(v) => setSlides(Math.min(limites.max, Math.max(1, Number(v) || 1)))}
              >
                {Array.from({ length: limites.max }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? t.estudio.mesaSlidesOne : fmt(t.estudio.mesaSlidesN, { n })}
                  </option>
                ))}
              </DockSelect>

              <DockSelect
                icon={SparklesIcon}
                label={t.estudio.criarMode}
                value={modo}
                onChange={(v) => setModo(v === "editavel" ? "editavel" : "zero")}
              >
                <option value="zero">{t.estudio.criarModeZero}</option>
                <option value="editavel">{t.estudio.criarModeEditavel}</option>
              </DockSelect>

              <DockSelect
                icon={PaletteIcon}
                label={t.estudio.criarStyle}
                value={estiloAtual}
                disabled={estilosDaMarca.length === 0}
                onChange={setEstiloId}
              >
                <option value="">{t.estudio.criarStyleBrand}</option>
                {estilosDaMarca.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </DockSelect>

              <DockSelect
                icon={ZapIcon}
                label={t.estudio.criarQuality}
                value={qualidade}
                onChange={(v) => setQualidade(v === "pro" ? "pro" : "fast")}
              >
                <option value="fast">{t.estudio.criarQualityFast}</option>
                <option value="pro">{t.estudio.criarQualityPro}</option>
              </DockSelect>
            </div>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
              <div className="grid justify-items-end gap-0.5 text-right">
                {contaDaMarca && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {fmt(t.estudio.remaining, { n: restantes })}
                  </span>
                )}
                <span className="text-[11px] text-muted-foreground tabular-nums" aria-hidden>
                  {ideia.length}/240
                </span>
              </div>
              <button
                type="submit"
                disabled={!pronto}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background shadow-sm transition-colors outline-none hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Wand2Icon className="size-4" aria-hidden />
                {t.estudio.mesaCreate}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-[11px] text-muted-foreground">
            <span>{ficha ? `${ficha.width} × ${ficha.height} · ${ficha.ratio}` : formato}</span>
            {marca.description && <span className="line-clamp-1 min-w-0 text-right">{marca.description}</span>}
          </div>

          {!contaDaMarca && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/25 bg-warning-subtle px-3 py-2 text-xs text-warning">
              <AlertTriangleIcon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{t.estudio.criarNoAccount}</span>
              <Link
                href={`/estudio/${marca.id}`}
                className="font-semibold underline underline-offset-2"
              >
                {t.estudio.mesaOpenBrand}
              </Link>
            </div>
          )}

          {contaDaMarca && semSaldo && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/25 bg-warning-subtle px-3 py-2 text-xs text-warning">
              <AlertTriangleIcon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{t.estudio.limitReached}</span>
            </div>
          )}
        </form>
      )}

      <Mural
        marca={marca}
        conta={contaDaMarca}
        ideiasIniciais={ideiasIniciais}
        marcaDasIdeias={marcaDasIdeias}
        erroIdeiasInicial={erroIdeiasInicial}
        onUsarIdeia={(ideia) => {
          setIdeia(ideia.title.slice(0, 240))
          document.getElementById("mesa-ideia")?.focus()
        }}
      />

      <Atalhos t={t} marcaId={marca?.id ?? null} ideia={ideia} imagens={imagens} />
    </div>
  )
}
