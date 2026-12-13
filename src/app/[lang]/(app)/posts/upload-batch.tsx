"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronDownIcon, UploadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OpsPanel } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import {
  BATCH_MAX, BATCH_PREVIEW, CAROUSEL_MAX, CAROUSEL_MIN, supportsUploadCarousel, uploadSpec, uploadTypes,
  type UploadError, type UploadType,
} from "@/lib/post-upload"
import { beginPostUploadAction, checkStoredPostUploadAction, finishPostCarouselAction, finishPostUploadAction } from "./actions"

type Ticket = Extract<Awaited<ReturnType<typeof beginPostUploadAction>>, { ok: true }>
type Item = {
  id: number
  file: File
  type: UploadType
  stage: "pending" | "checking" | "sending" | "saving" | "uploaded" | "saved" | "error"
  ticket?: Ticket
  stored?: boolean
  postId?: string
  error?: UploadError
  progress?: number
}

function FilePreview({ item }: { item: Item }) {
  const { t } = useT()
  const media = useCallback((element: HTMLImageElement | HTMLVideoElement | null) => {
    if (!element) return
    const url = URL.createObjectURL(item.file)
    element.src = url
    return () => URL.revokeObjectURL(url)
  }, [item.file])
  return item.type === "image" ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={media} alt={item.file.name} className="h-48 w-full rounded-md bg-muted object-contain sm:max-w-sm" />
  ) : (
    <video ref={media} aria-label={t.posts.previewTitle} controls playsInline preload="metadata" className="h-48 w-full rounded-md bg-muted object-contain sm:max-w-sm" />
  )
}

