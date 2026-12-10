import Link from "next/link"
import { Suspense } from "react"
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  BellIcon,
  BotIcon,
  ExternalLinkIcon,
  InboxIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  MousePointerClickIcon,
  SearchIcon,
  StarIcon,
  ZapIcon,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountPicker } from "@/components/mc/account-picker"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { ContactAvatar } from "@/components/mc/contact-avatar"
import { ListPagination } from "@/components/mc/list-pagination"
import { OpsPill } from "@/components/mc/ops"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { windowLeft } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Messages } from "@/lib/i18n"
import { fmt as tf, intlLocale, type Locale } from "@/lib/i18n/locale"
import { getT, pageTitle } from "@/server/i18n"
import {
  conversationTimeline,
  getConversationContact,
  inboxCounts,
  listConversations,
  messageButtons,
  messagePreview,
  messageText,
  type InboxFilters,
  type InboxRow,
  type TimelineItem,
} from "@/server/inbox"
import { listAccounts, type AccountRow } from "@/server/queries"
import { requireUser } from "@/server/session"
import { AiStrip, AutoRefresh, TeachAiMessage, ConversationActions, FilterMenu, InboxComposer, MarkRead, ScrollToEnd } from "./inbox-client"
import { getDb } from "@/server/db"
import { getAiSettings } from "@/server/ai/settings"
import { contactAgent } from "@/server/ai/agents"
import { contactState } from "@/server/ai/contact-data"
import { ContactCard } from "../contacts/contact-client"

export const generateMetadata = pageTitle((t) => t.inbox.title)

type T = Messages["inbox"]

/** What every piece of the inbox needs to render text: the language, its texts and the time zone. */
type Ctx = { locale: Locale; t: T; tz: string; ai: Messages["ai"] }

type Params = { c?: string; a?: string; p?: string; f?: string; st?: string; unread?: string; sort?: string; q?: string }
const PAGE_SIZE = 50
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function parse(p: Params): InboxFilters & { contact: string | null; page: number } {
  return {
    contact: typeof p.c === "string" && UUID.test(p.c) ? p.c : null,
    accountId: typeof p.a === "string" && UUID.test(p.a) ? p.a : null,
    page: typeof p.p === "string" && /^[1-9]\d{0,4}$/.test(p.p) ? Number(p.p) : 1,
    folder: p.f === "reminders" || p.f === "starred" || p.f === "handoff" ? p.f : "all",
    status: p.st === "closed" ? "closed" : "open",
    unread: p.unread === "1",
    sort: p.sort === "old" ? "old" : "new",
    q: typeof p.q === "string" ? p.q.trim().slice(0, 60) : "",
  }
}

/** Link to the inbox with the current filters plus the requested changes. */
function hrefWith(f: ReturnType<typeof parse>, change: Partial<Record<keyof Params, string | null>>) {
  const cur: Record<string, string | null> = {
    c: f.contact,
    a: f.accountId ?? null,
    p: f.page > 1 && Object.keys(change).every((key) => key === "c" || key === "p") ? String(f.page) : null,
    f: f.folder === "all" ? null : f.folder,
    st: f.status === "open" ? null : f.status,
    unread: f.unread ? "1" : null,
    sort: f.sort === "new" ? null : f.sort,
    q: f.q || null,
  }
  const next = { ...cur, ...change }
  const qs = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1]))
  const s = qs.toString()
  return s ? `/inbox?${s}` : "/inbox"
}

const displayName = (c: { username: string | null; name: string | null }, t: T) => c.name || (c.username ? `@${c.username}` : t.contactFallback)

function fmt(c: Ctx, d: Date, o: Intl.DateTimeFormatOptions) {
  const loc = intlLocale(c.locale)
  try {
    return new Intl.DateTimeFormat(loc, { timeZone: c.tz, ...o }).format(d)
  } catch {
    return new Intl.DateTimeFormat(loc, o).format(d)
  }
}

