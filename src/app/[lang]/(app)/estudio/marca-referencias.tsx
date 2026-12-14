"use client"

// The intake side of the dialog: documents, logo and the palette read from the logo.
//
// Everything here talks to the two upload routes, never to the database. The file list is
// fetched for the kit in edit mode and for the unclaimed pile in create mode, which is why a
// new brand can be generated from its documents before it has an id.

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { FileTextIcon, ImageIcon, Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OpsEmpty, OpsPill } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"

export type Referencia = {
  id: string
  filename: string
  formato: string
  status: "ready" | "failed" | "unsupported"
  error: string | null
  chars: number
  sizeBytes: number
  createdAt: string
}

export const FORMATOS_ACEITOS =
  ".pdf,.docx,.md,.markdown,.txt,.csv,.html,.htm,.json,.rtf,application/pdf,text/markdown,text/plain,text/csv,text/html,application/json,application/rtf"

export const MIMES_ARQUIVO = /\.(pdf|docx|md|markdown|txt|text|csv|html|htm|json|rtf)$/i
export const MIMES_LOGO = /^image\/(png|jpeg|webp)$/i
export const LIMITE_ARQUIVO = 8 * 1024 * 1024
export const LIMITE_LOGO = 2 * 1024 * 1024

const json = async (r: Response) => {
  try {
    return (await r.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

/** The document list. Upload is sequential: a batch of five is five reads, not a stampede. */
export function useReferencias(kitId: string | null) {
  const { t } = useT()
  const [lista, setLista] = useState<Referencia[]>([])
  const [enviando, setEnviando] = useState(0)

  const recarregar = useCallback(async () => {
    const r = await fetch(`/api/estudio/referencias?kit=${encodeURIComponent(kitId ?? "")}`, { cache: "no-store" })
    if (!r.ok) return
    const corpo = await json(r)
    const refs = Array.isArray(corpo?.referencias) ? (corpo?.referencias as Referencia[]) : []
    setLista(refs)
  }, [kitId])

  useEffect(() => {
    // Deferred by a microtask: the list is an external fetch, and the first paint should settle
    // before the dialog asks. Same reason as `hooks/use-card-image.ts`.
    queueMicrotask(() => {
      void recarregar()
    })
  }, [recarregar])

  const enviar = useCallback(
    async (arquivos: File[]) => {
      setEnviando((n) => n + arquivos.length)
      try {
        for (const arquivo of arquivos) {
          if (arquivo.size > LIMITE_ARQUIVO) {
            toast.error(t.estudio.filesTooBig)
            continue
          }
          if (!MIMES_ARQUIVO.test(arquivo.name) && !FORMATOS_ACEITOS.includes(arquivo.type)) {
            toast.error(t.estudio.filesBadType)
            continue
          }
          const dados = new FormData()
          dados.append("arquivo", arquivo)
          if (kitId) dados.append("kit", kitId)
          const r = await fetch("/api/estudio/referencias", { method: "POST", body: dados })
          if (!r.ok) {
            const corpo = await json(r)
            const erro = String(corpo?.error ?? "")
            if (erro === "too_large") toast.error(t.estudio.filesTooBig)
            else if (erro === "unsupported" || erro === "empty") toast.error(t.estudio.filesBadType)
            else toast.error(t.estudio.filesFailed)
            continue
          }
          const corpo = await json(r)
          if (corpo?.duplicada) toast.message(t.estudio.filesDuplicate)
          else if (corpo?.referencia) setLista((atual) => [...atual, corpo.referencia as Referencia])
        }
      } finally {
        setEnviando((n) => Math.max(0, n - arquivos.length))
        await recarregar()
      }
    },
    [kitId, recarregar, t],
  )

  const remover = useCallback(
    async (id: string) => {
      const r = await fetch(`/api/estudio/referencias?id=${encodeURIComponent(id)}`, { method: "DELETE" })
      if (r.status === 204 || r.ok) setLista((atual) => atual.filter((x) => x.id !== id))
    },
    [],
  )

  return { lista, enviando, enviar, remover, recarregar }
}

export function Arquivos({
  referencias,
  onEnviar,
  onRemover,
  enviando,
}: {
  referencias: Referencia[]
  onEnviar: (arquivos: File[]) => Promise<void>
  onRemover: (id: string) => Promise<void>
  enviando: number
}) {
  const { t } = useT()
  const [arrastando, setArrastando] = useState(false)
  const alvo = useRef<HTMLInputElement>(null)

  const receber = (arquivos: FileList | null) => {
    const lista = arquivos ? [...arquivos] : []
    if (lista.length) void onEnviar(lista)
  }

  return (
    <div className="grid gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setArrastando(true)
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault()
          setArrastando(false)
          receber(e.dataTransfer.files)
        }}
        className={`grid gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
          arrastando ? "border-brand bg-brand-subtle" : "border-border bg-subtle/40"
        }`}
      >
        <div className="mx-auto grid size-9 place-items-center rounded-full bg-card text-muted-foreground ring-1 ring-border">
          {enviando > 0 ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : <UploadIcon className="size-4" aria-hidden />}
        </div>
        <p className="text-sm font-medium">{t.estudio.filesDrop}</p>
        <p className="text-xs text-muted-foreground">{t.estudio.filesFormats}</p>
        <div>
          <Button type="button" size="sm" variant="outline" onClick={() => alvo.current?.click()} disabled={enviando > 0}>
            {t.estudio.filesChoose}
          </Button>
        </div>
        <input
          ref={alvo}
          type="file"
          multiple
          accept={FORMATOS_ACEITOS}
          className="sr-only"
          onChange={(e) => {
            receber(e.target.files)
            e.target.value = ""
          }}
        />
      </div>

      {referencias.length === 0 ? (
        <OpsEmpty>{t.estudio.filesEmpty}</OpsEmpty>
      ) : (
        <ul className="grid gap-2">
          {referencias.map((r) => (
            <li key={r.id} className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border px-3 py-2">
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={r.filename}>{r.filename}</p>
                <p className="text-xs text-muted-foreground">
                  {r.status === "ready"
                    ? fmt(t.estudio.filesReady, { n: r.chars.toLocaleString() })
                    : `${t.estudio.filesFailed} — ${r.error ?? r.formato}`}
                </p>
              </div>
              <OpsPill tone={r.status === "ready" ? "green" : r.status === "unsupported" ? "amber" : "red"}>
                {r.formato.toUpperCase()}
              </OpsPill>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={fmt(t.estudio.filesRemove, { name: r.filename })}
                onClick={() => void onRemover(r.id)}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── palette ───────────────────────────────────────────────────────────────────────────────

type RGB = { r: number; g: number; b: number }

const hex = ({ r, g, b }: RGB) =>
  `#${[r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("").toUpperCase()}`

const distancia = (a: RGB, b: RGB) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)

const saturacao = ({ r, g, b }: RGB) => {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return max === 0 ? 0 : (max - min) / max
}

/**
 * Three colours from the logo, read in the browser.
 *
 * The detector is not a designer: it counts pixels in coarse buckets, drops the near-white and
 * near-black that every logo has, then picks the most frequent colour as primary, the most
 * frequent colour far enough away as secondary, and the most saturated of the rest as accent.
 * Alpha below half is ignored — a transparent PNG's empty corner is not a colour.
 */
export async function paletaDoLogo(arquivo: File): Promise<{ primary: string; secondary: string; accent: string } | null> {
  const url = URL.createObjectURL(arquivo)
  try {
    const imagem = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => resolve(null)
      el.src = url
    })
    if (!imagem) return null
    const lado = 72
    const canvas = document.createElement("canvas")
    canvas.width = lado
    canvas.height = lado
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(imagem, 0, 0, lado, lado)
    const { data } = ctx.getImageData(0, 0, lado, lado)

    const baldes = new Map<string, { cor: RGB; n: number }>()
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue
      const cor = { r: data[i], g: data[i + 1], b: data[i + 2] }
      const max = Math.max(cor.r, cor.g, cor.b)
      const min = Math.min(cor.r, cor.g, cor.b)
      // White paper and black ink are the background of a logo, not its palette.
      if (max > 244 && min > 232) continue
      if (max < 26) continue
      const chave = `${cor.r >> 5}-${cor.g >> 5}-${cor.b >> 5}`
      const atual = baldes.get(chave)
      if (atual) {
        atual.n += 1
        atual.cor = { r: atual.cor.r + cor.r, g: atual.cor.g + cor.g, b: atual.cor.b + cor.b }
      } else {
        baldes.set(chave, { cor, n: 1 })
      }
    }
    const amostras = [...baldes.values()]
      .map(({ cor, n }) => ({ cor: { r: cor.r / n, g: cor.g / n, b: cor.b / n }, n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 40)
    if (!amostras.length) return null

    const primary = amostras[0].cor
    const secondary = amostras.find((a) => distancia(a.cor, primary) > 60)?.cor ?? amostras[1]?.cor ?? primary
    const accent =
      [...amostras]
        .filter((a) => distancia(a.cor, primary) > 30 && distancia(a.cor, secondary) > 30)
        .sort((a, b) => saturacao(b.cor) * Math.log1p(b.n) - saturacao(a.cor) * Math.log1p(a.n))[0]?.cor ?? secondary

    return { primary: hex(primary), secondary: hex(secondary), accent: hex(accent) }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The logo block: upload, preview, and the palette offer. */
export function useLogo(kitId: string | null, inicial: string | null) {
  const [logoId, setLogoId] = useState<string | null>(inicial)
  const [previa, setPrevia] = useState<string | null>(inicial ? `/api/estudio/logo/${inicial}` : null)
  const [enviando, setEnviando] = useState(false)
  const [paleta, setPaleta] = useState<{ primary: string; secondary: string; accent: string } | null>(null)

  const subir = useCallback(
    async (arquivo: File) => {
      if (arquivo.size > LIMITE_LOGO) return { ok: false as const, motivo: "toobig" as const }
      if (!MIMES_LOGO.test(arquivo.type)) return { ok: false as const, motivo: "type" as const }

      // Read the palette from the local file first: the bytes are already here, and the
      // upload would need a second decode of the same image.
      const cores = await paletaDoLogo(arquivo)
      setPaleta(cores)

      setEnviando(true)
      try {
        const dados = new FormData()
        dados.append("logo", arquivo)
        if (kitId) dados.append("kit", kitId)
        const r = await fetch("/api/estudio/logo", { method: "POST", body: dados })
        if (!r.ok) return { ok: false as const, motivo: "upload" as const }
        const corpo = await json(r)
        const id = corpo?.logo && typeof (corpo.logo as { id?: unknown }).id === "string" ? (corpo.logo as { id: string }).id : null
        if (!id) return { ok: false as const, motivo: "upload" as const }
        setLogoId(id)
        setPrevia(`/api/estudio/logo/${id}`)
        return { ok: true as const, id, paleta: cores }
      } finally {
        setEnviando(false)
      }
    },
    [kitId],
  )

  const remover = useCallback(() => {
    setLogoId(null)
    setPrevia(null)
    setPaleta(null)
  }, [])

  return { logoId, previa, enviando, paleta, subir, remover }
}

export function Logo({
  previa,
  enviando,
  paleta,
  onSubir,
  onRemover,
  onAplicarPaleta,
}: {
  previa: string | null
  enviando: boolean
  paleta: { primary: string; secondary: string; accent: string } | null
  onSubir: (arquivo: File) => Promise<{ ok: boolean; motivo?: "toobig" | "type" | "upload" }>
  onRemover: () => void
  onAplicarPaleta: () => void
}) {
  const { t } = useT()
  const alvo = useRef<HTMLInputElement>(null)

  return (
    <div className="grid gap-2.5">
      <p className="text-xs text-muted-foreground">{t.estudio.logoHint}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-subtle/50">
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element -- private bytea route, not a static asset
            <img src={previa} alt={t.estudio.logoPreview} className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={enviando} onClick={() => alvo.current?.click()}>
            {enviando ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
            {previa ? t.estudio.logoChange : t.estudio.logoChoose}
          </Button>
          {previa && (
            <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={onRemover}>
              <Trash2Icon />
              {t.estudio.logoRemove}
            </Button>
          )}
        </div>
        <input
          ref={alvo}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={async (e) => {
            const arquivo = e.target.files?.[0]
            e.target.value = ""
            if (!arquivo) return
            const r = await onSubir(arquivo)
            if (!r.ok) {
              toast.error(
                r.motivo === "toobig" ? t.estudio.logoTooBig
                  : r.motivo === "upload" ? t.estudio.logoFailed
                    : t.estudio.logoBad,
              )
            }
          }}
        />
      </div>

      {paleta && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-subtle/40 px-3 py-2">
          <span className="flex items-center gap-1">
            {[paleta.primary, paleta.secondary, paleta.accent].map((cor) => (
              <span key={cor} className="size-5 rounded-full border border-border" style={{ backgroundColor: cor }} />
            ))}
          </span>
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">
            {paleta.primary} · {paleta.secondary} · {paleta.accent}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={onAplicarPaleta}>
            {t.estudio.logoPalette}
          </Button>
        </div>
      )}
    </div>
  )
}
