"use client"

// Layer list and the property sheet of the selected layer. Everything here is controlled:
// the editor owns the document and history and receives one patch per committed change.

import {
  ArrowDownIcon, ArrowUpIcon, CircleIcon, CopyIcon, ImageIcon, LayersIcon, SquareIcon,
  Trash2Icon, TypeIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { cn } from "@/lib/utils"
import type { Camada, CamadaTipo } from "@/lib/estudio/doc/tipos"

export type PatchCamada = Partial<Omit<Camada, "id" | "tipo">>

const TIPO_ICONE: Record<CamadaTipo, typeof TypeIcon> = {
  texto: TypeIcon,
  imagem: ImageIcon,
  circulo: CircleIcon,
  retangulo: SquareIcon,
}

export function nomeDoTipo(tipo: CamadaTipo, t: ReturnType<typeof useT>["t"]): string {
  if (tipo === "texto") return t.estudio.editorLayerText
  if (tipo === "imagem") return t.estudio.editorLayerImage
  if (tipo === "circulo") return t.estudio.editorLayerCircle
  return t.estudio.editorLayerRect
}

export function ListaCamadas({
  camadas, selecionada, onSelecionar, onMover,
}: {
  camadas: readonly Camada[]
  selecionada: string | null
  onSelecionar: (id: string | null) => void
  onMover: (id: string, direcao: -1 | 1) => void
}) {
  const { t } = useT()
  const ordenadas = [...camadas].reverse()
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-subtle/50 px-2.5 py-2 text-xs text-muted-foreground">
        <LayersIcon className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{t.estudio.editorBaseLayer}</span>
      </div>
      {ordenadas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-2.5 py-3 text-xs text-muted-foreground">
          {t.estudio.editorLayersEmpty}
        </p>
      ) : (
        <ul className="grid gap-1">
          {ordenadas.map((c) => {
            const idx = camadas.findIndex((x) => x.id === c.id)
            const Icone = TIPO_ICONE[c.tipo]
            const ativa = c.id === selecionada
            const rotulo = c.tipo === "texto" && c.texto?.trim() ? c.texto.trim().slice(0, 32) : nomeDoTipo(c.tipo, t)
            return (
              <li
                key={c.id}
                className={cn(
                  "flex items-center gap-1 rounded-lg border transition-colors",
                  ativa ? "border-brand/40 bg-brand-subtle/60" : "border-border bg-card hover:border-brand/25",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelecionar(c.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icone className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate font-medium">{rotulo}</span>
                </button>
                <button
                  type="button"
                  aria-label={t.estudio.editorBringForward}
                  title={t.estudio.editorBringForward}
                  disabled={idx >= camadas.length - 1}
                  onClick={() => onMover(c.id, 1)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-subtle hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                >
                  <ArrowUpIcon className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={t.estudio.editorSendBackward}
                  title={t.estudio.editorSendBackward}
                  disabled={idx <= 0}
                  onClick={() => onMover(c.id, -1)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-subtle hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                >
                  <ArrowDownIcon className="size-3.5" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Num({
  rotulo, valor, min, max, passo = 1, onMudar,
}: {
  rotulo: string
  valor: number
  min: number
  max: number
  passo?: number
  onMudar: (n: number) => void
}) {
  return (
    <label className="grid gap-1 text-[11px] font-medium text-muted-foreground">
      <span>{rotulo}</span>
      <Input
        type="number"
        value={valor}
        min={min}
        max={max}
        step={passo}
        onChange={(e) => {
          if (e.target.value === "") return
          const n = Number(e.target.value)
          if (!Number.isFinite(n)) return
          onMudar(Math.min(max, Math.max(min, n)))
        }}
        className="h-8 px-2 text-xs tabular-nums"
      />
    </label>
  )
}

function Cor({
  valor, padrao, onMudar,
}: {
  valor: string
  padrao: string
  onMudar: (cor: string | undefined) => void
}) {
  const hex = /^#[0-9a-fA-F]{6}$/.test(valor) ? valor.toLowerCase() : padrao
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={hex}
        onChange={(e) => onMudar(e.target.value.toUpperCase())}
        className="h-8 w-10 cursor-pointer rounded-md border border-border bg-card p-0.5"
      />
      <span className="text-xs text-muted-foreground tabular-nums">{hex.toUpperCase()}</span>
    </div>
  )
}

export function PainelPropriedades({
  camada, podeSubir, podeDescer, enviandoImagem, onPatch, onDuplicar, onRemover, onMover,
  onTrocarImagem,
}: {
  camada: Camada
  podeSubir: boolean
  podeDescer: boolean
  enviandoImagem: boolean
  onPatch: (patch: PatchCamada, chave?: string) => void
  onDuplicar: () => void
  onRemover: () => void
  onMover: (direcao: -1 | 1) => void
  onTrocarImagem: () => void
}) {
  const { t } = useT()
  const e = t.estudio

  return (
    <div className="grid gap-3 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{e.editorProperties}</p>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon-sm" aria-label={e.editorBringForward} title={e.editorBringForward} disabled={!podeSubir} onClick={() => onMover(1)}>
            <ArrowUpIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={e.editorSendBackward} title={e.editorSendBackward} disabled={!podeDescer} onClick={() => onMover(-1)}>
            <ArrowDownIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={e.editorDuplicateLayer} title={e.editorDuplicateLayer} onClick={onDuplicar}>
            <CopyIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={e.editorDeleteLayer} title={e.editorDeleteLayer} onClick={onRemover}>
            <Trash2Icon />
          </Button>
        </div>
      </div>

      {camada.tipo === "texto" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="camada-texto" className="text-[11px] text-muted-foreground">{e.editorText}</Label>
            <Textarea
              id="camada-texto"
              value={camada.texto ?? ""}
              rows={3}
              maxLength={600}
              placeholder={e.editorTextPlaceholder}
              onChange={(ev) => onPatch({ texto: ev.target.value }, `texto:${camada.id}`)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-[11px] font-medium text-muted-foreground">
              <span>{e.editorFont}</span>
              <select
                value={camada.fonte ?? "texto"}
                onChange={(ev) => onPatch({ fonte: ev.target.value as Camada["fonte"] })}
                className="h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="texto">{e.editorFontText}</option>
                <option value="titulo">{e.editorFontTitle}</option>
                <option value="manuscrita">{e.editorFontHand}</option>
              </select>
            </label>
            <label className="grid gap-1 text-[11px] font-medium text-muted-foreground">
              <span>{e.editorWeight}</span>
              <select
                value={camada.peso ?? 700}
                onChange={(ev) => onPatch({ peso: Number(ev.target.value) })}
                className="h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value={400}>400</option>
                <option value={600}>600</option>
                <option value={700}>700</option>
                <option value={800}>800</option>
              </select>
            </label>
          </div>
          <Num rotulo={e.editorSize} valor={camada.tamanho ?? 56} min={8} max={400} onMudar={(n) => onPatch({ tamanho: n }, `tam:${camada.id}`)} />
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{e.editorAlign}</span>
            <div className="grid grid-cols-3 gap-1">
              {(["left", "center", "right"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => onPatch({ alinhamento: a })}
                  className={cn(
                    "rounded-md border px-2 py-1 text-[11px] font-medium",
                    (camada.alinhamento ?? "left") === a
                      ? "border-brand/40 bg-brand-subtle text-on-brand-subtle"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {a === "left" ? e.editorAlignLeft : a === "center" ? e.editorAlignCenter : e.editorAlignRight}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{e.editorColor}</span>
            <Cor valor={camada.cor} padrao="#0b1020" onMudar={(cor) => onPatch({ cor: cor ?? "#0B1020" }, `cor:${camada.id}`)} />
          </div>
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{e.editorBoxBackground}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(camada.fundo ?? "") ? (camada.fundo as string).toLowerCase() : "#ffffff"}
                onChange={(ev) => onPatch({ fundo: ev.target.value.toUpperCase() }, `fundoCx:${camada.id}`)}
                className="h-8 w-10 cursor-pointer rounded-md border border-border bg-card p-0.5"
              />
              <Button type="button" variant="ghost" size="sm" disabled={!camada.fundo} onClick={() => onPatch({ fundo: undefined })}>
                {e.editorClearColor}
              </Button>
            </div>
          </div>
          <Num rotulo={e.editorRadius} valor={camada.raio ?? 0} min={0} max={2000} onMudar={(n) => onPatch({ raio: n }, `raio:${camada.id}`)} />
        </>
      )}

      {camada.tipo === "imagem" && (
        <>
          <div className="grid gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">{e.editorFit}</span>
            <div className="grid grid-cols-2 gap-1">
              {(["cover", "contain"] as const).map((aj) => (
                <button
                  key={aj}
                  type="button"
                  onClick={() => onPatch({ ajuste: aj })}
                  className={cn(
                    "rounded-md border px-2 py-1 text-[11px] font-medium",
                    (camada.ajuste ?? "cover") === aj
                      ? "border-brand/40 bg-brand-subtle text-on-brand-subtle"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {aj === "cover" ? e.editorFitCover : e.editorFitContain}
                </button>
              ))}
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" loading={enviandoImagem} onClick={onTrocarImagem}>
            <ImageIcon />
            {e.editorReplaceImage}
          </Button>
        </>
      )}

      {(camada.tipo === "circulo" || camada.tipo === "retangulo") && (
        <>
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-muted-foreground">{e.editorFill}</span>
            <Cor valor={camada.cor} padrao="#3d5bf5" onMudar={(cor) => onPatch({ cor: cor ?? "#3D5BF5" }, `cor:${camada.id}`)} />
          </div>
          {camada.tipo === "retangulo" && (
            <Num rotulo={e.editorRadius} valor={camada.raio ?? 0} min={0} max={2000} onMudar={(n) => onPatch({ raio: n }, `raio:${camada.id}`)} />
          )}
        </>
      )}

      <div className="grid gap-1.5 border-t border-border pt-3">
        <p className="text-[11px] font-medium text-muted-foreground">{e.editorGeometry}</p>
        <div className="grid grid-cols-4 gap-1.5">
          <Num rotulo="X" valor={camada.x} min={-6000} max={6000} onMudar={(n) => onPatch({ x: n }, `x:${camada.id}`)} />
          <Num rotulo="Y" valor={camada.y} min={-6000} max={6000} onMudar={(n) => onPatch({ y: n }, `y:${camada.id}`)} />
          <Num rotulo="W" valor={camada.w} min={8} max={6000} onMudar={(n) => onPatch({ w: n }, `w:${camada.id}`)} />
          <Num rotulo="H" valor={camada.h} min={8} max={6000} onMudar={(n) => onPatch({ h: n }, `h:${camada.id}`)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <span className="text-[11px] font-medium text-muted-foreground">{e.editorRotation} {camada.rotacao}°</span>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={camada.rotacao}
            onChange={(ev) => onPatch({ rotacao: Number(ev.target.value) }, `rot:${camada.id}`)}
            className="h-2 w-full accent-[var(--tk-brand)]"
          />
        </div>
        <div className="grid gap-1">
          <span className="text-[11px] font-medium text-muted-foreground">{e.editorOpacity} {Math.round(camada.opacidade * 100)}%</span>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={camada.opacidade}
            onChange={(ev) => onPatch({ opacidade: Number(ev.target.value) }, `op:${camada.id}`)}
            className="h-2 w-full accent-[var(--tk-brand)]"
          />
        </div>
      </div>
    </div>
  )
}