/** The calendar day in the user's time zone, to compare dates. Same in every language. */
function dayKey(tz: string, d: Date) {
  const o: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" }
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...o }).format(d)
  } catch {
    return new Intl.DateTimeFormat("en-CA", o).format(d)
  }
}

function listTime(c: Ctx, d: Date, now: Date) {
  if (dayKey(c.tz, d) === dayKey(c.tz, now)) return fmt(c, d, { hour: "2-digit", minute: "2-digit" })
  if (now.getTime() - d.getTime() < 6 * 86400_000) return fmt(c, d, { weekday: "short" })
  return fmt(c, d, { day: "numeric", month: "short" })
}

function dayLabel(c: Ctx, d: Date, now: Date) {
  if (dayKey(c.tz, d) === dayKey(c.tz, now)) return c.t.today
  if (dayKey(c.tz, d) === dayKey(c.tz, new Date(now.getTime() - 86400_000))) return c.t.yesterday
  return fmt(c, d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
}

export default function InboxPage({ searchParams }: PageProps<"/[lang]/inbox">) {
  return (
    <main className="flex h-[calc(100svh-var(--tk-layout-header))] min-h-[430px] min-w-0 overflow-hidden bg-card md:m-4 md:h-[calc(100svh-2rem)] md:rounded-xl md:border md:border-border">
      <Suspense fallback={<InboxSkeleton />}>
        <Inbox searchParams={searchParams as Promise<Params>} />
      </Suspense>
    </main>
  )
}

function InboxSkeleton() {
  return (
    <>
      <div className="hidden w-47 shrink-0 border-r border-border p-3 xl:block">
        <Skeleton className="h-6 w-24 bg-muted" />
      </div>
      <div className="grid w-full content-start gap-3 border-r border-border p-3 lg:w-80">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 bg-muted" />
        ))}
      </div>
      <div className="hidden flex-1 lg:block" />
    </>
  )
}

async function Inbox({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser()
  const f = parse(await searchParams)
  const accounts = await listAccounts(user.id)
  const filters = { ...f, accountId: accounts.find((account) => account.id === f.accountId)?.id ?? null }
  const accountById = new Map(accounts.map((account) => [account.id, account]))
  const [result, counts, contact, { locale, t: all }] = await Promise.all([
    listConversations(user.id, { ...filters, offset: (f.page - 1) * PAGE_SIZE }, PAGE_SIZE + 1),
    inboxCounts(user.id, undefined, filters.accountId),
    f.contact ? getConversationContact(user.id, f.contact) : Promise.resolve(null),
    getT(),
  ])
  const now = new Date()
  const t = all.inbox
  const c: Ctx = { locale, t, tz: user.timezone, ai: all.ai }
  const rows = result.slice(0, PAGE_SIZE)

  return (
    <>
      <AutoRefresh />
      <Folders f={filters} counts={counts} t={t} ai={all.ai} />
      <section
        aria-label={t.conversations}
        className={cn("flex w-full min-w-0 flex-col bg-card lg:w-80 lg:shrink-0 lg:border-r lg:border-border", contact && "hidden lg:flex")}
      >
        <Toolbar f={filters} counts={counts} t={t} ai={all.ai} />
        {accounts.length > 1 && (
          <div className="border-b border-border p-2.5">
            <AccountPicker
              currentId={filters.accountId ?? "all"}
              accounts={[
                { id: "all", label: t.allChannels, href: hrefWith(filters, { a: null, c: null }) },
                ...accounts.map((account) => ({
                  id: account.id,
                  label: accountLabel(account.username, account.platform),
                  platform: accountChannel(account.platform),
                  href: hrefWith(filters, { a: account.id, c: null }),
                })),
              ]}
            />
          </div>
        )}
        {rows.length ? (
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id}>
                <ConversationLink row={r} href={hrefWith(filters, { c: r.id })} channel={accountById.get(r.account_id)?.platform} active={r.id === contact?.id} time={listTime(c, r.last_message_at, now)} now={now} c={c} />
              </li>
            ))}
          </ul>
        ) : (
          <ListEmpty f={filters} hasAccount={accounts.length > 0} t={t} />
        )}
        <ListPagination
          label={t.conversations}
          page={f.page}
          previous={f.page > 1 ? hrefWith(filters, { p: f.page > 2 ? String(f.page - 1) : null, c: null }) : undefined}
          next={result.length > PAGE_SIZE ? hrefWith(filters, { p: String(f.page + 1), c: null }) : undefined}
        />
      </section>
      <section aria-label={t.conversation} className={cn("min-w-0 flex-1 flex-col", contact ? "flex" : "hidden lg:flex")}>
        {contact ? <Conversation userId={user.id} c={c} now={now} contact={contact} channel={accountById.get(contact.account_id)?.platform} back={hrefWith(filters, { c: null })} /> : <NoConversation t={t} />}
      </section>
    </>
  )
}

