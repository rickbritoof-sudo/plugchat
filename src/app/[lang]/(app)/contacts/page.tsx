import Link from "next/link"
import { Suspense } from "react"
import { BotIcon, ChevronDownIcon, MessageCircleIcon, SearchIcon, UsersIcon, XIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ContactAvatar, type AvatarChannel } from "@/components/mc/contact-avatar"
import { EmptyState } from "@/components/mc/feedback"
import { Page, PageHeader } from "@/components/mc/page-header"
import { ListPagination } from "@/components/mc/list-pagination"
import { timeAgo } from "@/lib/format"
import { cn } from "@/lib/utils"
import { chipClass } from "@/lib/tag-colors"
import { fmt } from "@/lib/i18n/locale"
import type { Messages } from "@/lib/i18n"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { listContactsWithData, listOriginCounts, listUserFields, listUserTags } from "@/server/contact-fields"
import { isSourceChannel } from "@/server/contact-origin"
import { requireUser } from "@/server/session"
import { cleanFilter, isEmptyFilter, listSegments, sameFilter, type SegmentFilter } from "@/server/contact-segments"
import { ContactTabs } from "./tabs"
import { SegmentBar } from "./contact-client"

export const generateMetadata = pageTitle((t) => t.contacts.title)

type Params = { q?: string; tag?: string; source?: string; email?: string; optin?: string; p?: string }
const PAGE_SIZE = 50

type ContactsT = Messages["contacts"]

function originLabel(channel: string, t: ContactsT): string {
  return isSourceChannel(channel) ? t[`origin_${channel}`] : channel
}

function windowText(last: Date | null, t: Messages["contacts"]) {
  if (!last) return { text: t.neverWrote, open: false }
  const left = 24 - (Date.now() - last.getTime()) / 3600_000
  return left > 0 ? { text: fmt(t.windowOpen, { h: Math.floor(left) }), open: true } : { text: t.windowClosed, open: false }
}

const PHONE = ["telefone", "celular", "whatsapp"]

