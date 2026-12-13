"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { CalendarClockIcon, CopyIcon, HeartIcon, MessageCircleIcon, PlusIcon, RotateCcwIcon, SendIcon, Share2Icon, ThumbsUpIcon, UploadIcon, XIcon } from "lucide-react"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { expiringMediaHost, isVideoMedia, mediaHost, privatePostMediaPath, supportsUploadCarousel, uploadSpec, uploadTypes, type UploadError, type UploadType } from "@/lib/post-upload"
import { cn } from "@/lib/utils"
import { zoneDayKey, zoneInputValue, zonedToUtc } from "@/lib/timezone"
import { beginPostUploadAction, claimPostUploadAction, composePostAction, discardPostUploadAction } from "./actions"

export type ComposerChannel = { id: string; platform: string; username: string; label: string }

/** What a post already carries, when the owner duplicates it into a new date or network. */
export type ComposerDraft = { postId?: string; type: string; mediaUrls: string[]; caption: string; hashtags: string; firstComment: string }

/** One file the owner picked from their computer, on its way to becoming media of the post. */
type ComposerUpload = {
  id: number
  file: File
  name: string
  type: UploadType
  status: "uploading" | "done" | "error"
  progress?: number
  /** The reservation this file owns, so taking it back out of the composer can delete it. */
  uploadId?: string
  url?: string
  preview?: string
  error?: UploadError
}

/** What each network accepts as text, so the preview can warn before the post leaves. */
const LIMITS: Record<string, number> = { instagram: 2200, facebook: 63206, threads: 500 }
type ChannelName = "instagram" | "facebook" | "threads"
const channelOf = (platform: string): ChannelName => (platform === "facebook" ? "facebook" : platform === "threads" ? "threads" : "instagram")
const handleOf = (channel: ComposerChannel) => (channelOf(channel.platform) === "facebook" ? channel.username : `@${channel.username.replace(/^@/, "")}`)

const TYPES: Record<string, ("text" | "image" | "video" | "reel" | "carousel")[]> = {
  facebook: ["text", "image", "video", "reel"],
  threads: ["text", "image", "video"],
  instagram: ["image", "video", "reel", "carousel"],
}

function PreviewActions({ channel }: { channel: string }) {
  const icons = channel === "facebook" ? [ThumbsUpIcon, MessageCircleIcon, Share2Icon] : [HeartIcon, MessageCircleIcon, SendIcon]
  return (
    <p className="flex items-center gap-3 text-muted-foreground">
      {icons.map((Icon, i) => (
        <Icon key={i} className="size-5" aria-hidden />
      ))}
    </p>
  )
}

/**
 * One place to write the post and see exactly how it lands on each network before it goes
 * out. "Save draft" only saves; "Schedule" is the owner's approval plus a time.
 */