type Counts = Awaited<ReturnType<typeof inboxCounts>>

function Folders({ f, counts, t, ai }: { f: ReturnType<typeof parse>; counts: Counts; t: T; ai: Messages["ai"] }) {
  const items = [
    { key: "all", label: t.allChats, icon: MessagesSquareIcon, n: f.status === "closed" ? counts.closed : counts.open },
    { key: "reminders", label: t.reminders, icon: BellIcon, n: counts.reminders },
    { key: "starred", label: t.starred, icon: StarIcon, n: counts.starred },
    { key: "handoff", label: ai.inboxFolder, icon: BotIcon, n: counts.handoff },
  ] as const
  return (
    <nav aria-label={t.folders} className="hidden w-47 shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-subtle/35 p-3 xl:flex">
      <div className="grid gap-1">
        <h1 className="px-2 pb-1 text-lg">{t.title}</h1>
        {items.map((it) => {
          const active = f.folder === it.key
          return (
            <Link
              key={it.key}
              href={hrefWith(f, { f: it.key === "all" ? null : it.key, c: null })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-sm px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                active && "bg-brand-subtle text-on-brand-subtle hover:bg-brand-subtle hover:text-on-brand-subtle",
              )}
            >
              <it.icon className="size-4" aria-hidden />
              <span className="flex-1">{it.label}</span>
              <span className="text-xs tabular-nums">{it.n}</span>
            </Link>
          )
        })}
      </div>
      <div className="mt-auto rounded-md bg-subtle p-3 text-xs text-muted-foreground">
        {t.windowNote}
      </div>
    </nav>
  )
}