export function UploadBatch({ accountId, username, platform }: { accountId: string; username: string; platform: string }) {
  const { t } = useT()
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const nextId = useRef(0)
  const abort = useRef<AbortController | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [carousel, setCarousel] = useState(false)
  const [sending, setSending] = useState(false)
  const [page, setPage] = useState(0)
  const [preview, setPreview] = useState<number | null>(null)
  const [notice, setNotice] = useState("")
  useEffect(() => () => abort.current?.abort(), [])

  const pages = Math.ceil(items.length / BATCH_PREVIEW)
  const visiblePage = Math.min(page, Math.max(0, pages - 1))
  const failed = items.filter((item) => item.stage === "error").length
  const saved = new Set(items.flatMap((item) => item.postId ?? [])).size
  const sent = items.filter((item) => item.stored || item.stage === "saved").length
  const carouselDraft = carousel ? items.find((item) => item.postId)?.postId : undefined
  const wrongCount = carousel && (items.length < CAROUSEL_MIN || items.length > CAROUSEL_MAX)

  const update = (id: number, patch: Partial<Item>) =>
    setItems((all) => all.map((item) => item.id === id ? { ...item, ...patch } : item))

  function choose(files: FileList | null) {
    if (!files?.length || abort.current) return
    const base = carousel && items.some((item) => item.postId) ? [] : items
    if (base.length + files.length > BATCH_MAX) {
      setNotice(fmt(t.posts.batchLimit, { n: BATCH_MAX }))
      return
    }
    const extra = Array.from(files, (file): Item => {
      const types = uploadTypes(file.name, platform)
      return {
        id: nextId.current++, file,
        type: types.includes("reel") ? "reel" : types[0] ?? "image",
        stage: types.length ? "pending" : "error",
        error: types.length ? undefined : "format",
      }
    })
    setNotice("")
    setItems([...base, ...extra])
    if (base.length === 0) {
      setPreview(extra[0].error !== "format" ? extra[0].id : null)
      setPage(0)
    }
  }

  async function send() {
    if (abort.current || wrongCount || items.length === 0) return
    const controller = new AbortController()
    abort.current = controller
    setSending(true)
    setNotice("")
    let changed = false
    try {
      const [{ inspectUpload }, { uploadPresigned }] = await Promise.all([import("@/lib/post-upload-inspect"), import("@vercel/blob/client")])
      const group: { item: Item; ticket: Ticket }[] = []
      for (const item of items) {
        if (controller.signal.aborted) break
        if (item.postId) continue
        const type = carousel && item.type === "reel" ? "video" : item.type
        let ticket = item.ticket
        let stored = !!item.stored
        const fail = (error: UploadError) => update(item.id, { stage: "error", error })
        try {
          update(item.id, { stage: "checking", error: undefined })
          const spec = uploadSpec(platform, type, item.file.name)
          if (!spec) { fail("format"); continue }
          if (ticket && !stored) {
            const check = await checkStoredPostUploadAction(accountId, ticket.id)
            if (check.ok) stored = true
            else if (check.code === "notFound" || (check.code === "missing" && Date.now() >= ticket.validUntil)) ticket = undefined
            else if (check.code !== "missing") { fail(check.code); continue }
          }
          if (!stored) {
            const problem = await inspectUpload(item.file, spec, platform, type)
            if (problem) { fail(problem); continue }
            if (!ticket) {
              const result = await beginPostUploadAction(accountId, item.file.name, type, item.file.size)
              if (!result.ok) { fail(result.code); continue }
              ticket = result
              update(item.id, { ticket })
            }
            update(item.id, { stage: "sending", progress: 0 })
            await uploadPresigned(ticket.pathname, item.file, {
              access: "private", handleUploadUrl: "/api/post-uploads", clientPayload: `${accountId}:${ticket.id}`,
              contentType: ticket.contentType, multipart: item.file.size > 8_000_000,
              abortSignal: controller.signal, onUploadProgress: ({ percentage }) => update(item.id, { progress: Math.floor(percentage) }),
            })
          }
          if (!ticket) { fail("missing"); continue }
          update(item.id, { stored: true, stage: carousel ? "uploaded" : "saving" })
          if (carousel) {
            group.push({ item, ticket })
          } else {
            const result = await finishPostUploadAction(accountId, ticket.id)
            if (!result.ok) {
              if (result.code === "missing" || result.code === "notFound") update(item.id, { stored: false })
              fail(result.code)
              continue
            }
            update(item.id, { stage: "saved", postId: result.postId })
            changed = true
          }
        } catch {
          fail("failed")
        }
      }
      if (carousel && group.length === items.length && !controller.signal.aborted) {
        for (const { item } of group) update(item.id, { stage: "saving" })
        try {
          const result = await finishPostCarouselAction(accountId, group.map(({ ticket }) => ticket.id))
          if (result.ok) {
            for (const { item } of group) update(item.id, { stage: "saved", postId: result.postId })
            changed = true
          } else {
            if (!result.issues?.length) setNotice(t.posts[`uploadError_${result.code}`])
            for (const { item, ticket } of group) {
              const issue = result.issues?.find(({ id }) => id === ticket.id)
              update(item.id, issue
                ? { stage: "error", error: issue.code, stored: issue.code !== "missing" && issue.code !== "notFound" }
                : { stage: "uploaded" })
            }
          }
        } catch {
          for (const { item } of group) update(item.id, { stage: "uploaded" })
          setNotice(t.posts.uploadError_failed)
        }
      }
    } catch {
      setNotice(t.posts.uploadError_failed)
    } finally {
      abort.current = null
      setSending(false)
      if (changed) router.refresh()
    }
  }

  const canSend = !sending && !wrongCount && items.some((item) => !item.postId && item.error !== "format")
  const draftLink = `/posts?v=panel&a=${accountId}&s=draft`
  const uploadProgress = fmt(t.posts.batchProgress, { sent, total: items.length })
  const report = fmt(t.posts.batchResult, { saved, failed })
  return (
    <section aria-label={t.posts.uploadOpen} className={items.length || notice ? "grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-3" : "min-w-0 grow"}
      onDragOver={(e) => { if (!sending && e.dataTransfer.types.includes("Files")) e.preventDefault() }}
      onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files) }}>
      <input ref={input} type="file" multiple hidden
        accept={platform === "facebook" ? ".jpg,.jpeg,.png,.gif,.mp4,.mov" : platform === "threads" ? ".jpg,.jpeg,.png,.mp4,.mov" : ".jpg,.jpeg,.mp4,.mov"}
        onChange={(e) => { choose(e.target.files); e.target.value = "" }} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button className="min-h-11 w-fit" variant="outline" disabled={sending} onClick={() => input.current?.click()}>
          <UploadIcon aria-hidden /> {items.length ? t.posts.batchAdd : t.posts.uploadOpen}
        </Button>
        <span className="hidden text-xs text-muted-foreground lg:inline">{fmt(t.posts.batchDropHint, { n: BATCH_MAX })}</span>
      </div>
      {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
      {items.length > 0 && (
        <OpsPanel title={t.posts.batchTitle} meta={<span className="wrap-anywhere">@{username}</span>}>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          {supportsUploadCarousel(platform) && (
            <label className="grid min-w-0 items-center gap-1.5 text-sm font-medium sm:flex sm:gap-3">
              {t.posts.batchMode}
              <select className="h-11 min-w-0 rounded-lg border border-input bg-card px-3 font-normal" value={carousel ? "carousel" : "separate"}
                disabled={sending || items.some((item) => item.ticket)} onChange={(e) => { setCarousel(e.target.value === "carousel"); setNotice("") }}>
                <option value="separate">{t.posts.batchSeparate}</option>
                <option value="carousel">{t.posts.batchCarousel}</option>
              </select>
            </label>
          )}
          {carousel && <p className={wrongCount ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{t.posts.uploadError_carouselCount}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="status" className="grid min-w-0 gap-1.5 text-sm font-medium tabular-nums">
              {uploadProgress}
              <progress aria-label={uploadProgress} className="h-1.5 w-full max-w-64 accent-brand" max={items.length} value={sent} />
              {failed + saved > 0 && <span className={failed > 0 ? "text-destructive" : "text-success"}>{report}</span>}
              {carouselDraft && <Link className="underline underline-offset-4" href={`${draftLink}&d=${carouselDraft}#post-${carouselDraft}`}>{t.posts.uploadView}</Link>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="h-auto min-h-11 max-w-full py-2 whitespace-normal" disabled={!canSend} loading={sending} onClick={() => void send()}>
                {carousel
                  ? sent === items.length ? t.posts.batchCreateCarousel : t.posts.batchSaveCarousel
                  : items.length === 1 ? t.posts.uploadCreate : t.posts.batchSend}
              </Button>
              <Button className="min-h-11" variant="outline" disabled={sending} onClick={() => {
                setNotice(""); setItems([]); setCarousel(false); setPage(0); setPreview(null)
              }}>{t.posts.batchClear}</Button>
            </div>
          </div>
          <ol className="max-h-[min(32rem,62svh)] min-w-0 divide-y overflow-y-auto border-y">
            {items.slice(visiblePage * BATCH_PREVIEW, (visiblePage + 1) * BATCH_PREVIEW).map((item) => {
              const types = uploadTypes(item.file.name, platform)
              const label = item.error ? t.posts[`uploadError_${item.error}`]
                : item.stage === "saved" ? t.posts.draftSaved
                : item.stage === "uploaded" ? t.posts.batchUploaded
                : item.stage === "checking" ? t.posts.uploadChecking
                : item.stage === "saving" ? t.posts.uploadSaving
                : item.stage === "sending" ? `${t.posts.uploadSending} ${item.progress ?? 0}%`
                : t.posts.batchPending
              return (
                <li key={item.id} className="grid min-w-0 gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-0 grow">
                      <button type="button" disabled={!types.length} aria-expanded={types.length ? preview === item.id : undefined}
                        className="group/file flex min-h-11 max-w-full items-center gap-2 text-left text-sm font-medium wrap-anywhere enabled:hover:text-link"
                        onClick={() => setPreview((current) => current === item.id ? null : item.id)}>
                        {types.length > 0 && <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground group-aria-expanded/file:rotate-180 motion-safe:transition-transform" aria-hidden />}
                        {item.file.name}
                      </button>
                      <p className={item.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{label}</p>
                    </div>
                    {!carousel && types.length > 1 && (
                      <select aria-label={`${t.posts.fieldType} · ${item.file.name}`} className="h-11 rounded-md border bg-background px-2 text-sm"
                        value={item.type} disabled={sending || !!item.ticket}
                        onChange={(e) => update(item.id, { type: e.target.value as UploadType, error: undefined, stage: "pending" })}>
                        {types.map((type) => <option key={type} value={type}>{t.posts[`type_${type}`]}</option>)}
                      </select>
                    )}
                    {item.postId && !carousel ? (
                      <Link className="inline-flex min-h-11 items-center text-sm font-medium text-link hover:underline" href={`${draftLink}&d=${item.postId}#post-${item.postId}`}>{t.posts.uploadView}</Link>
                    ) : !item.postId && (
                      <Button className="min-h-11" size="sm" variant="ghost" disabled={sending}
                        aria-label={fmt(t.posts.batchRemoveNamed, { name: item.file.name })}
                        onClick={() => { setNotice(""); setItems((all) => all.filter(({ id }) => id !== item.id)) }}>{t.posts.batchRemove}</Button>
                    )}
                  </div>
                  {item.stage === "sending" && <progress aria-label={t.posts.uploadSending} className="h-2 w-full accent-primary" max={100} value={item.progress ?? 0} />}
                  {types.length > 0 && preview === item.id && <FilePreview item={item} />}
                </li>
              )
            })}
          </ol>
          {pages > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{fmt(t.posts.batchPage, { page: visiblePage + 1, total: pages })}</span>
              <Button className="min-h-11" size="sm" variant="outline" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}>{t.posts.batchPrevious}</Button>
              <Button className="min-h-11" size="sm" variant="outline" disabled={visiblePage + 1 >= pages} onClick={() => setPage(visiblePage + 1)}>{t.posts.batchNext}</Button>
            </div>
          )}
          </div>
        </OpsPanel>
      )}
    </section>
  )
}
