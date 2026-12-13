import Link from "next/link"
import { Suspense } from "react"
import {
  ArrowRightIcon,
  ImageIcon,
  InboxIcon,
  LinkIcon,
  MessageSquareIcon,
  MousePointerClickIcon,
  PaletteIcon,
  SendIcon,
  WorkflowIcon,
} from "lucide-react"
import { Banner } from "@/components/mc/feedback"
import { ActionTile, HomeHero, MetricTile, WeekChart } from "@/components/mc/home"
import { OpsPanel } from "@/components/mc/ops"
import { Page } from "@/components/mc/page-header"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { weekBars } from "@/lib/home-week"
import { daysLeft, num } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { rich } from "@/lib/i18n/rich"
import { getT, pageTitle } from "@/server/i18n"
import { funnel, homeSummary, homeWeek, listAccounts, unreadTotal } from "@/server/queries"
import { requireUser } from "@/server/session"

export const generateMetadata = pageTitle((t) => t.home.title)

async function Overview() {
  const [user, { locale, t: all }] = await Promise.all([requireUser(), getT()])
  const [summary, accounts, activity, unread, week] = await Promise.all([
    homeSummary(user.id), listAccounts(user.id), funnel(user.id), unreadTotal(user.id), homeWeek(user.id),
  ])
  const t = all.home
  const firstName = user.name?.trim().split(/\s+/)[0] || accounts[0]?.username || user.email.split("@")[0]
  const attention = accounts.filter((account) => account.status !== "ok" || daysLeft(account.token_expires_at) <= 7).length
  const metric = (count: number) => num(count, locale)
  const steps = [
    { done: summary.accounts > 0, title: t.stepInstagram, text: t.stepInstagramText, href: "/conectar", action: t.connect },
    { done: summary.automations > 0, title: t.stepFirst, text: t.stepFirstText, href: "/automations/plantillas", action: t.stepFirstCta },
    { done: summary.live > 0, title: t.activateAutomation, text: t.stepLiveText, href: "/automations", action: t.stepLiveCta },
    { done: summary.comments > 0, title: t.stepComment, text: t.stepCommentText },
    { done: summary.humanReplies > 0, title: t.stepInbox, text: t.stepInboxText, href: "/inbox", action: t.stepInboxCta },
  ]
  const done = steps.filter((step) => step.done).length
  const next = steps.find((step) => !step.done)
  const progressLabel = fmt(done === steps.length ? t.stepsAllDone : t.stepsProgress, { done: metric(done), total: metric(steps.length) })
  const shortcuts = [
    { href: "/inbox", title: all.common.navInbox, text: t.tileInboxText, icon: InboxIcon, count: unread },
    { href: "/posts", title: all.common.navPosts, text: t.tilePostsText, icon: ImageIcon },
    { href: "/estudio", title: all.common.navStudio, text: t.tileStudioText, icon: PaletteIcon },
    { href: "/automations", title: all.common.navAutomations, text: t.tileAutomationsText, icon: WorkflowIcon },
  ]
  const stats = [
    { label: t.statTriggered, count: activity.triggered, icon: MessageSquareIcon },
    { label: t.statDmSent, count: activity.dm_sent, icon: SendIcon },
    { label: t.statOpened, count: activity.opened, icon: MousePointerClickIcon },
    { label: t.statLinkSent, count: activity.link_sent, icon: LinkIcon },
  ]
  const busiest = Math.max(1, ...stats.map((stat) => stat.count ?? 0))
  const lead = summary.accounts === 0
    ? { href: "/conectar", label: t.connect }
    : { href: "/estudio", label: t.createPiece }

  return (
    <>
      <HomeHero
        title={rich(fmt(t.hello, { name: firstName }), { name: (name) => <span className="text-link">{name}</span> })}
        channels={
          <Link href="/conectar" className="inline-flex min-h-11 items-center gap-1.5 hover:text-foreground hover:underline">
            {fmt(summary.accounts === 1 ? t.channelsOne : t.channelsOther, { n: metric(summary.accounts) })}
          </Link>
        }
        contacts={
          <Link href="/contacts" className="inline-flex min-h-11 items-center gap-1.5 hover:text-foreground hover:underline">
            {fmt(summary.contacts === 1 ? t.contactsOne : t.contactsOther, { n: metric(summary.contacts) })}
          </Link>
        }
        primary={
          <Link href={lead.href} className={buttonVariants({ size: "lg" })}>
            {lead.label}
            <ArrowRightIcon aria-hidden />
          </Link>
        }
        secondary={
          // The first missing step when there is no account is "connect", which is
          // already the primary button. Repeating the same label twice looks broken.
          next?.href && next.href !== lead.href ? (
            <Link href={next.href} className={buttonVariants({ variant: "outline", size: "lg" })}>
              {next.action}
            </Link>
          ) : (
            <Link href="/painel" className={buttonVariants({ variant: "outline", size: "lg" })}>
              {t.openDashboard}
            </Link>
          )
        }
      />

      {attention > 0 && (
        <Banner
          tone="warning"
          title={fmt(attention === 1 ? t.accountAttentionOne : t.accountAttentionMany, { n: metric(attention) })}
          action={<Link href="/conectar" className={buttonVariants({ variant: "outline" })}>{t.review}</Link>}
        />
      )}

      <section aria-labelledby="week-summary" className="grid min-w-0 gap-3">
        <h2 id="week-summary" className="text-[1.1875rem] font-bold tracking-tight">{t.weekTitle}</h2>
        <div className="workspace-surface grid grid-cols-2 gap-px overflow-hidden bg-border/80 lg:grid-cols-4">
          {stats.map(({ label, count, icon }) => (
            <MetricTile
              key={label}
              icon={icon}
              label={label}
              value={metric(count ?? 0)}
              share={Math.round(((count ?? 0) / busiest) * 100)}
            />
          ))}
        </div>
      </section>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)] xl:gap-6">
        <OpsPanel
          id="home-week"
          title={t.dailyEvents}
          action={
            <Link href="/painel" className="inline-flex min-h-11 items-center text-sm font-medium text-link hover:underline">
              {t.openDashboard}
            </Link>
          }
        >
          <WeekChart
            bars={weekBars(week)}
            locale={locale}
            dayLabel={t.today}
            eventsLabel={t.events}
            empty={t.weekEmpty}
            caption={t.weekTitle}
          />
        </OpsPanel>
        <nav aria-label={t.shortcuts} className="workspace-surface grid gap-0.5 p-2.5 sm:grid-cols-2 lg:grid-cols-1">
          <h2 className="px-2.5 pt-2 pb-1 text-base font-bold sm:col-span-2 lg:col-span-1">{t.shortcuts}</h2>
          {shortcuts.map(({ href, title, text, icon, count }) => (
            <ActionTile
              key={href}
              href={href}
              icon={icon}
              title={title}
              text={text}
              badge={
                count ? (
                  <span className="rounded-pill bg-brand-subtle px-2 py-0.5 text-[0.6875rem] leading-normal font-semibold text-on-brand-subtle tabular-nums">
                    {metric(count)}
                    <span className="sr-only">{all.common.unreadSr}</span>
                  </span>
                ) : undefined
              }
            />
          ))}
        </nav>
      </div>

      {next && (
        <OpsPanel id="home-next" title={t.stepsTitle} meta={<span className="flex flex-wrap items-center gap-2">
          <progress value={done} max={steps.length} aria-label={t.progress} className="h-2 w-20 appearance-none overflow-hidden rounded-full bg-subtle accent-brand [&::-moz-progress-bar]:bg-brand [&::-webkit-progress-bar]:bg-subtle [&::-webkit-progress-value]:bg-brand" />
          {progressLabel}
        </span>}>
          <ol className="grid">
            {steps.map((step, index) => step.done ? null : (
              <li
                key={step.title}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 border-b border-border py-2.5 first:pt-0 last:border-0 last:pb-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-border text-xs font-semibold text-muted-foreground tabular-nums">
                  {index + 1}
                </span>
                <div className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-medium">{step.title}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{step.text}</span>
                </div>
                {step.href && (
                  <Link
                    href={step.href}
                    className="col-start-2 inline-flex min-h-9 w-fit items-center gap-1 rounded-pill px-2 text-xs font-semibold text-link hover:bg-brand-subtle/60 sm:col-start-3 sm:row-start-1 sm:self-center"
                  >
                    {step.action}
                    <ArrowRightIcon className="size-3.5" aria-hidden />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </OpsPanel>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border">
        <Link href="/automations/plantillas" className="inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">{t.allTemplates}</Link>
        <Link href="/automations/new" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground hover:underline">{t.fromScratch}</Link>
      </div>
    </>
  )
}

export default function HomePage() {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-64 bg-muted/60" />}>
        <Overview />
      </Suspense>
    </Page>
  )
}