function Toolbar({ f, counts, t, ai }: { f: ReturnType<typeof parse>; counts: Counts; t: T; ai: Messages["ai"] }) {
  return (
    <div className="grid gap-2 border-b border-border p-3">
      <div className="flex items-center gap-1">
        <h1 className="sr-only xl:hidden">{t.title}</h1>
        <FilterMenu
          className="-ml-2 text-base font-semibold"
          label={f.folder === "reminders" ? t.reminders : f.folder === "starred" ? t.starred : f.folder === "handoff" ? ai.inboxFolder : f.status === "closed" ? t.closedChats : t.openChats}
          items={[
            { label: `${t.openChats} · ${counts.open}`, href: hrefWith(f, { st: null, f: null, c: null }), active: f.folder === "all" && f.status === "open" },
            { label: `${t.closedChats} · ${counts.closed}`, href: hrefWith(f, { st: "closed", f: null, c: null }), active: f.folder === "all" && f.status === "closed" },
            { label: `${t.reminders} · ${counts.reminders}`, href: hrefWith(f, { f: "reminders", c: null }), active: f.folder === "reminders" },
            { label: `${t.starred} · ${counts.starred}`, href: hrefWith(f, { f: "starred", c: null }), active: f.folder === "starred" },
            { label: `${ai.inboxFolder} · ${counts.handoff}`, href: hrefWith(f, { f: "handoff", c: null }), active: f.folder === "handoff" },
          ]}
        />
        <Link
          href={hrefWith(f, { unread: f.unread ? null : "1", c: null })}
          aria-pressed={f.unread}
          className={cn(
            "ml-auto flex min-h-11 items-center gap-1.5 rounded-pill border border-border px-3 text-xs font-medium hover:bg-muted",
            f.unread && "border-transparent bg-brand-subtle text-on-brand-subtle hover:bg-brand-subtle",
          )}
        >
          {t.unread}{counts.unread ? ` · ${counts.unread}` : ""}
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <FilterMenu
          label={tf(t.sortBy, { order: f.sort === "old" ? t.oldest : t.newest })}
          className="-ml-2 text-xs"
          items={[
            { label: t.newest, href: hrefWith(f, { sort: null }), active: f.sort === "new" },
            { label: t.oldest, href: hrefWith(f, { sort: "old" }), active: f.sort === "old" },
          ]}
        />
      </div>
      <form action="/inbox" className="relative">
        {f.accountId && <input type="hidden" name="a" value={f.accountId} />}
        {f.folder !== "all" && <input type="hidden" name="f" value={f.folder} />}
        {f.status === "closed" && <input type="hidden" name="st" value="closed" />}
        {f.unread && <input type="hidden" name="unread" value="1" />}
        {f.sort === "old" && <input type="hidden" name="sort" value="old" />}
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          name="q"
          defaultValue={f.q}
          aria-label={t.searchLabel}
          placeholder={t.searchPlaceholder}
          className="h-11 w-full rounded-lg border border-input bg-background pr-3 pl-8 text-sm placeholder:text-muted-foreground"
        />
      </form>
    </div>
  )
}

function ConversationLink({ row, href, channel, active, time, now, c }: { row: InboxRow; href: string; channel?: AccountRow["platform"]; active: boolean; time: string; now: Date; c: Ctx }) {
  const { t } = c
  const name = displayName(row, t)
  const open = windowLeft(row.last_inbound_at, now) !== null
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex min-h-15 items-start gap-2.5 border-b border-border/80 px-3 py-2 hover:bg-muted/50 motion-safe:transition-colors",
        active && "bg-brand-subtle/70 hover:bg-brand-subtle/70",
      )}
    >
      <ContactAvatar name={name} src={row.profile_pic_url} channel={channel} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn("truncate text-sm", row.unread_count ? "font-bold" : "font-medium")}>{name}</span>
          <span className={cn("shrink-0 text-xs", row.unread_count ? "font-semibold text-primary" : "text-muted-foreground")}>{time}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-xs", row.unread_count ? "text-foreground" : "text-muted-foreground")}>
            {messagePreview(row.last_kind, row.last_body, row.last_direction, c.locale)}
          </span>
          {row.starred && <StarIcon className="size-3.5 shrink-0 fill-current text-warning" aria-label={t.favorite} />}
          {row.remind_at && <BellIcon className="size-3.5 shrink-0 text-primary" aria-label={t.withReminder} />}
          {row.ai_mode === "human" && row.ai_handoff_reason && <BotIcon className="size-3.5 shrink-0 text-warning" aria-label={c.ai.listHandoff} />}
          {row.unread_count > 0 && (
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-pill bg-primary px-1.5 text-[0.6875rem] font-semibold text-primary-foreground">
              <span className="sr-only">{t.unreadSr}</span>
              {row.unread_count}
            </span>
          )}
        </span>
        {open && <span className="text-[0.6875rem] text-success">{t.canReply}</span>}
      </span>
    </Link>
  )
}

