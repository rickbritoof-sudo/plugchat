import Link from "next/link"
import { Suspense } from "react"
import { BookmarkIcon, EyeIcon, HeartIcon, ImageIcon, MessageCircleIcon, RadioIcon, SendIcon, UsersIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountPicker } from "@/components/mc/account-picker"
import { FeedPreview } from "./feed-preview"
import { Banner, EmptyState } from "@/components/mc/feedback"
import { Page, PageHeader } from "@/components/mc/page-header"
import { StatusBadge, type Status } from "@/components/mc/status-badge"
import { cn } from "@/lib/utils"
import { fmt } from "@/lib/i18n/locale"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { privatePostMediaPath } from "@/lib/post-upload"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { decodeCursor, getPost, listPosts, listSiblings, POST_STATUSES, postView, previewCaption, type PostStatus, type PostView } from "@/server/social-posts"
import { loadFeed } from "@/server/post-feed"
import { canPublishToPage } from "@/server/facebook-publish"
import { canPublishToThreads } from "@/server/threads-publish"
import { getSwitches, SWITCH_DEFAULT, SWITCH_MODULES } from "@/server/switches"
import { ApproveButton, CancelScheduleButton, DeleteButton, ScheduleForm, PublishButton, Switches } from "./posts-client"
import { postUploadsEnabled } from "@/server/post-uploads"
import { CarouselPreview, UploadedDraftEditor } from "./upload-draft"
import { UploadBatch } from "./upload-batch"
import { PostMedia } from "./post-media"
import { PostComposer } from "./post-composer"
import { PostCalendar } from "./calendar"
import { monthStartUtc, zoneMonthKey } from "@/lib/timezone"
import { bestHours } from "@/server/posts-best-hours"

export const generateMetadata = pageTitle((t) => t.posts.title)

type Params = { a?: string; s?: string; v?: string; after?: string; cursor?: string; d?: string; m?: string }

const BADGE: Record<PostStatus, Status> = { draft: "draft", approved: "new", scheduled: "stopped", published: "live", failed: "error", publishing: "stopped" }

const when = (iso: string, locale: string, timeZone: string) => new Date(iso).toLocaleString(locale, { timeZone, dateStyle: "short", timeStyle: "short" })
const inputValue = (iso: string, timeZone: string) => new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T")

const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

/** The feed look of one post. It only reads the draft; it never publishes. */
function Preview({ post, username, t }: { post: PostView; username: string; t: Awaited<ReturnType<typeof getT>>["t"] }) {
  const media = post.mediaUrls.map((url, item) => {
    const path = privatePostMediaPath(url)
    return path ? `/api/post-media?accountId=${post.accountId}&postId=${post.id}&item=${item}&file=${path.slice("post-media/".length)}` : url
  })
  const first = media[0]
  const caption = previewCaption(post)
  return (
    <article className="overflow-hidden rounded-xl border bg-card" aria-label={t.posts.previewTitle}>
      {post.type !== "text" && (
      <div className="relative grid h-44 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden bg-muted text-sm text-muted-foreground">
        {post.type === "carousel" ? (
          <CarouselPreview mediaUrls={media} />
        ) : first ? (
          <PostMedia url={first} video={post.type === "video" || post.type === "reel"} label={t.posts[`type_${post.type as "image"}`]} />
        ) : (
          t.posts.noMedia
        )}
        <span className="absolute top-2 right-2 rounded-pill bg-background/90 px-2 py-0.5 text-xs font-medium">
          {t.posts[`type_${post.type as "image"}`]}
          {post.type === "carousel" ? ` · ${fmt(t.posts.items, { n: post.mediaUrls.length })}` : ""}
        </span>
      </div>
      )}
      {caption && <p className="line-clamp-3 px-3 py-2 text-sm whitespace-pre-line">{caption}</p>}
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">{fmt(t.posts.previewDestination, { account: username })}</p>
    </article>
  )
}

