"use client"

// Fotos: one photo in, three scenes out.
//
// The free image door cannot see an upload — measured, the photo is ignored and the model
// draws something unrelated. So the photo is read by a vision door first and travels as
// words. The screen says that out loud instead of promising a pixel-perfect copy.

import { useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { DownloadIcon, ImagePlusIcon, SparklesIcon, UploadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useT } from "@/components/i18n"
import type { Marca } from "@/lib/brand-contract"
import { fmt } from "@/lib/i18n/locale"
import { gerarFotosAction } from "./acoes"

/** 768 px is enough for a description and keeps the data URL under ~200 KB. */
const LADO = 768

/** Reads the file, draws it small, and returns a JPEG data URL. Never uploads. */
async function encolher(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const escala = Math.min(1, LADO / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * escala))
  canvas.height = Math.max(1, Math.round(bitmap.height * escala))
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("canvas")
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL("image/jpeg", 0.82)
}

/** A name the file system accepts: no accents, no spaces. */
function nomeDoArquivo(marca: string, i: number): string {
  const limpo = marca
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${limpo || "peca"}-foto-${i + 1}.jpg`
}

export function EstudioFotos({ kit, contaId, restantesIniciais }: {
  kit: Marca
  contaId: string
  restantesIniciais: number
}) {
  const { t } = useT()
  const [preview, setPreview] = useState<string | null>(null)
  const [cena, setCena] = useState("")
  const [fotos, setFotos] = useState<string[]>([])
  const [descricao, setDescricao] = useState("")
  const [restantes, setRestantes] = useState(restantesIniciais)
  const [pending, start] = useTransition()
  const entrada = useRef<HTMLInputElement>(null)

  const escolher = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith("image/")) {
      toast.error(t.estudio.fotoBadFile)
      return
    }
    try {
      setPreview(await encolher(file))
      setFotos([])
      setDescricao("")
    } catch {
      toast.error(t.estudio.fotoBadFile)
    }
  }

  const gerar = () =>
    start(async () => {
      if (!preview || !contaId) return
      const r = await gerarFotosAction({
        accountId: contaId,
        brandKitId: kit.id,
        imagem: preview,
        cena,
      })
      if (!r.ok) {
        toast.error(r.code === "limit" ? t.estudio.limitReached : r.error)
        return
      }
      setFotos(r.fotos.fotos)
      setDescricao(r.fotos.descricao)
      setRestantes(r.fotos.restantes)
      toast.success(fmt(t.estudio.fotoReady, { n: r.fotos.fotos.length }))
    })

  const baixar = async (url: string, i: number) => {
    try {
      const blob = await (await fetch(url)).blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = objectUrl
      a.download = nomeDoArquivo(kit.name, i)
      a.click()
      // Safari reads the URL when it handles the click; revoking at once saves an empty file.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    } catch {
      window.open(url, "_blank", "noopener")
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
      {/* Brand, the source photo and the scene. */}
      <aside className="grid min-w-0 content-start gap-3">
        <div className="workspace-surface grid gap-2 p-4 wrap-anywhere">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.brandTitle}</p>
          <p className="text-base font-bold">{kit.name}</p>
          {kit.tone && <p className="text-sm text-muted-foreground">{kit.tone}</p>}
          <div className="flex items-center gap-1.5 pt-1" aria-hidden>
            {[kit.colors.primary, kit.colors.secondary, kit.colors.accent].map((cor, i) => (
              <span key={i} className="size-4 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: cor }} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{fmt(t.estudio.remaining, { n: restantes })}</p>
        </div>

        <div className="workspace-surface grid gap-3 p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="foto-origem">{t.estudio.fotoSource}</Label>
            <input
              ref={entrada}
              id="foto-origem"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void escolher(e.target.files?.[0])}
            />
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => entrada.current?.click()}>
                {preview ? <ImagePlusIcon /> : <UploadIcon />}
                {preview ? t.estudio.fotoChange : t.estudio.fotoChoose}
              </Button>
              {preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="size-12 rounded-md object-cover ring-1 ring-foreground/10" />
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t.estudio.fotoSourceHint}</p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="foto-cena">{t.estudio.fotoScene}</Label>
            <Input
              id="foto-cena"
              value={cena}
              maxLength={200}
              placeholder={t.estudio.fotoScenePlaceholder}
              onChange={(e) => setCena(e.target.value)}
            />
            <div className="flex flex-wrap gap-1 pt-0.5" role="group" aria-label={t.estudio.fotoScene}>
              {t.estudio.fotoScenes.split("|").map((c) => (
                <Button key={c} type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setCena(c)}>
                  {c}
                </Button>
              ))}
            </div>
          </div>

          <Button loading={pending} disabled={pending || !preview || cena.trim().length < 3 || !contaId} onClick={gerar}>
            <SparklesIcon />
            {pending ? t.estudio.fotoGenerating : t.estudio.fotoGenerate}
          </Button>
          <p className="text-xs text-muted-foreground">{t.estudio.fotoHint}</p>
        </div>
      </aside>

      {/* The three scenes. */}
      <section className="grid min-w-0 content-start gap-3">
        {!fotos.length ? (
          <div className="workspace-surface grid justify-items-center gap-2 px-4 py-12 text-center">
            <ImagePlusIcon className="size-7 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">{t.estudio.fotoEmptyTitle}</p>
            <p className="max-w-[46ch] text-xs text-muted-foreground">{t.estudio.fotoEmptyText}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{fmt(t.estudio.fotoCount, { n: fotos.length })}</p>
              {descricao && (
                <p className="max-w-[60ch] text-xs text-muted-foreground">
                  <span className="font-semibold">{t.estudio.fotoRead}: </span>
                  {descricao}
                </p>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {fotos.map((url, i) => (
                <figure key={url} className="workspace-surface grid gap-2 overflow-hidden p-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={fmt(t.estudio.fotoAlt, { n: i + 1 })} className="aspect-4/5 w-full bg-muted object-cover" />
                  <figcaption className="flex items-center justify-between gap-2 px-3 pb-3">
                    <span className="text-xs text-muted-foreground">{fmt(t.estudio.fotoAlt, { n: i + 1 })}</span>
                    <Button size="sm" variant="outline" onClick={() => void baixar(url, i)}>
                      <DownloadIcon />
                      {t.estudio.download}
                    </Button>
                  </figcaption>
                </figure>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