function ListEmpty({ f, hasAccount, t }: { f: ReturnType<typeof parse>; hasAccount: boolean; t: T }) {
  const filtered = f.q || f.unread || f.folder !== "all" || f.status === "closed"
  return (
    <div className="grid flex-1 content-center justify-items-center gap-2 p-6 text-center">
      <InboxIcon className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{filtered ? t.emptyFiltered : t.emptyNone}</p>
      <p className="max-w-60 text-sm text-muted-foreground">
        {filtered
          ? t.emptyFilteredText
          : hasAccount
            ? t.emptyText
            : t.emptyNoAccount}
      </p>
      {filtered ? (
        <Link href="/inbox" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t.seeAll}
        </Link>
      ) : (
        !hasAccount && (
          <Link href="/conectar" className={buttonVariants({ size: "sm" })}>
            {t.linkInstagram}
          </Link>
        )
      )}
    </div>
  )
}

function NoConversation({ t }: { t: T }) {
  return (
    <div className="relative grid flex-1 place-items-center overflow-hidden p-8">
      <div className="grid max-w-sm justify-items-center gap-4 text-center">
        <div className="relative">
          <div className="fc-float grid size-24 place-items-center rounded-[28px] border border-border bg-card">
            <MessageCircleIcon className="size-10 text-brand" aria-hidden />
          </div>
          <ChannelBadge channel="instagram" className="absolute -top-2 -right-4 rotate-12" />
          <ChannelBadge channel="tiktok" className="absolute -bottom-2 -left-4 -rotate-12 opacity-60" />
        </div>
        <p className="text-lg font-semibold">{t.noConvTitle}</p>
        <p className="text-sm text-muted-foreground">{t.noConvText}</p>
      </div>
    </div>
  )
}