async function Posts({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams
  const user = await requireUser()
  const db = await getDb()
  const { locale, t } = await getT()
  const accounts = await db.query<{ id: string; username: string; platform: string; scopes: string[] }>(
    `select id, username, platform, scopes from ig_accounts where user_id = $1 and platform <> 'whatsapp' order by created_at`,
    [user.id],
  )
  if (!accounts.length) return <EmptyState icon={ImageIcon} title={t.posts.title} description={t.posts.noAccounts} />
  const account = accounts.find((a) => a.id === p.a) ?? accounts[0]
  const view = p.v === "panel" ? "panel" : p.v === "calendar" ? "calendar" : "feed"
  const timeZone = user.timezone
  const month = /^\d{4}-\d{2}$/.test(p.m ?? "") ? (p.m as string) : zoneMonthKey(new Date(), timeZone)
  const status = (POST_STATUSES as readonly string[]).includes(p.s ?? "") ? (p.s as PostStatus) : null
  const orderBySchedule = status === "scheduled"
  const cursor = orderBySchedule && typeof p.cursor === "string" && p.cursor.length < 300 ? decodeCursor(p.cursor) : null
  const draftId = p.v === "panel" && status === "draft" && typeof p.d === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(p.d) ? p.d : null
  const draft = draftId ? await getPost(db, user.id, account.id, draftId) : null
  const { posts, next } = draftId
    ? { posts: draft?.status === "draft" ? [draft] : [], next: null }
    : view === "panel"
      ? await listPosts(db, user.id, account.id, { statuses: status ? [status] : undefined, limit: 50, orderBySchedule, cursor: cursor ?? undefined })
      : { posts: [], next: null }
  // a Page without the publishing permission is shown as such: nothing can be published or scheduled from it
  const noPermission = (account.platform === "facebook" && !canPublishToPage(account.scopes)) || (account.platform === "threads" && !canPublishToThreads(account.scopes))
  const threadsNoPermission = account.platform === "threads" && !canPublishToThreads(account.scopes)
  const [switches, enabledDestinations] = view === "panel" || view === "calendar" ? await Promise.all([
    getSwitches(db, account.id),
    db.query<{ id: string }>(
      `select a.id from ig_accounts a join account_switches s on s.ig_account_id = a.id
       where a.user_id = $1 and a.id <> $2 and a.platform <> 'whatsapp'
         and s.enabled and s.module in ('posts', 'publishing')
       group by a.id having count(*) = 2`,
      [user.id, account.id],
    ),
  ]) : [null, []]
  const swState = switches
    ? Object.fromEntries(SWITCH_MODULES.map((m) => [m, switches[m].enabled])) as typeof SWITCH_DEFAULT
    : SWITCH_DEFAULT
  const destinationIds = new Set(enabledDestinations.map((destination) => destination.id))
  const destinations = accounts.filter((a) => destinationIds.has(a.id)).map((a) => ({
    id: a.id,
    label: `${accountLabel(a.username, a.platform)} · ${accountChannel(a.platform)}`,
    platform: a.platform === "facebook" ? "facebook" : a.platform === "threads" ? "threads" : "instagram",
    username: a.username,
  }))
  const calendarPosts = view === "calendar"
    ? await db.query<{ id: string; type: string; caption: string; hashtags: string; scheduled_at: Date }>(
      `select id, type, caption, hashtags, scheduled_at from social_posts
       where user_id = $1 and ig_account_id = $2 and status = 'scheduled'
         and scheduled_at >= $3 and scheduled_at < $4
       order by scheduled_at, id limit 200`,
      [user.id, account.id, monthStartUtc(month, timeZone)!, monthStartUtc(nextMonth(month), timeZone)!],
    )
    : []
  // the owner's own history, not a generic benchmark, decides the suggested hours
  const suggested = view === "panel" || view === "calendar" ? await bestHours(db, user.id, account.id, timeZone) : []
  const siblingsOf = new Map(await Promise.all(posts.filter((p0) => p0.group_id).map(async (p0) => [p0.id, await listSiblings(db, user.id, p0)] as const)))
  const link = (s: PostStatus | null) => `/posts?a=${account.id}&v=panel${s ? `&s=${s}` : ""}`
  // the feed reads the account's own Meta media list; Threads has only the panel
  const canUpload = postUploadsEnabled()
  const drafts = view === "panel" ? posts.filter((post) => post.status === "draft").map((post) => post.id) : []
  const uploadedDrafts = new Set(drafts.length ? (await db.query<{ post_id: string }>(
    "select distinct post_id from post_uploads where user_id = $1 and account_id = $2 and post_id = any($3::uuid[])",
    [user.id, account.id, drafts],
  )).map((row) => row.post_id) : [])
  const feed = view === "feed" ? await loadFeed(db, user.id, account.id, p.after) : null
  const pill = (active: boolean) => cn("inline-flex min-h-11 items-center rounded-full border px-3 text-sm hover:bg-muted", active && "border-primary bg-primary text-primary-foreground hover:bg-primary-hover")
  return (
    <div className="grid gap-4">
      <div className="workspace-toolbar justify-between">
        <AccountPicker currentId={account.id} accounts={accounts.map((a) => ({
          id: a.id,
          label: accountLabel(a.username, a.platform),
          platform: accountChannel(a.platform),
          href: `/posts?a=${a.id}${view === "feed" ? "" : `&v=${view}`}`,
        }))} />
        <nav className="inline-flex w-fit rounded-full bg-muted p-1" aria-label={t.posts.title}>
          {(["feed", "panel", "calendar"] as const).map((v) => (
            <Link
              key={v}
              href={`/posts?a=${account.id}${v === "feed" ? "" : `&v=${v}`}`}
              aria-current={view === v ? "page" : undefined}
              className={cn("inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium", view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {v === "feed" ? t.posts.tabFeed : v === "panel" ? t.posts.tabPanel : t.posts.tabCalendar}
            </Link>
          ))}
        </nav>
      </div>
      {threadsNoPermission && (
        <Banner
          tone="warning"
          title={t.threads.gapPublish}
          action={
            <a href="/api/threads/connect" className="shrink-0 text-sm font-medium underline">
              {t.threads.reconnect}
            </a>
          }
        >
          {t.threads.title}
        </Banner>
      )}
      {account.platform === "facebook" && noPermission && (
        <Banner
          tone="warning"
          title={t.posts.noPublishPermission}
          action={
            <a href="/api/facebook/connect" className="shrink-0 text-sm font-medium underline">
              {t.posts.reconnectPage}
            </a>
          }
        >
          {t.posts.noPublishPermissionHint}
        </Banner>
      )}
      {view === "feed" && feed && (
        <>
          {!feed.ok ? (
            <Banner tone="warning" title={t.posts.feedError}>
              {feed.error === "account" ? t.posts.feedErrorAccount : feed.error}
            </Banner>
          ) : !feed.items.length ? (
            <EmptyState icon={ImageIcon} illustration="person" title={t.posts.tabFeed} description={t.posts.feedEmpty} />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {t.posts.feedHint}
                {t.posts.feedMetricsHint}
              </p>
              {feed.items.some((i) => i.metricsProblem === "permission") && (
                <Banner tone="warning" title={t.posts.feedMetricsPermission}>
                  <Link href={account.platform === "threads" ? "/api/threads/connect" : "/conectar"} className="underline">
                    {t.posts.feedReconnect}
                  </Link>
                </Banner>
              )}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-3">
                {feed.items.map((it) => (
                  <li key={it.id} className="grid min-w-0 content-start gap-2 rounded-xl border border-border bg-card p-1.5">
                    <div className="relative h-32 overflow-hidden rounded-lg bg-subtle/70 sm:h-40">
                      {it.thumbnail && <FeedPreview image={it.thumbnail} caption={it.caption} kind={t.posts[`feedKind_${it.kind}`]} />}
                      <span className="pointer-events-none absolute top-2 right-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium">{t.posts[`feedKind_${it.kind}`]}</span>
                    </div>
                    <div className="grid gap-1.5 px-1 pb-1">
                      <p className="line-clamp-2 text-sm font-medium">{it.caption || t.posts.feedNoCaption}</p>
                      <p className="text-xs text-muted-foreground">{new Date(it.timestamp).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>
                      {it.metrics && (
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                          {[
                            [EyeIcon, t.posts.feedViews, it.metrics.views],
                            [RadioIcon, t.posts.feedReach, it.metrics.reach],
                            [HeartIcon, t.posts.feedLikes, it.metrics.likes],
                            [MessageCircleIcon, t.posts.feedMetaComments, it.metrics.comments],
                            [BookmarkIcon, t.posts.feedSaves, it.metrics.saves],
                            [SendIcon, t.posts.feedShares, it.metrics.shares],
                          ]
                            .filter((m) => m[2] !== null)
                            .map(([Icon, label, n]) => {
                              const I = Icon as typeof EyeIcon
                              return (
                                <span key={label as string} className="inline-flex items-center gap-1 font-medium" title={label as string}>
                                  <I className="size-3.5" aria-hidden /> {(n as number).toLocaleString("pt-BR")}
                                </span>
                              )
                            })}
                          {it.metrics.avgWatchSeconds !== null && (
                            <span className="text-muted-foreground" title={t.posts.feedWatch}>
                              ⏱ {it.metrics.avgWatchSeconds}s
                            </span>
                          )}
                        </p>
                      )}
                      {it.metricsProblem === "unavailable" && it.metrics?.views == null && (
                        <p className="text-xs text-muted-foreground">{t.posts.feedMetricsUnavailable}</p>
                      )}
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                        <span className="inline-flex items-center gap-1" title={t.posts.feedComments}>
                          <MessageCircleIcon className="size-3.5" aria-hidden /> {it.stat.comments}
                        </span>
                        <span className="inline-flex items-center gap-1" title={t.posts.feedContacts}>
                          <UsersIcon className="size-3.5" aria-hidden /> {it.stat.contacts}
                        </span>
                        <span className="rounded-full bg-[#DDF3E8] px-2 py-0.5 font-medium text-[#0F5C38]" title={t.posts.feedLeadsHint}>
                          {fmt(t.posts.feedLeads, { n: it.stat.leads })}
                        </span>
                      </p>
                      {it.stat.automations.length > 0 && (
                        <p className="flex flex-wrap gap-1">
                          {it.stat.automations.map((n) => (
                            <span key={n} className="truncate rounded-full bg-[#E6EBFE] px-2 py-0.5 text-xs text-[#1F34B0]">
                              {n}
                            </span>
                          ))}
                        </p>
                      )}
                      {it.permalink && (
                        <a href={it.permalink} target="_blank" rel="noreferrer" className="text-xs underline">
                          {t.posts.viewOnInstagram}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {feed.after && (
                <Link href={`/posts?a=${account.id}&after=${encodeURIComponent(feed.after)}`} className="w-fit rounded-full bg-muted px-4 py-2 text-sm font-medium hover:bg-accent">
                  {t.posts.feedMore}
                </Link>
              )}
            </>
          )}
        </>
      )}
      {view === "calendar" && (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <PostComposer
              key={account.id}
              accountId={account.id}
              platform={account.platform}
              account={{ id: account.id, platform: account.platform, username: account.username, label: accountLabel(account.username, account.platform) }}
              destinations={destinations}
              timezone={timeZone}
              suggested={suggested}
              secondary
            />
          </div>
          <PostCalendar
            posts={calendarPosts.map((row) => ({ id: row.id, type: row.type, caption: row.caption, hashtags: row.hashtags, scheduledAt: row.scheduled_at }))}
            month={month}
            timezone={timeZone}
            locale={locale}
            accountId={account.id}
            labels={{
              title: t.posts.tabCalendar,
              hint: t.posts.calendarHint,
              empty: t.posts.calendarEmpty,
              prev: t.posts.calendarPrev,
              next: t.posts.calendarNext,
              today: t.posts.calendarToday,
              count: t.posts.calendarCount,
              more: t.posts.calendarMore,
              dragHint: t.posts.calendarDragHint,
              moveConfirm: t.posts.calendarMoveConfirm,
              move: t.posts.calendarMove,
              moved: t.posts.calendarMoved,
              cancel: t.posts.cancel,
            }}
          />
        </>
      )}
      {view === "panel" && (
        <>
      <Switches accountId={account.id} state={swState} isPage={account.platform === "facebook"} />
      <div className="grid gap-3">
        {canUpload && <UploadBatch key={account.id} accountId={account.id} platform={account.platform} username={account.username} />}
        <PostComposer
          key={account.id}
          accountId={account.id}
          platform={account.platform}
          account={{ id: account.id, platform: account.platform, username: account.username, label: accountLabel(account.username, account.platform) }}
          destinations={destinations}
          timezone={timeZone}
          suggested={suggested}
          secondary={canUpload}
        />
      </div>
      <nav className="flex flex-wrap gap-1" aria-label={t.posts.filterAll}>
        <Link href={link(null)} aria-current={!status ? "page" : undefined} className={pill(!status)}>
          {t.posts.filterAll}
        </Link>
        {POST_STATUSES.map((s) => (
          <Link key={s} href={link(s)} aria-current={status === s ? "page" : undefined} className={pill(status === s)}>
            {s === "scheduled" ? t.posts.scheduledFilter : t.posts[`status_${s}`]}
          </Link>
        ))}
      </nav>
      {draftId && <Link href={link("draft")} className={pill(false)}>{t.posts.batchAllDrafts}</Link>}
      <p className="text-sm text-muted-foreground">{t.posts.previewHint}</p>
      {!posts.length ? (
        <EmptyState icon={ImageIcon} illustration="person" title={t.posts.title} description={t.posts.empty} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{fmt(t.posts.total, { n: posts.length })}</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3">
            {posts.map((row) => ({ ...postView(row), reviewVersion: row.updated_at.getTime() })).map((post) => (
              <li key={post.id} id={`post-${post.id}`} className="grid min-w-0 scroll-mt-4 content-start gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={BADGE[post.status as PostStatus]} label={t.posts[`status_${post.status as PostStatus}`]} />
                  <span className="text-xs text-muted-foreground">{t.posts[`createdBy_${post.createdBy as "panel"}`]}</span>
                </div>
                <Preview post={post} username={account.username} t={t} />
                <div className="grid gap-0.5 text-xs text-muted-foreground">
                  {post.scheduledAt && post.status === "scheduled" && <p>{fmt(t.posts.scheduledFor, { date: when(post.scheduledAt, locale, timeZone) })}</p>}
                  {post.publishedAt && <p>{fmt(t.posts.publishedAt, { date: when(post.publishedAt, locale, timeZone) })}</p>}
                  {post.approvedBy && <p>{fmt(t.posts.approvedBy, { who: post.approvedBy === "panel" ? t.common.navPanel : post.approvedBy })}</p>}
                  {post.status === "failed" && post.error && <p className="text-destructive">{fmt(t.posts.failedWhy, { error: post.error })}</p>}
                  {post.status === "draft" && <p>{t.posts.approveHint}</p>}
                  {(siblingsOf.get(post.id) ?? []).length > 0 && (
                    <div className="grid gap-0.5">
                      <p className="font-medium">{t.posts.siblingsTitle}</p>
                      {(siblingsOf.get(post.id) ?? []).map((sb) => (
                        <p key={sb.postId}>
                          <Link href={`/posts?a=${sb.accountId}&v=panel`} className="underline">
                            @{sb.username} · {sb.platform === "facebook" ? "Facebook" : sb.platform === "threads" ? "Threads" : "Instagram"}
                          </Link>{" "}
                          {t.posts[`status_${sb.status}`]}
                          {sb.error ? ` · ${sb.error}` : ""}
                        </p>
                      ))}
                    </div>
                  )}
                  {post.permalink && (
                    <a href={post.permalink} target="_blank" rel="noreferrer" className="underline">
                      {t.posts.viewOnInstagram}
                    </a>
                  )}
                </div>
                {!noPermission && (post.status === "approved" || post.status === "failed") && post.approvedAt && <ScheduleForm accountId={account.id} postId={post.id} timezone={timeZone} />}
                {!noPermission && post.status === "scheduled" && post.scheduledAt && post.approvedAt && (
                  <ScheduleForm accountId={account.id} postId={post.id} timezone={timeZone} scheduledFor={inputValue(post.scheduledAt, timeZone)} />
                )}
                {uploadedDrafts.has(post.id) && <UploadedDraftEditor accountId={account.id} post={post} platform={account.platform} />}
                <div className="flex flex-wrap gap-2">
                  {post.status !== "published" && post.status === "draft" && <ApproveButton accountId={account.id} postId={post.id} reviewVersion={post.reviewVersion} />}
                  {post.status !== "published" && !noPermission && (post.status === "approved" || post.status === "failed" || post.status === "scheduled") && post.approvedAt && <PublishButton accountId={account.id} postId={post.id} />}
                  {post.status !== "published" && post.status === "scheduled" && <CancelScheduleButton accountId={account.id} postId={post.id} />}
                  <PostComposer
                    key={`dup-${post.id}`}
                    accountId={account.id}
                    platform={account.platform}
                    account={{ id: account.id, platform: account.platform, username: account.username, label: accountLabel(account.username, account.platform) }}
                    destinations={destinations}
                    timezone={timeZone}
                    suggested={suggested}
                    duplicate
                    initial={{ postId: post.id, type: post.type, mediaUrls: post.mediaUrls, caption: post.caption, hashtags: post.hashtags, firstComment: post.firstComment ?? "" }}
                  />
                  {post.status !== "published" && <DeleteButton accountId={account.id} postId={post.id} />}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {orderBySchedule && (cursor || next) && (
        <div className="flex flex-wrap gap-2">
          {cursor && <Link href={link("scheduled")} className={pill(false)}>{t.posts.scheduleFirstPage}</Link>}
          {next && <Link href={`${link("scheduled")}&cursor=${encodeURIComponent(next)}`} className={pill(false)}>{t.posts.scheduleNextPage}</Link>}
        </div>
      )}
        </>
      )}
    </div>
  )
}

export default async function PostsPage({ searchParams }: PageProps<"/[lang]/posts">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.posts.title} description={t.posts.description} />
      <Suspense fallback={<Skeleton className="h-64 bg-muted" />}>
        <Posts searchParams={searchParams as Promise<Params>} />
      </Suspense>
    </Page>
  )
}