function query(p: { q?: string; tag?: string; source?: string; email?: boolean; optIn?: boolean; page?: number }) {
  const s = new URLSearchParams()
  if (p.optIn) s.set("optin", "1")
  if (p.email) s.set("email", "1")
  if (p.q) s.set("q", p.q)
  if (p.tag) s.set("tag", p.tag)
  if (p.source) s.set("source", p.source)
  if (p.page && p.page > 1) s.set("p", String(p.page))
  const str = s.toString()
  return str ? `/contacts?${str}` : "/contacts"
}

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams
  const q = typeof p.q === "string" ? p.q.trim().slice(0, 60) : ""
  const tag = typeof p.tag === "string" ? p.tag.trim().slice(0, 40) : ""
  const source = isSourceChannel(p.source) ? p.source : ""
  const page = typeof p.p === "string" && /^[1-9]\d{0,4}$/.test(p.p) ? Number(p.p) : 1
  const user = await requireUser()
  const db = await getDb()
  const email = p.email === "1"
  const optIn = p.optin === "1"
  const filter: SegmentFilter = cleanFilter({ q, tag, source, email, optIn })
  const [results, tags, origins, fields, segments, { locale, t: all }] = await Promise.all([
    listContactsWithData(db, user.id, { q, tag, source, email, optIn, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
    listUserTags(db, user.id),
    listOriginCounts(db, user.id),
    listUserFields(db, user.id),
    listSegments(db, user.id),
    getT(),
  ])
  const t = all.contacts
  const rows = results.slice(0, PAGE_SIZE)
  // name and phone have their own columns; interest plus up to two extra fields come after
  const extra = fields.filter((f) => f.key !== "nome" && !PHONE.includes(f.key)).slice(0, 3)
  const tagColors = new Map(tags.map((tg) => [tg.name, tg.color]))
  const phoneKey = fields.find((f) => PHONE.includes(f.key))?.key ?? "telefone"
  return (
    <>
      <div className="workspace-surface flex flex-wrap items-center gap-2.5 p-3">
        <form action="/contacts" className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" defaultValue={q} placeholder={t.search} aria-label={t.search} className="min-h-11 pl-8" />
          {tag && <input type="hidden" name="tag" value={tag} />}
          {source && <input type="hidden" name="source" value={source} />}
          {email && <input type="hidden" name="email" value="1" />}
          {optIn && <input type="hidden" name="optin" value="1" />}
        </form>
        <details className="group min-w-0 open:w-full" open={Boolean(tag || source || email || optIn)}>
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-md px-2 text-sm font-semibold hover:bg-muted [&::-webkit-details-marker]:hidden">
            <ChevronDownIcon className="size-4 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
            {all.common.listFilters}
          </summary>
          <div className="grid gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap gap-1.5">
              <Link
                href={query({ q, tag, source, optIn, email: !email })}
                aria-pressed={email}
                className={cn("inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs wrap-anywhere hover:bg-muted", email && "border-primary bg-primary text-primary-foreground hover:bg-primary-hover")}
              >
                {t.seg_hasEmail}
                {email && <XIcon className="size-3" aria-hidden />}
              </Link>
              <Link
                href={query({ q, tag, source, email, optIn: !optIn })}
                aria-pressed={optIn}
                className={cn("inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs wrap-anywhere hover:bg-muted", optIn && "border-primary bg-primary text-primary-foreground hover:bg-primary-hover")}
              >
                {t.seg_optIn}
                {optIn && <XIcon className="size-3" aria-hidden />}
              </Link>
            </div>
            {tags.length > 0 && (
              <nav aria-label={t.filterByTag} className="flex flex-wrap gap-1">
                {tags.slice(0, 20).map((tg) => {
                  const active = tg.name === tag
                  return (
                    <Link
                      key={tg.name}
                      href={query({ q, source, email, optIn, tag: active ? undefined : tg.name })}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs wrap-anywhere hover:bg-muted",
                        active && "border-primary bg-primary text-primary-foreground hover:bg-primary-hover",
                      )}
                    >
                      {tg.name} <span className={active ? "" : "text-muted-foreground"}>{tg.contacts}</span>
                      {active && <XIcon className="size-3" aria-hidden />}
                    </Link>
                  )
                })}
              </nav>
            )}
            {origins.length > 0 && (
              <nav aria-label={t.filterByOrigin} className="flex flex-wrap gap-1">
                {origins.map((o) => {
                  const active = o.channel === source
                  return (
                    <Link
                      key={o.channel}
                      href={query({ q, tag, email, optIn, source: active ? undefined : o.channel })}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs hover:bg-muted",
                        active && "border-solid border-primary bg-primary text-primary-foreground hover:bg-primary-hover",
                      )}
                    >
                      {originLabel(o.channel, t)} <span className={active ? "" : "text-muted-foreground"}>{o.contacts}</span>
                      {active && <XIcon className="size-3" aria-hidden />}
                    </Link>
                  )
                })}
              </nav>
            )}
          </div>
        </details>
      </div>
      <SegmentBar
        segments={segments.map((sg) => ({ id: sg.id, name: sg.name, href: query(sg.filter), active: sameFilter(sg.filter, filter) }))}
        filter={filter}
        canSave={!isEmptyFilter(filter) && !segments.some((sg) => sameFilter(sg.filter, filter))}
      />
      {!rows.length ? (
        q || tag || source || email || optIn ? (
          <EmptyState icon={SearchIcon} title={t.noResults} description={t.noResultsText} />
        ) : (
          <EmptyState icon={UsersIcon} illustration="person" title={t.emptyTitle} description={t.emptyText} />
        )
      ) : (
        <div className="workspace-surface overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.user}</TableHead>
                <TableHead className="hidden md:table-cell">{t.phone}</TableHead>
                {extra.map((f) => (
                  <TableHead key={f.key} className="hidden xl:table-cell">{f.label}</TableHead>
                ))}
                <TableHead className="hidden lg:table-cell">{t.originTitle}</TableHead>
                <TableHead>{t.tagsTitle}</TableHead>
                <TableHead className="hidden md:table-cell">{t.window}</TableHead>
                <TableHead className="hidden xl:table-cell">{t.since}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => {
                const w = windowText(c.last_inbound_at, t)
                const name = c.fields.nome || c.name
                return (
                  <TableRow key={c.id}>
                    <TableCell className="max-w-48 sm:max-w-64">
                      <div className="flex items-center gap-3">
                        <ContactAvatar name={name || c.username} src={c.profile_pic_url} channel={c.platform as AvatarChannel} />
                        <div className="min-w-0">
                          <Link href={`/contacts/${c.id}`} className="flex min-h-11 items-center font-semibold hover:underline sm:min-h-0">
                            <span className="truncate">
                              {name || (c.username ? `@${c.username}` : `ID ${c.igsid}`)}
                            </span>
                          </Link>
                          <span className="block truncate text-xs text-muted-foreground">
                            {name && c.username ? `@${c.username} · ` : ""}
                            {fmt(t.onAccount, { account: c.account })}
                          </span>
                        </div>
                      </div>
                      {c.ai_summary && (
                        <span className="mt-0.5 hidden items-start gap-1 text-xs whitespace-normal text-muted-foreground lg:flex" title={t.summary}>
                          <BotIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
                          <span className="line-clamp-2">{c.ai_summary}</span>
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap md:table-cell">
                      {c.fields[phoneKey] ?? <span className="text-muted-foreground">·</span>}
                      {c.whatsapp_sent_at && (
                        <span className="flex items-center gap-1 text-xs text-success" title={t.whatsappSentShort}>
                          <MessageCircleIcon className="size-3" aria-hidden /> {t.whatsappSentShort}
                        </span>
                      )}
                    </TableCell>
                    {extra.map((f) => (
                      <TableCell key={f.key} className="hidden max-w-48 xl:table-cell">
                        <span className="line-clamp-2 whitespace-normal">{c.fields[f.key] ?? <span className="text-muted-foreground">·</span>}</span>
                      </TableCell>
                    ))}
                    <TableCell className="hidden max-w-48 lg:table-cell">
                      {c.source_channel ? (
                        <>
                          <Link href={query({ q, tag, source: c.source_channel })} className="block truncate hover:underline">
                            {originLabel(c.source_channel, t)}
                          </Link>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[
                              c.source_keyword ? fmt(t.originKeyword, { k: c.source_keyword }) : "",
                              c.source_post_id ? fmt(t.originPost, { id: c.source_post_id.slice(-6) }) : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {c.source_intent && <span className="line-clamp-2 text-xs whitespace-normal text-muted-foreground">{c.source_intent}</span>}
                        </>
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-56">
                      <span className="flex flex-wrap gap-1">
                        {c.tags.map((tg) => (
                          <Link key={tg} href={query({ q, source, email, optIn, tag: tg })} className={cn("rounded-full px-2 py-0.5 text-xs hover:opacity-80", chipClass(tagColors.get(tg)))}>
                            {tg}
                          </Link>
                        ))}
                      </span>
                    </TableCell>
                    <TableCell className={cn("hidden md:table-cell", w.open ? "text-success" : "text-muted-foreground")}>{w.text}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">{timeAgo(c.created_at, locale)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <ListPagination
        label={t.title}
        page={page}
        previous={page > 1 ? query({ q, tag, source, email, optIn, page: page - 1 }) : undefined}
        next={results.length > PAGE_SIZE ? query({ q, tag, source, email, optIn, page: page + 1 }) : undefined}
      />
    </>
  )
}

export default async function ContactsPage({ searchParams }: PageProps<"/[lang]/contacts">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.contacts.title} description={t.contacts.description} />
      <ContactTabs current="/contacts" />
      <Suspense fallback={<Skeleton className="h-64 bg-muted" />}>
        <List searchParams={searchParams as Promise<Params>} />
      </Suspense>
    </Page>
  )
}