async function Conversation({
  userId,
  c,
  now,
  contact,
  channel,
  back,
}: {
  userId: string
  c: Ctx
  now: Date
  contact: NonNullable<Awaited<ReturnType<typeof getConversationContact>>>
  channel?: AccountRow["platform"]
  back: string
}) {
  const [items, aiOn] = await Promise.all([
    conversationTimeline(userId, contact.id),
    getDb()
      .then(async (db) => getAiSettings(db, userId, await contactAgent(db, userId, contact.id)))
      .then((s) => s.enabled),
  ])
  const { t } = c
  const aiReason = contact.ai_handoff_reason ? (c.ai[`reason_${contact.ai_handoff_reason}` as keyof Messages["ai"]] ?? contact.ai_handoff_reason) : null
  const aiText =
    contact.ai_mode === "auto" ? c.ai.stripAuto : aiReason ? tf(c.ai.stripHandoff, { reason: aiReason }) : c.ai.stripHuman
  const name = displayName(contact, t)
  const hoursLeft = windowLeft(contact.last_inbound_at, now)
  const remind = contact.remind_at ? fmt(c, contact.remind_at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null

  const groups: { label: string; items: TimelineItem[] }[] = []
  for (const it of items) {
    const label = dayLabel(c, it.at, now)
    const last = groups.at(-1)
    if (last?.label === label) last.items.push(it)
    else groups.push({ label, items: [it] })
  }

  return (
    <div className="flex min-h-0 flex-1">
      <MarkRead id={contact.id} needed={contact.unread_count > 0 || !contact.username} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b border-border bg-card px-3 py-2.5 sm:px-4">
          <Link href={back} className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11 lg:hidden")} aria-label={t.backToList}>
            <ArrowLeftIcon />
          </Link>
          <ContactAvatar name={name} src={contact.profile_pic_url} channel={channel} />
          <h2 className="min-w-0 truncate text-[0.9375rem] leading-tight font-medium">{name}</h2>
          <ConversationActions id={contact.id} starred={contact.starred} status={contact.inbox_status} remindAt={remind} />
          <div className="col-start-3 col-end-5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {channel && <span className="truncate">{accountChannel(channel)}</span>}
            {contact.username && contact.name && <span className="truncate">@{contact.username}</span>}
            <OpsPill tone={hoursLeft === null ? "neutral" : "green"}>
              {hoursLeft === null ? t.windowClosed : tf(t.windowOpen, { h: hoursLeft })}
            </OpsPill>
          </div>
        </header>
        <ScrollToEnd count={items.length} className="min-h-0 flex-1 overflow-y-auto bg-subtle/35 px-3 py-4 sm:px-6">
          {groups.length ? (
            <div className="mx-auto grid max-w-3xl gap-3">
              {groups.map((g) => (
                <div key={g.label} className="grid gap-2">
                  <div className="sticky top-0 z-10 flex justify-center py-1">
                    <span className="rounded-pill border border-border bg-card px-3 py-1 text-[0.6875rem] font-medium text-muted-foreground first-letter:uppercase">{g.label}</span>
                  </div>
                  {g.items.map((it) => (
                    <TimelineRow key={`${it.type}-${it.id}`} item={it} c={c} account={contact.account} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p className="pt-10 text-center text-sm text-muted-foreground">{t.noMessages}</p>
          )}
        </ScrollToEnd>
        {(aiOn || contact.ai_mode === "human") && <AiStrip id={contact.id} mode={contact.ai_mode} text={aiText} />}
        <InboxComposer id={contact.id} hoursLeft={hoursLeft} name={name} />
      </div>
      <ContactPanel contact={contact} name={name} c={c} />
    </div>
  )
}

function TimelineRow({ item, c, account }: { item: TimelineItem; c: Ctx; account: string }) {
  const { t } = c
  const time = fmt(c, item.at, { hour: "2-digit", minute: "2-digit" })
  if (item.type === "comment") {
    return (
      <SystemLine icon={MessageCircleIcon}>
        {tf(t.commented, { text: item.text, account })}
        {item.automation ? tf(t.triggered, { automation: item.automation }) : ""} · {time}
      </SystemLine>
    )
  }
  const b = (item.body ?? {}) as Record<string, unknown>
  if (item.kind === "postback") {
    return (
      <SystemLine icon={MousePointerClickIcon}>
        {tf(t.tapped, { title: String(b.title ?? "") })} · {time}
      </SystemLine>
    )
  }
  if (item.kind === "note") {
    return (
      <div className="ml-auto grid w-fit max-w-[85%] gap-1 rounded-md border border-warning/30 bg-warning-subtle px-3 py-2 text-sm sm:max-w-[70%]">
        <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">{t.note}</span>
        <span className="whitespace-pre-wrap">{messageText(item.kind, b)}</span>
        <span className="text-right text-[0.6875rem] opacity-70">{time}</span>
      </div>
    )
  }
  const mine = item.direction === "out"
  // voice messages the AI transcribed keep the words next to the audio
  const transcript = typeof b.transcript === "string" ? b.transcript : ""
  const voice = Array.isArray(b.attachments) && b.attachments.some((x) => (x as { type?: string })?.type === "audio")
  const text =
    messageText(item.kind, b) ||
    transcript ||
    (item.kind === "media"
      ? mine
        ? t.youSentFile
        : voice
          ? t.sentVoice
          : t.sentFile
      : item.kind === "story_reply"
        ? t.storyReply
        : item.kind === "story_mention"
          ? t.storyMention
          : t.message)
  const buttons = messageButtons(item.body)
  const by = !mine
    ? null
    : item.ai
      ? item.ai_agent
        ? tf(c.ai.byAgent, { name: item.ai_agent })
        : c.ai.byAi
      : item.sent_by === "human"
        ? t.you
        : item.automation
          ? tf(t.automationNamed, { name: item.automation })
          : t.automation
  return (
    <div className={cn("grid max-w-[85%] gap-1 sm:max-w-[70%]", mine ? "ml-auto justify-items-end" : "justify-items-start")}>
      {item.kind === "private_reply" && <span className="text-[0.6875rem] text-muted-foreground">{t.privateReply}</span>}
      {transcript && !messageText(item.kind, b) && <span className="text-[0.6875rem] text-muted-foreground">{t.voiceTranscript}</span>}
      {item.kind === "story_reply" && messageText(item.kind, b) && (
        <span className="text-[0.6875rem] text-muted-foreground">{t.storyReply}</span>
      )}
      <div
        className={cn(
          "grid gap-2 rounded-lg px-3 py-2 text-sm",
          mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-card text-foreground",
          item.error && "opacity-70",
        )}
      >
        <span className="break-words whitespace-pre-wrap">{text}</span>
        {buttons.length > 0 && (
          <span className="grid gap-1">
            {buttons.map((x, i) => (
              <span key={i} className={cn("rounded-sm px-3 py-1.5 text-center text-xs font-semibold", mine ? "bg-white/20" : "bg-muted")}>
                {x.title}
              </span>
            ))}
          </span>
        )}
      </div>
      <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
        {by && (
          <>
            {item.ai ? <BotIcon className="size-3" aria-hidden /> : item.sent_by !== "human" && <ZapIcon className="size-3" aria-hidden />}
            {by} ·
          </>
        )}{" "}
        {time}
      </span>
      {item.ai && !item.error && <TeachAiMessage id={item.id} answer={text} />}
      {item.error && (
        <span className="flex items-center gap-1 text-xs text-destructive">
          <AlertCircleIcon className="size-3.5" aria-hidden /> {tf(t.notSent, { error: item.error.message ?? t.igError })}
        </span>
      )}
    </div>
  )
}

function SystemLine({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <p className="mx-auto flex max-w-[90%] items-center gap-1.5 text-center text-xs text-muted-foreground">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

async function ContactPanel({
  contact,
  name,
  c,
}: {
  contact: NonNullable<Awaited<ReturnType<typeof getConversationContact>>>
  name: string
  c: Ctx
}) {
  const { t } = c
  const state = await contactState(await getDb(), contact.id, contact.account_id)
  const rows = [
    { label: t.channel, value: tf(t.channelValue, { account: contact.account }) },
    { label: t.follows, value: contact.follows_business === null ? t.notChecked : contact.follows_business ? t.yes : t.no },
    { label: t.optedIn, value: contact.opted_in ? t.yes : t.notYet },
    { label: t.firstContact, value: fmt(c, contact.created_at, { day: "numeric", month: "long", year: "numeric" }) },
  ]
  return (
    <aside aria-label={t.contactData} className="hidden w-72 shrink-0 overflow-y-auto border-l border-border bg-card p-4 xl:block">
      <div className="grid justify-items-center gap-2 pb-4 text-center">
        <Avatar className="size-16">
          {contact.profile_pic_url && <AvatarImage src={contact.profile_pic_url} alt="" />}
          <AvatarFallback className="text-xl">{name.replace("@", "").slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <p className="font-semibold">{name}</p>
        {contact.username && (
          <a
            href={`https://www.instagram.com/${encodeURIComponent(contact.username)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-link hover:underline"
          >
            {t.viewProfile} <ExternalLinkIcon className="size-3" aria-hidden />
          </a>
        )}
      </div>
      <dl className="grid border-t border-border text-sm">
        {rows.map((r) => (
          <div key={r.label} className="grid gap-1 border-b border-border py-2.5 last:border-0">
            <dt className="text-[0.6875rem] leading-none font-medium tracking-wide text-muted-foreground uppercase">{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 border-t border-border pt-4">
        <ContactCard
          key={contact.id}
          contactId={contact.id}
          fields={state.fields.map((f) => ({ key: f.key, label: f.label, value: f.value, byAi: f.byAi, type: f.type, options: f.options ?? null }))}
          tags={state.tags}
          summary={state.summary}
          whatsappSent={contact.whatsapp_sent_at ? fmt(c, contact.whatsapp_sent_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null}
        />
      </div>
    </aside>
  )
}
