"use client"

import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"
import { CalendarClockIcon, CopyIcon, HeartIcon, MessageCircleIcon, PlusIcon, SendIcon, Share2Icon, ThumbsUpIcon } from "lucide-react"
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
import { cn } from "@/lib/utils"
import { zoneDayKey, zoneInputValue, zonedToUtc } from "@/lib/timezone"
import { composePostAction } from "./actions"

export type ComposerChannel = { id: string; platform: string; username: string; label: string }

/** What a post already carries, when the owner duplicates it into a new date or network. */
export type ComposerDraft = { type: string; mediaUrls: string[]; caption: string; hashtags: string; firstComment: string }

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
  secondary = false,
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
  secondary?: boolean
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

  const reset = () => {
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
    if (pending) return
    if (schedule && !at) {
      setError(p.composeScheduleRequired)
      return
    }
    if (schedule && !zonedToUtc(at, timezone)) {
      setError(p.composeScheduleInvalid)
      return
    }
    setError("")
    start(async () => {
      const result = await composePostAction(
        accountId,
        { type, mediaUrls, caption, hashtags, firstComment },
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
        className="min-h-11 w-fit"
        variant={duplicate ? "ghost" : secondary ? "outline" : "default"}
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
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{duplicate ? p.duplicateTitle : p.composeTitle}</DialogTitle>
            <DialogDescription>{p.composeHint}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_18rem]">
            <form
              className="grid content-start gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                submit(scheduled)
              }}
            >
              <label className="grid gap-1 text-sm">
                {p.fieldType}
                <select
                  className="h-11 min-h-11 rounded-md border bg-background px-2"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                  disabled={pending}
                >
                  {types.map((x) => (
                    <option key={x} value={x}>
                      {p[`type_${x}`]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-sm">
                {p.fieldMedia}
                <Textarea
                  value={mediaUrls}
                  onChange={(event) => setMediaUrls(event.target.value)}
                  rows={2}
                  placeholder="https://…/foto.jpg"
                  required={type !== "text"}
                  disabled={type === "text" || pending}
                />
                <span className="text-xs text-muted-foreground">{p.fieldMediaHint}</span>
              </label>

              <label className="grid gap-1 text-sm">
                <span className="flex items-baseline justify-between gap-2">
                  {p.fieldCaption}
                  <span className={cn("text-xs tabular-nums", caption.length > limit ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {fmt(p.composeCount, { n: caption.length, max: limit })}
                  </span>
                </span>
                <Textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={5} disabled={pending} />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  {p.fieldHashtags}
                  <Input value={hashtags} onChange={(event) => setHashtags(event.target.value)} placeholder="#…" disabled={pending} />
                </label>
                <label className="grid gap-1 text-sm">
                  {p.fieldFirstComment}
                  <Input value={firstComment} onChange={(event) => setFirstComment(event.target.value)} disabled={pending} />
                </label>
              </div>

              {destinations.length > 0 && (
                <fieldset className="grid gap-1 text-sm">
                  <legend className="mb-1 font-medium">{p.destinations}</legend>
                  <div className="grid gap-1">
                    {destinations.map((d) => (
                      <label key={d.id} className="flex min-h-11 items-center gap-2 rounded-md px-1 hover:bg-muted/60">
                        <input
                          type="checkbox"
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

              <div className="grid gap-2 rounded-lg border p-3">
                <label className="flex items-center justify-between gap-3 text-sm font-medium">
                  <span className="flex items-center gap-2">
                    <CalendarClockIcon className="size-4 text-muted-foreground" aria-hidden />
                    {p.composeSchedule}
                  </span>
                  <Switch checked={scheduled} onCheckedChange={setScheduled} disabled={pending} />
                </label>
                {scheduled ? (
                  <div className="grid gap-2">
                    <Input
                      type="datetime-local"
                      value={at}
                      onChange={(event) => setAt(event.target.value)}
                      className="min-h-11 w-full"
                      disabled={pending}
                      required
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {quick.map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setAt(q.value)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted",
                            at === q.value && "border-primary bg-primary/10",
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
                                onClick={() => setAt(value)}
                                className={cn(
                                  "rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums hover:bg-muted",
                                  at === value && "border-primary bg-primary/10",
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
                    <p className="text-xs text-muted-foreground">{p.composeApproveNote}</p>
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

              <div className="flex flex-wrap gap-2">
                <Button type="button" variant={scheduled ? "outline" : "default"} className="min-h-11" disabled={pending} onClick={() => submit(false)}>
                  {p.saveDraft}
                </Button>
                {scheduled && (
                  <Button type="submit" className="min-h-11" loading={pending}>
                    {p.composeScheduleCta}
                  </Button>
                )}
                <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => setOpen(false)}>
                  {p.cancel}
                </Button>
              </div>
            </form>

            <aside className="grid content-start gap-2">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{p.composePreview}</p>
              <div className="flex flex-wrap gap-1" role="tablist" aria-label={p.composePreview}>
                {channels.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={c.id === active.id}
                    onClick={() => setTab(c.id)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
                      c.id === active.id ? "border-primary bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    <ChannelBadge channel={channelOf(c.platform)} className="size-4 rounded-sm [&>svg]:size-3" />
                    {handleOf(c)}
                  </button>
                ))}
              </div>
              <article className="overflow-hidden rounded-xl border bg-card" aria-live="polite">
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
                  <div className={cn("grid place-items-center overflow-hidden bg-subtle/60 text-xs text-muted-foreground", channel === "facebook" ? "aspect-video" : "aspect-[4/5]")}>
                    {first ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={first} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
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