export function PostComposer({
  accountId,
  platform,
  account,
  destinations = [],
  timezone,
  suggested = [],
  duplicate = false,
  initial,
}: {
  accountId: string
  platform: string
  account: ComposerChannel
  destinations?: ComposerChannel[]
  timezone: string
  /** Hours ("18:00") from this account's own published history. */
  suggested?: string[]
  /** "Duplicate" opens the same editor filled with an existing post. */
  duplicate?: boolean
  initial?: ComposerDraft
}) {
  const { t, locale } = useT()
  const p = t.posts
  const seedType = initial && ((TYPES[channelOf(platform)] ?? TYPES.instagram) as readonly string[]).includes(initial.type) ? initial.type : "image"
  const seed = {
    type: seedType,
    mediaUrls: (initial?.mediaUrls ?? []).join("\n"),
    caption: initial?.caption ?? "",
    hashtags: initial?.hashtags ?? "",
    firstComment: initial?.firstComment ?? "",
  }
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [type, setType] = useState(seed.type)
  const [mediaUrls, setMediaUrls] = useState(seed.mediaUrls)
  const [caption, setCaption] = useState(seed.caption)
  const [hashtags, setHashtags] = useState(seed.hashtags)
  const [firstComment, setFirstComment] = useState(seed.firstComment)
  const [dest, setDest] = useState<string[]>([])
  const [scheduled, setScheduled] = useState(false)
  const [at, setAt] = useState("")
  const [tab, setTab] = useState(account.id)
  const [error, setError] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)
  const uploadAbort = useRef<AbortController | null>(null)
  const nextUploadId = useRef(0)
  /** id -> stored url, so the field can be rebuilt in pick order while two files upload at once. */
  const uploaded = useRef(new Map<number, string>())
  const [uploads, setUploads] = useState<ComposerUpload[]>([])
  const [uploadNotice, setUploadNotice] = useState("")
  const uploading = uploads.some((item) => item.status === "uploading")
  useEffect(() => () => uploadAbort.current?.abort(), [])
  // the wall clock the owner typed, shown back in their language (not the browser's zone)
  const typed = at ? new Date(`${at.slice(0, 16)}:00Z`) : null
  const previewWhen = typed && !Number.isNaN(typed.getTime())
    ? new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "UTC" }).format(typed)
    : ""

  const channels = useMemo(() => [account, ...destinations.filter((d) => dest.includes(d.id))], [account, destinations, dest])
  const active = channels.find((c) => c.id === tab) ?? channels[0]
  const channel = channelOf(active.platform)
  const limit = LIMITS[channel]
  const text = [caption.trim(), hashtags.trim()].filter(Boolean).join("\n\n")
  const first = mediaUrls.split(/\s+/).filter(Boolean)[0]
  const types = TYPES[channelOf(platform)] ?? TYPES.instagram
  const firstUpload = first ? uploads.find((item) => item.url === first) : undefined
  const firstPath = first ? privatePostMediaPath(first) : null
  const sourceIndex = first && initial ? initial.mediaUrls.indexOf(first) : -1
  // A file just picked shows from the owner's own disk; a duplicate of a private upload goes
  // through the signed preview route, because the Blob URL is not public.
  const firstPreview = firstUpload?.preview
    ?? (firstPath && initial?.postId
      ? `/api/post-media?accountId=${accountId}&postId=${initial.postId}&item=${sourceIndex >= 0 ? sourceIndex : 0}&file=${encodeURIComponent(firstPath.slice("post-media/".length))}`
      : first)
  const firstIsVideo = Boolean(first && (isVideoMedia(first) || type === "video" || type === "reel"))

  const reset = () => {
    uploadAbort.current?.abort()
    uploadAbort.current = null
    uploaded.current.clear()
    setUploads((all) => {
      for (const item of all) if (item.preview) URL.revokeObjectURL(item.preview)
      return []
    })
    setUploadNotice("")
    setType(seedType)
    setMediaUrls((initial?.mediaUrls ?? []).join("\n"))
    setCaption(initial?.caption ?? "")
    setHashtags(initial?.hashtags ?? "")
    setFirstComment(initial?.firstComment ?? "")
    setDest([])
    setScheduled(false)
    setAt("")
    setTab(account.id)
    setError("")
  }

  /** Uploads the chosen files right away and adds each stored link to the media field. */
  async function sendFiles(items: ComposerUpload[]) {
    const controller = new AbortController()
    uploadAbort.current = controller
    try {
      const [{ inspectUpload }, { uploadPresigned }] = await Promise.all([import("@/lib/post-upload-inspect"), import("@vercel/blob/client")])
      const queue = [...items]
      // Two at a time: enough to stop one big video from holding a carousel hostage, few enough
      // that a phone on mobile data does not open six uploads and starve every one of them.
      const worker = async () => {
        for (let item = queue.shift(); item && !controller.signal.aborted; item = queue.shift()) {
          const update = (patch: Partial<ComposerUpload>) =>
            setUploads((all) => all.map((upload) => upload.id === item.id ? { ...upload, ...patch } : upload))
          const spec = uploadSpec(platform, item.type, item.name)
          if (!spec) { update({ status: "error", error: "format" }); continue }
          const problem = await inspectUpload(item.file, spec, platform, item.type)
          if (problem) { update({ status: "error", error: problem }); continue }
          const started = await beginPostUploadAction(accountId, item.name, item.type, item.file.size)
          if (!started.ok) { update({ status: "error", error: started.code }); continue }
          update({ progress: 0, uploadId: started.id })
          // The bytes may land even when the response is lost on the way back, so a failed PUT
          // is not an error yet: the claim below checks what storage actually holds.
          let uploadFailed = false
          try {
            await uploadPresigned(started.pathname, item.file, {
              access: "private", handleUploadUrl: "/api/post-uploads", clientPayload: `${accountId}:${started.id}`,
              contentType: started.contentType, multipart: item.file.size > 8_000_000, abortSignal: controller.signal,
              onUploadProgress: ({ percentage }) => update({ progress: Math.floor(percentage) }),
            })
          } catch {
            uploadFailed = true
          }
          if (controller.signal.aborted) return
          const claimed = await claimPostUploadAction(accountId, started.id)
          if (!claimed.ok) { update({ status: "error", error: uploadFailed ? "failed" : claimed.code as UploadError }); continue }
          update({ status: "done", progress: 100, url: claimed.url })
          // Files keep the order they were picked in, whichever finishes first.
          uploaded.current.set(item.id, claimed.url)
          setMediaUrls((current) => {
            const mine = new Set(uploaded.current.values())
            const pasted = current.split(/\s+/).filter((line) => Boolean(line) && !mine.has(line))
            const files = [...uploaded.current.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value)
            return [...pasted, ...files].filter(Boolean).join("\n")
          })
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, queue.length) }, () => worker().catch(() => {
        // one file's own failure never stops its neighbour in the queue
      })))
    } catch {
      if (!controller.signal.aborted) setUploadNotice(p.uploadError_failed)
    } finally {
      if (uploadAbort.current === controller) uploadAbort.current = null
    }
  }

  function choose(files: FileList | null) {
    if (!files?.length || pending || uploading || type === "text") return
    const list = Array.from(files)
    const max = supportsUploadCarousel(platform) ? 10 : 1
    const kept = uploads.filter((item) => item.status !== "error")
    if (kept.length + list.length > max) {
      setUploadNotice(fmt(p.composeUploadLimit, { n: max }))
      return
    }
    const carousel = supportsUploadCarousel(platform) && (type === "carousel" || kept.length + list.length > 1)
    const kinds = uploadTypes(list[0].name, platform)
    let nextType = type
    if (carousel) nextType = "carousel"
    else if (!kinds.includes(type as UploadType)) nextType = kinds.includes("reel") ? "reel" : kinds[0] ?? type
    const items = list.map((file): ComposerUpload => {
      const allowed = uploadTypes(file.name, platform)
      const itemType: UploadType = carousel
        ? (allowed.includes("image") ? "image" : "video")
        : allowed.includes(nextType as UploadType) ? nextType as UploadType : allowed.includes("reel") ? "reel" : allowed[0] ?? "image"
      return {
        id: nextUploadId.current++,
        file,
        name: file.name,
        type: itemType,
        status: allowed.length ? "uploading" : "error",
        error: allowed.length ? undefined : "format",
        preview: allowed.length ? URL.createObjectURL(file) : undefined,
      }
    })
    setUploadNotice("")
    setType(nextType)
    setUploads((all) => [...all, ...items])
    const runnable = items.filter((item) => item.status === "uploading")
    if (runnable.length) void sendFiles(runnable)
  }

  /**
   * The file is still on the row, so a failure costs one click. A reservation left behind by the
   * failed attempt is dropped first; it would otherwise linger until cleanup.
   */
  function retryUpload(item: ComposerUpload) {
    if (pending || uploading || type === "text") return
    const next: ComposerUpload = { ...item, status: "uploading", error: undefined, progress: 0, uploadId: undefined, url: undefined }
    uploaded.current.delete(item.id)
    setUploads((all) => all.map((upload) => upload.id === item.id ? next : upload))
    if (item.uploadId) void discardPostUploadAction(accountId, item.uploadId).catch(() => undefined)
    void sendFiles([next])
  }

  function removeUpload(item: ComposerUpload) {
    if (item.status === "uploading") return
    setUploads((all) => all.filter((upload) => upload.id !== item.id))
    if (item.preview) URL.revokeObjectURL(item.preview)
    uploaded.current.delete(item.id)
    if (item.url) setMediaUrls((current) => current.split(/\s+/).filter(Boolean).filter((url) => url !== item.url).join("\n"))
    // Take the stored file with it, unless a saved post already points at it.
    if (item.uploadId) void discardPostUploadAction(accountId, item.uploadId).catch(() => undefined)
  }

  // The quick picks are wall clocks in the account's zone, not in the browser's.
  const quick = useMemo(() => {
    const now = new Date()
    const today = zoneDayKey(now, timezone)
    const tomorrow = zoneDayKey(new Date(now.getTime() + 86_400_000), timezone)
    const nowValue = zoneInputValue(now, timezone)
    const evening = `${today}T18:00` > nowValue ? `${today}T18:00` : `${tomorrow}T18:00`
    return [
      { value: evening, label: evening === `${today}T18:00` ? p.composeQuickToday18 : p.composeQuickTomorrow18 },
      { value: `${tomorrow}T09:00`, label: p.composeQuickTomorrow9 },
    ]
  }, [p.composeQuickToday18, p.composeQuickTomorrow9, p.composeQuickTomorrow18, timezone])

  // A suggested hour lands on the chosen day; when it already passed, tomorrow.
  const suggestionValue = (hhmm: string) => {
    const now = new Date()
    const day = at ? at.slice(0, 10) : zoneDayKey(now, timezone)
    const value = `${day}T${hhmm}`
    return value > zoneInputValue(now, timezone) ? value : `${zoneDayKey(new Date(now.getTime() + 86_400_000), timezone)}T${hhmm}`
  }

  const submit = (schedule: boolean) => {
    if (pending || uploading) return
    if (schedule && !at) {
      setError(p.composeScheduleRequired)
      return
    }
    if (schedule && !zonedToUtc(at, timezone)) {
      setError(p.composeScheduleInvalid)
      return
    }
    // A link from one of these hosts dies after a while; a post saved against it would keep a
    // dead thumbnail forever. Uploading the file is the way in.
    const expiring = type === "text" ? null : mediaUrls.split(/\s+/).filter(Boolean).find((url) => expiringMediaHost(url))
    if (expiring) {
      setError(fmt(p.composeMediaExpires, { host: mediaHost(expiring) }))
      return
    }
    setError("")
    start(async () => {
      const result = await composePostAction(
        accountId,
        { type, mediaUrls: type === "text" ? "" : mediaUrls, caption, hashtags, firstComment },
        dest,
        schedule ? at : undefined,
      )
      if (!result.ok) {
        // a partial run already saved and scheduled what it could: close and tell, do not resubmit
        if (result.code === "partial") {
          setOpen(false)
          reset()
          toast.error(result.error)
          return
        }
        setError(result.error)
        return
      }
      setOpen(false)
      const when = at && zonedToUtc(at, timezone)
      toast.success(
        schedule && when
          ? fmt(p.composeScheduled, { date: when.toLocaleString(locale, { timeZone: timezone, dateStyle: "short", timeStyle: "short" }) })
          : p.draftSaved,
      )
      reset()
    })
  }

  return (
    <>
      <Button
        className={cn("min-h-11 w-fit", duplicate && "px-3 text-xs")}
        variant={duplicate ? "ghost" : "default"}
        onClick={() => {
          if (!at) setAt(quick[0].value)
          setOpen(true)
        }}
      >
        {duplicate ? <CopyIcon aria-hidden /> : <PlusIcon aria-hidden />}
        {duplicate ? p.duplicate : p.composeOpen}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) reset()
          setOpen(next)
        }}
      >
        <DialogContent className="max-h-[94svh] grid-cols-[minmax(0,1fr)] overflow-y-auto overscroll-contain sm:max-w-[min(58rem,calc(100%-2rem))] sm:p-5 [&>button[data-slot=button]]:size-11">
          <DialogHeader className="gap-1.5 border-b border-border pr-10 pb-4">
            <DialogTitle className="text-xl leading-tight font-bold">{duplicate ? p.duplicateTitle : p.composeTitle}</DialogTitle>
            <DialogDescription>{p.composeHint}</DialogDescription>
            <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
              <ChannelBadge channel={channelOf(account.platform)} className="size-5 shrink-0 rounded-md [&>svg]:size-3" />
              <span className="truncate">{handleOf(account)}</span>
            </div>
          </DialogHeader>

          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_18rem]">
            <form
              className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                submit(scheduled)
              }}
            >
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                {p.fieldType}
                <select
                  className="h-11 min-w-0 rounded-lg border border-input bg-card px-3 font-normal"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                  disabled={pending || uploading}
                >
                  {types.map((x) => (
                    <option key={x} value={x}>
                      {p[`type_${x}`]}
                    </option>
                  ))}
                </select>
              </label>

              <div
                className="grid min-w-0 gap-2 text-sm"
                onDragOver={(event) => {
                  if (type !== "text" && event.dataTransfer.types.includes("Files")) event.preventDefault()
                }}
                onDrop={(event) => {
                  if (type !== "text" && event.dataTransfer.files.length) {
                    event.preventDefault()
                    choose(event.dataTransfer.files)
                  }
                }}
              >
                <span className="font-medium">{p.fieldMedia}</span>
                <Textarea
                  aria-label={p.fieldMedia}
                  value={mediaUrls}
                  onChange={(event) => setMediaUrls(event.target.value)}
                  rows={2}
                  placeholder="https://…/foto.jpg"
                  required={type !== "text"}
                  disabled={type === "text" || pending}
                />
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-input bg-subtle/40 p-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={type === "text" || pending || uploading}
                    onClick={() => fileInput.current?.click()}
                  >
                    <UploadIcon aria-hidden /> {p.composeUpload}
                  </Button>
                  <span className="text-xs text-muted-foreground">{p.composeUploadHint}</span>
                  <input
                    ref={fileInput}
                    type="file"
                    hidden
                    multiple={supportsUploadCarousel(platform)}
                    accept={platform === "facebook" ? ".jpg,.jpeg,.png,.gif,.mp4,.mov" : platform === "threads" ? ".jpg,.jpeg,.png,.mp4,.mov" : ".jpg,.jpeg,.mp4,.mov"}
                    onChange={(event) => {
                      choose(event.target.files)
                      event.target.value = ""
                    }}
                  />
                </div>
                {uploadNotice && <p role="alert" className="text-xs text-destructive">{uploadNotice}</p>}
                {uploads.length > 0 && (
                  <ul className="grid gap-1.5" aria-label={p.composeUpload}>
                    {uploads.map((item) => (
                      <li key={item.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-2 py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                        <span className={item.status === "error" ? "text-destructive" : "text-muted-foreground"}>
                          {item.status === "error"
                            ? t.posts[`uploadError_${item.error ?? "failed"}`]
                            : item.status === "done"
                              ? p.composeUploaded
                              : fmt(p.composeUploading, { n: item.progress ?? 0 })}
                        </span>
                        {item.status === "uploading" && (
                          <progress aria-label={p.composeUpload} className="h-1.5 w-20 accent-primary" max={100} value={item.progress ?? 0} />
                        )}
                        {item.status === "error" && item.preview && (
                          <button
                            type="button"
                            className="inline-flex size-11 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
                            aria-label={fmt(p.composeUploadRetry, { name: item.name })}
                            title={fmt(p.composeUploadRetry, { name: item.name })}
                            disabled={pending || uploading}
                            onClick={() => retryUpload(item)}
                          >
                            <RotateCcwIcon className="size-4" aria-hidden />
                          </button>
                        )}
                        <button
                          type="button"
                          className="inline-flex size-11 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40"
                          aria-label={fmt(p.composeUploadRemove, { name: item.name })}
                          disabled={pending || item.status === "uploading"}
                          onClick={() => removeUpload(item)}
                        >
                          <XIcon className="size-4" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <span className="text-xs text-muted-foreground">{p.fieldMediaHint}</span>
              </div>

              <label className="grid min-w-0 gap-1.5 text-sm">
                <span className="flex flex-wrap items-baseline justify-between gap-2 font-medium">
                  {p.fieldCaption}
                  <span className={cn("text-xs tabular-nums", caption.length > limit ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {fmt(p.composeCount, { n: caption.length, max: limit })}
                  </span>
                </span>
                <Textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={5} disabled={pending} />
              </label>

              <div className="grid min-w-0 items-end gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                  {p.fieldHashtags}
                  <Input className="min-h-11 font-normal" value={hashtags} onChange={(event) => setHashtags(event.target.value)} placeholder="#…" disabled={pending} />
                </label>
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                  {p.fieldFirstComment}
                  <Input className="min-h-11 font-normal" value={firstComment} onChange={(event) => setFirstComment(event.target.value)} disabled={pending} />
                </label>
              </div>

              {destinations.length > 0 && (
                <fieldset className="grid min-w-0 gap-2 text-sm">
                  <legend className="mb-1.5 font-medium">{p.destinations}</legend>
                  <div className="grid max-h-48 min-w-0 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                    {destinations.map((d) => (
                      <label key={d.id} className="flex min-h-12 min-w-0 cursor-pointer items-center gap-2 px-2.5 hover:bg-muted/60 has-checked:bg-brand-subtle/60">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-brand"
                          checked={dest.includes(d.id)}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked
                            setDest((selected) => (checked ? [...selected, d.id] : selected.filter((id) => id !== d.id)))
                            if (!checked && tab === d.id) setTab(account.id)
                          }}
                          disabled={pending}
                        />
                        <ChannelBadge channel={channelOf(d.platform)} className="size-6 rounded-md" />
                        <span className="min-w-0 truncate">{d.label}</span>
                      </label>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">{p.destinationsHint}</span>
                </fieldset>
              )}

              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-border bg-subtle/30 px-3 py-2">
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
                  <span className="flex items-center gap-2">
                    <CalendarClockIcon className="size-4 text-muted-foreground" aria-hidden />
                    {p.composeSchedule}
                  </span>
                  <Switch checked={scheduled} onCheckedChange={setScheduled} disabled={pending} />
                </label>
                {scheduled ? (
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                    <Input
                      type="datetime-local"
                      aria-label={fmt(p.scheduleAtZone, { zone: timezone })}
                      value={at}
                      onChange={(event) => setAt(event.target.value)}
                      className="min-h-11 w-full min-w-0 bg-card"
                      disabled={pending}
                      required
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {quick.map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          aria-pressed={at === q.value}
                          onClick={() => setAt(q.value)}
                          className={cn(
                            "min-h-11 rounded-full border bg-card px-3 py-1 text-xs font-medium hover:bg-muted",
                            at === q.value && "border-brand/30 bg-brand-subtle text-on-brand-subtle hover:bg-brand-subtle",
                          )}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{fmt(p.composeScheduleHint, { zone: timezone })}</p>
                    {suggested.length > 0 && (
                      <div className="grid gap-1">
                        <span className="text-xs font-medium text-muted-foreground">{p.composeBestTimes}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {suggested.map((hhmm) => {
                            const value = suggestionValue(hhmm)
                            return (
                              <button
                                key={hhmm}
                                type="button"
                                aria-pressed={at === value}
                                onClick={() => setAt(value)}
                                className={cn(
                                  "min-h-11 rounded-full border bg-card px-3 py-1 text-xs font-medium tabular-nums hover:bg-muted",
                                  at === value && "border-brand/30 bg-brand-subtle text-on-brand-subtle hover:bg-brand-subtle",
                                )}
                              >
                                {hhmm}
                              </button>
                            )
                          })}
                        </div>
                        <span className="text-xs text-muted-foreground">{p.composeBestTimesHint}</span>
                      </div>
                    )}
                    <p className="text-xs leading-relaxed font-medium text-foreground">{p.composeApproveNote}</p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{p.composeDraftNote}</p>
                )}
              </div>

              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:flex-wrap">
                <Button type="button" variant={scheduled ? "outline" : "default"} className="min-h-11" disabled={pending || uploading} onClick={() => submit(false)}>
                  {p.saveDraft}
                </Button>
                {scheduled && (
                  <Button type="submit" className="min-h-11" disabled={pending || uploading} loading={pending}>
                    {p.composeScheduleCta}
                  </Button>
                )}
                <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => setOpen(false)}>
                  {p.cancel}
                </Button>
              </div>
            </form>

            <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 border-t border-border pt-4 md:sticky md:top-0 md:self-start md:border-t-0 md:pt-0">
              <h3 className="text-base font-semibold">{p.composePreview}</h3>
              {channels.length > 1 && <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto p-1" role="group" aria-label={p.composePreview}>
                {channels.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={c.id === active.id}
                    onClick={() => setTab(c.id)}
                    className={cn(
                      "inline-flex min-h-11 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
                      c.id === active.id ? "border-brand/30 bg-brand-subtle text-on-brand-subtle" : "hover:bg-muted",
                    )}
                  >
                    <ChannelBadge channel={channelOf(c.platform)} className="size-4 rounded-sm [&>svg]:size-3" />
                    <span className="truncate">{handleOf(c)}</span>
                  </button>
                ))}
              </div>}
              <article className="min-w-0 overflow-hidden rounded-xl border bg-card" aria-label={p.composePreview}>
                <header className="flex items-center gap-2 px-3 py-2">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-xs font-semibold",
                      channel === "instagram" && "ring-2 ring-[#e1306c]/70 ring-offset-2 ring-offset-card",
                    )}
                    aria-hidden
                  >
                    {active.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="grid min-w-0">
                    <span className="truncate text-sm font-semibold">{handleOf(active)}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {scheduled && at ? previewWhen : p.previewNow}
                    </span>
                  </span>
                  <ChannelBadge channel={channel} className="ml-auto size-6 rounded-md [&>svg]:size-3.5" />
                </header>
                {type !== "text" && (
                  <div className={cn("grid max-h-[38svh] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden bg-subtle/60 text-xs text-muted-foreground", channel === "facebook" ? "aspect-video" : "aspect-[4/5]")}>
                    {first ? (
                      firstIsVideo ? (
                        <video
                          src={`${firstPreview ?? ""}#t=0.1`}
                          muted
                          playsInline
                          preload="metadata"
                          aria-label={p.previewTitle}
                          className="size-full object-cover"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={firstPreview ?? ""} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                      )
                    ) : (
                      p.noMedia
                    )}
                  </div>
                )}
                <div className="grid gap-2 px-3 py-2.5">
                  <p className="line-clamp-6 text-sm whitespace-pre-line wrap-anywhere">{text || p.previewPlaceholder}</p>
                  <PreviewActions channel={channel} />
                  {caption.length > limit && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {fmt(p.composeLimit, { n: caption.length, max: limit })}
                    </p>
                  )}
                </div>
              </article>
              <p className="text-xs text-muted-foreground">{p.composePreviewHint}</p>
            </aside>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
