import Link from "next/link"
import { Suspense, type ReactNode } from "react"
import { ArrowRightIcon, AtSignIcon, CheckIcon, ChevronDownIcon, ExternalLinkIcon } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ChannelBadge, FacebookGlyph, GoogleBusinessGlyph, InstagramGlyph, LinkedInGlyph, WhatsAppGlyph } from "@/components/mc/channel-icons"
import { AccountDirectory } from "@/components/mc/account-picker"
import { Banner } from "@/components/mc/feedback"
import { Page, PageHeader } from "@/components/mc/page-header"
import { OpsPanel, OpsSection } from "@/components/mc/ops"
import { StatusBadge } from "@/components/mc/status-badge"
import { daysLeft, num } from "@/lib/format"
import { accountLabel } from "@/lib/account-label"
import { cn } from "@/lib/utils"
import type { Messages } from "@/lib/i18n"
import { fmt } from "@/lib/i18n/locale"
import { rich } from "@/lib/i18n/rich"
import { getT, pageTitle } from "@/server/i18n"
import { fbApp, getSetting, igApp, secrets } from "@/server/config"
import { FB_SCOPES, FB_WEBHOOK_FIELDS } from "@/server/facebook"
import { env } from "@/server/env"
import { homeSummary, listAccounts, type AccountRow } from "@/server/queries"
import { requireUser } from "@/server/session"
import { CopyChip, CopyField, FbAppForm, IgAppForm } from "./conectar-client"
import { ConnectButton } from "./connect-dialog"
import { ConnectSuccess } from "./connect-success"
import { ResubscribeButton } from "./resubscribe-button"
import { WhatsAppCard } from "./whatsapp-card"
import { ThreadsCard } from "./threads-card"
import { LinkedInCard } from "./linkedin-card"
import { GmbCard } from "./gmb-card"
import { listIntegrationAccounts } from "@/server/integrations"
import { AccountAgentSelect } from "../atendente/agents"
import { listAgents } from "@/server/ai/agents"
import { getDb } from "@/server/db"

export const generateMetadata = pageTitle((t) => t.conectar.title)

type T = Messages["conectar"]

const errors = (t: T, f: Messages["facebook"], th: Messages["threads"], li: Messages["linkedin"], gb: Messages["gmb"]): Record<string, string> => ({
  thconfig: th.errConfig,
  thdenied: th.errDenied,
  thexchange: th.errExchange,
  thtaken: th.errTaken,
  liconfig: li.errConfig,
  lidenied: li.errDenied,
  listate: li.errState,
  liexchange: li.errExchange,
  litaken: li.errTaken,
  gbconfig: gb.errConfig,
  gbdenied: gb.errDenied,
  gbstate: gb.errState,
  gbexchange: gb.errExchange,
  gbtaken: gb.errTaken,
  gbnolocations: gb.errNoLocations,
  denied: t.errDenied,
  state: t.errState,
  exchange: t.errExchange,
  noigpage: t.errNoIgPage,
  iglookup: t.errIgLookup,
  config: t.errConfig,
  fbconfig: f.errConfig,
  fbdenied: f.errDenied,
  fbexchange: f.errExchange,
  fbnopages: f.errNoPages,
  fbsubscribe: f.errSubscribe,
})

/** Bold words inside a translated sentence. */
const b = (text: string) => rich(text, { b: (c) => <strong>{c}</strong> })

const META_APPS = "https://developers.facebook.com/apps/"

async function Banners({ searchParams }: { searchParams: PageProps<"/[lang]/conectar">["searchParams"] }) {
  const [sp, { t: all }] = await Promise.all([searchParams, getT()])
  const t = all.conectar
  if (sp.connected === "threads") {
    return (
      <Banner tone="success" title={all.threads.connectedTitle}>
        {all.threads.connectedText}
      </Banner>
    )
  }
  if (sp.connected === "linkedin") {
    return (
      <Banner tone="success" title={all.linkedin.connectedTitle}>
        {all.linkedin.connectedText}
      </Banner>
    )
  }
  if (sp.connected === "gmb") {
    return (
      <Banner tone="success" title={all.gmb.connectedTitle}>
        {all.gmb.connectedText}
      </Banner>
    )
  }
  if (sp.connected) {
    const user = await requireUser()
    const accounts = await listAccounts(user.id)
    const platform = sp.connected === "facebook" ? "facebook" : "instagram"
    return (
      <ConnectSuccess
        platform={platform}
        accounts={accounts.filter((account) => account.platform === platform)}
        timezone={user.timezone}
        all={all}
      />
    )
  }
  const err = typeof sp.error === "string" ? errors(t, all.facebook, all.threads, all.linkedin, all.gmb)[sp.error] : undefined
  if (err) {
    // Threads: say which step failed and what Meta answered (never a token: it is cleaned before it reaches the URL)
    const providerError = sp.error === "thexchange" || sp.error === "liexchange" || sp.error === "gbexchange"
    const detail = providerError && typeof sp.detail === "string" ? sp.detail.slice(0, 220) : ""
    // Meta often fails the token swap with "requires threads_basic / app review / Threads testers":
    // that is a permission problem, not a wrong secret, so it gets its own instruction.
    const permission = /requires the threads_|app review|Threads testers/i.test(detail)
    let step: string | undefined
    if (sp.error === "thexchange" && typeof sp.step === "string") {
      step = permission ? all.threads.stepPermission : ({ code: all.threads.stepCode, long_token: all.threads.stepLong, profile: all.threads.stepProfile } as Record<string, string>)[sp.step]
    } else if (sp.error === "liexchange" && typeof sp.step === "string") {
      step = sp.step === "code" ? all.linkedin.stepCode : all.linkedin.stepProfile
    } else if (sp.error === "gbexchange" && typeof sp.step === "string") {
      step = sp.step === "code" ? all.gmb.stepCode : all.gmb.stepLocations
    }
    const detailLabel = sp.error === "liexchange" ? all.linkedin.detailLabel : sp.error === "gbexchange" ? all.gmb.detailLabel : all.threads.metaSaid
    return (
      <Banner tone="danger" title={t.failedTitle}>
        {err}
        {step && <span className="mt-1 block text-sm">{step}</span>}
        {detail && <span className="mt-1 block text-xs text-muted-foreground">{detailLabel}: {detail}</span>}
      </Banner>
    )
  }
  if (sp.bienvenida) {
    return (
      <Banner tone="success" title={t.readyTitle}>
        {t.readyText}
      </Banner>
    )
  }
  return null
}

type Platform = AccountRow["platform"] | "linkedin" | "gmb"
type ConnectionParams = Awaited<PageProps<"/[lang]/conectar">["searchParams"]>

const NETWORKS = [
  { id: "instagram", label: "Instagram", icon: InstagramGlyph },
  { id: "facebook", label: "Facebook", icon: FacebookGlyph },
  { id: "whatsapp", label: "WhatsApp", icon: WhatsAppGlyph },
  { id: "threads", label: "Threads", icon: AtSignIcon },
  { id: "linkedin", label: "LinkedIn", icon: LinkedInGlyph },
  { id: "gmb", label: "Google Meu Negócio", icon: GoogleBusinessGlyph },
] as const

function selectedNetwork(params: ConnectionParams): Platform {
  const network = NETWORKS.find(({ id }) => id === params.canal)
  if (network) return network.id
  const error = typeof params.error === "string" ? params.error : ""
  if (params.threadsAccount || params.connected === "threads" || error.startsWith("th")) return "threads"
  if (params.connected === "facebook" || (error.startsWith("fb") && error !== "fbsubscribe")) return "facebook"
  if (params.connected === "linkedin" || error.startsWith("li")) return "linkedin"
  if (params.connected === "gmb" || error.startsWith("gb")) return "gmb"
  return "instagram"
}

function statusOf(account: AccountRow, t: T) {
  if (account.status === "disconnected") return <StatusBadge status="draft" label={t.notConnected} />
  if (account.status === "expired") return <StatusBadge status="error" label={t.statusExpired} />
  if (account.status === "missing_perms") return <StatusBadge status="stopped" label={t.statusMissing} />
  if (!account.webhooks_subscribed) return <StatusBadge status="stopped" label={t.webhooksOff} />
  return <StatusBadge status="live" label={t.statusConnected} />
}

function AccountList({ accounts, t, reconnectHref, agents }: {
  accounts: AccountRow[]
  t: T
  reconnectHref: string
  agents: { id: string; name: string }[]
}) {
  const healthy = (account: AccountRow) => account.status === "ok" && account.webhooks_subscribed
  const ordered = [...accounts.filter((account) => !healthy(account)), ...accounts.filter(healthy)]

  return (
    <AccountDirectory
      alwaysSearch={accounts.length > 1}
      accounts={ordered.map((account) => {
        const label = accountLabel(account.username, account.platform)
        const notifications = account.webhooks_subscribed ? t.webhooksOn : t.webhooksOff
        const access = account.status !== "ok"
          ? t.reconnectToReply
          : account.platform === "instagram"
            ? fmt(t.renews, { n: daysLeft(account.token_expires_at) })
            : null
        return {
          id: account.id,
          label,
          content: (
            <details className="group rounded-lg border border-border open:border-brand/30 open:bg-brand-subtle/20">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-3 [&::-webkit-details-marker]:hidden">
                <Avatar size="sm">
                  {account.profile_pic_url && <AvatarImage src={account.profile_pic_url} alt="" />}
                  <AvatarFallback>{account.username.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 text-sm font-semibold wrap-anywhere">{label}</span>
                  {statusOf(account, t)}
                </span>
                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform" aria-hidden />
              </summary>
              <div className="grid gap-2 border-t border-border px-3 py-3 sm:pl-12">
                <p className="text-xs text-muted-foreground">
                  {[access, notifications].filter(Boolean).join(" · ")}
                </p>
                <AccountAgentSelect accountId={account.id} agentId={account.ai_agent_id} agents={agents} />
                <div className="flex flex-wrap gap-2">
                  <a href={reconnectHref} className={cn(buttonVariants({ size: "sm", variant: account.status === "ok" ? "outline" : "default" }), "min-h-11")}>
                    {t.reconnect}
                  </a>
                  <ResubscribeButton accountId={account.id} username={account.username} />
                </div>
              </div>
            </details>
          ),
        }
      })}
    />
  )
}

async function MetaChannel({ platform, accounts, userId, all }: {
  platform: "instagram" | "facebook"
  accounts: AccountRow[]
  userId: string
  all: Messages
}) {
  const instagram = platform === "instagram"
  const t = all.conectar
  const f = all.facebook
  const [app, agents] = await Promise.all([
    (instagram ? igApp() : fbApp()).catch(() => null),
    accounts.length ? getDb().then((db) => listAgents(db, userId)) : [],
  ])
  const name = instagram ? "Instagram" : "Facebook"
  const guide = instagram ? "guia" : "facebook"
  const href = instagram ? "/api/instagram/connect" : "/api/facebook/connect"
  const connect = instagram
    ? (accounts.length ? t.connectAnother : t.connectInstagram)
    : (accounts.length ? f.connectMore : f.connect)

  return (
    <OpsPanel
      id={platform === "facebook" ? "facebook-accounts" : "instagram"}
      title={name}
      meta={<ChannelBadge channel={platform} className="size-6 rounded" />}
      action={
        app ? (
          <ConnectButton
            platform={platform}
            href={href}
            label={connect}
            guideHref={`/conectar?canal=${platform}&setup=${platform}#${guide}`}
          />
        ) : (
          <Link href={`/conectar?canal=${platform}&setup=${platform}#${guide}`} prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-9")}>
            {instagram ? t.instagramSetup : t.facebookSetup}
          </Link>
        )
      }
      className="min-w-0"
    >
      <div className="grid content-start gap-3.5">
      <p className="text-sm leading-relaxed text-muted-foreground">{instagram ? t.igText : f.cardText}</p>
      {accounts.length ? (
        <AccountList accounts={accounts} t={t} reconnectHref={href} agents={agents} />
      ) : (
        <p className="rounded-lg border border-dashed border-border bg-subtle/40 px-4 py-5 text-sm text-muted-foreground">
          {t.emptyDirectory}
        </p>
      )}
      </div>
    </OpsPanel>
  )
}

async function Channels({ searchParams }: { searchParams: PageProps<"/[lang]/conectar">["searchParams"] }) {
  const user = await requireUser()
  const [accounts, integrations, { locale, t: all }, params] = await Promise.all([
    listAccounts(user.id),
    getDb().then((db) => listIntegrationAccounts(db, user.id)),
    getT(),
    searchParams,
  ])
  const t = all.conectar
  const active = selectedNetwork(params)
  return (
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label={t.channels} className="grid min-w-0 grid-cols-2 gap-1 rounded-xl border border-border bg-card p-1.5 lg:grid-cols-1">
        {NETWORKS.map(({ id, label, icon: Icon }) => {
          const count = id === "linkedin" || id === "gmb"
            ? integrations.filter((account) => account.provider === id).length
            : accounts.filter((account) => account.platform === id && account.status !== "disconnected").length
          return (
            <Link
              key={id}
              href={`/conectar?canal=${id}`}
              prefetch={false}
              scroll={false}
              aria-current={active === id ? "page" : undefined}
              className="flex min-h-14 min-w-0 items-center gap-2 rounded-lg px-2 text-foreground hover:bg-muted aria-[current=page]:bg-brand-subtle aria-[current=page]:text-link focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-3 motion-safe:transition-colors"
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-semibold wrap-anywhere">{label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {count ? fmt(count === 1 ? t.directoryCountOne : t.directoryCountMany, { n: num(count, locale) }) : t.notConnected}
                </span>
              </span>
            </Link>
          )
        })}
      </nav>
      <div className="min-w-0">
        {active === "linkedin" ? (
          <LinkedInCard origin={env.publicUrl()} />
        ) : active === "gmb" ? (
          <GmbCard origin={env.publicUrl()} />
        ) : active === "whatsapp" ? (
          <WhatsAppCard origin={env.publicUrl()} />
        ) : active === "threads" ? (
          <ThreadsCard origin={env.publicUrl()} searchParams={searchParams} />
        ) : (
          <MetaChannel key={active} platform={active} accounts={accounts.filter((account) => account.platform === active)} userId={user.id} all={all} />
        )}
      </div>
    </div>
  )
}

type Step = {
  title: string
  time: string
  done: boolean
  body: ReactNode
  /** A step Plugchat cannot detect: you read it and do it, and the next one opens at the same time. */
  manual?: boolean
}

function StepCard({ n, step, current, open, t }: { n: number; step: Step; current: boolean; open: boolean; t: T }) {
  return (
    <li>
      <details
        open={open}
        className={cn(
          "group rounded-lg border border-border bg-card",
          current && "ring-2 ring-brand/50",
        )}
      >
        <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold",
              step.done ? "bg-success text-white" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
            aria-hidden
          >
            {step.done ? <CheckIcon className="size-4" /> : n}
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-semibold">
              <span className="sr-only">{fmt(t.stepSr, { n })}</span>
              {step.title}
            </span>
            <span className="text-xs text-muted-foreground">
              {step.done ? t.stepDone : current ? fmt(t.stepCurrent, { time: step.time }) : step.time}
            </span>
          </span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-4 border-t border-border px-4 py-4 text-sm sm:px-5 sm:pl-16">{step.body}</div>
      </details>
    </li>
  )
}

function Where({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-subtle px-3 py-2 text-xs text-muted-foreground">{children}</p>
}

function List({ children }: { children: ReactNode }) {
  return <ol className="grid list-decimal gap-2 pl-5 marker:font-semibold marker:text-muted-foreground">{children}</ol>
}

async function Guide() {
  const user = await requireUser()
  const [app, verified, accounts, summary, verifyToken] = await Promise.all([
    igApp().catch(() => null),
    getSetting("webhook_verified_at"),
    listAccounts(user.id),
    homeSummary(user.id),
    secrets.webhookVerify(),
  ])
  const t = (await getT()).t.conectar
  const minutes = (n: number) => (n === 1 ? t.min1 : fmt(t.minN, { n }))
  const url = env.publicUrl()
  const isPublic = url.startsWith("https://")
  const connected = accounts.some((a) => a.platform === "instagram")
  const tested = summary.comments > 0

  const steps: Step[] = [
    {
      title: t.s1,
      time: minutes(2),
      manual: true,
      done: connected || !!app,
      body: (
        <List>
          <li>{b(t.s1a)}</li>
          <li>{b(t.s1b)}</li>
          <li>{t.s1c}</li>
        </List>
      ),
    },
    {
      title: t.s2,
      time: minutes(3),
      manual: true,
      done: !!app,
      body: (
        <>
          <p className="text-muted-foreground">{t.s2Intro}</p>
          <List>
            <li>{b(t.s2a)}</li>
            <li>{b(t.s2b)}</li>
            <li>{t.s2c}</li>
          </List>
          <a href={META_APPS} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
            {t.openMeta} <ExternalLinkIcon aria-hidden />
          </a>
        </>
      ),
    },
    {
      title: t.s3,
      time: minutes(1),
      done: !!app,
      body:
        app?.source === "env" ? (
          <p className="text-muted-foreground">{t.s3Env}</p>
        ) : (
          <>
            <Where>{t.s3Where}</Where>
            <p className="text-muted-foreground">{b(t.s3Text)}</p>
            <IgAppForm savedId={app?.appId} savedConfigId={app?.configId} />
          </>
        ),
    },
    {
      title: t.s4,
      time: minutes(2),
      done: !!verified,
      body: (
        <>
          <p className="text-muted-foreground">{t.s4Intro}</p>
          <Where>{t.s4Where}</Where>
          <CopyField label={t.callbackUrl} value={`${url}/webhook`} />
          <CopyField label={t.verifyToken} value={verifyToken} secret />
          <List>
            <li>{b(t.s4a)}</li>
            <li>
              {t.s4b} <CopyChip value="comments" /> <CopyChip value="messages" /> <CopyChip value="messaging_postbacks" />
            </li>
          </List>
          {verified ? (
            <p className="flex items-center gap-1.5 text-success">
              <CheckIcon className="size-4" aria-hidden /> {t.s4Verified}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{t.s4Pending}</p>
          )}
        </>
      ),
    },
    {
      title: t.s5,
      time: minutes(2),
      done: connected,
      body: (
        <>
          <Where>{t.s5Where}</Where>
          <CopyField
            label={t.redirectUri}
            value={`${url}/api/instagram/callback`}
            hint={t.redirectHint}
          />
          <p className="text-muted-foreground">{t.s5Text}</p>
          {app ? (
            <a href="/api/instagram/connect" className={cn(buttonVariants(), "w-fit")}>
              {connected ? t.connectAnother : t.connectInstagram}
            </a>
          ) : (
            <p className="text-xs text-muted-foreground">{t.s5NoApp}</p>
          )}
          <details className="rounded-md border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t.s5Token}</summary>
            <div className="mt-2 grid gap-2 text-muted-foreground">
              <p>{t.s5TokenText}</p>
            </div>
          </details>
        </>
      ),
    },
    {
      title: t.s6,
      time: minutes(3),
      done: tested,
      body: (
        <>
          <p className="text-muted-foreground">{t.s6Intro}</p>
          <Where>{t.s6Where}</Where>
          <CopyField label={t.privacyUrl} value={`${url}/privacy`} />
          <CopyField label={t.deletionUrl} value={`${url}/data-deletion`} />
          <List>
            <li>{t.s6a}</li>
            <li>{b(t.s6b)}</li>
          </List>
          <p className="text-xs text-muted-foreground">{t.s6Note}</p>
        </>
      ),
    },
    {
      title: t.s7,
      time: minutes(3),
      done: tested,
      body: (
        <>
          <List>
            <li>{t.s7a}</li>
            <li>{t.s7b}</li>
            <li>{t.s7c}</li>
          </List>
          <p className="text-xs text-muted-foreground">{t.s7Note}</p>
          <Link href="/automations/plantillas?bienvenida=1" className={cn(buttonVariants(), "w-fit")}>
            {t.chooseTemplate} <ArrowRightIcon aria-hidden />
          </Link>
        </>
      ),
    },
  ]
  const currentIndex = steps.findIndex((s) => !s.done)
  const done = steps.filter((s) => s.done).length

  return (
    <OpsSection
      id="guia-instagram"
      title={connected ? t.guideDone : t.guideTitle}
      meta={currentIndex === -1 ? t.allDone : fmt(t.progress, { done, total: steps.length })}
      action={
        <a href={META_APPS} target="_blank" rel="noreferrer" className="text-xs font-medium text-link hover:underline">
          {t.myApps}
        </a>
      }
      className="gap-4"
    >
      {!isPublic && (
        <Banner tone="warning" title={t.publicTitle}>
          {fmt(t.publicText, { url })}
        </Banner>
      )}
      <ol className="grid gap-3">
        {steps.map((s, i) => (
          <StepCard
            key={s.title}
            n={i + 1}
            step={s}
            current={i === currentIndex}
            t={t}
            // manual steps open together with the first one Plugchat does detect
            open={currentIndex !== -1 && i >= currentIndex && steps.slice(currentIndex, i).every((p) => p.manual)}
          />
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t.metaChanges}</p>
    </OpsSection>
  )
}

async function FacebookGuide() {
  const user = await requireUser()
  const [app, accounts, verifyToken, { t: all }] = await Promise.all([
    fbApp().catch(() => null),
    listAccounts(user.id),
    secrets.webhookVerify(),
    getT(),
  ])
  const t = all.conectar
  const f = all.facebook
  const minutes = (n: number) => (n === 1 ? t.min1 : fmt(t.minN, { n }))
  const url = env.publicUrl()
  const connected = accounts.some((a) => a.platform === "facebook")
  const steps: Step[] = [
    {
      title: f.f1,
      time: minutes(3),
      manual: true,
      done: !!app || connected,
      body: (
        <>
          <List>
            <li>{b(f.f1a)}</li>
            <li>{b(f.f1b)}</li>
            <li>
              {f.f1c}{" "}
              {FB_SCOPES.map((s) => (
                <CopyChip key={s} value={s} />
              ))}
            </li>
          </List>
          <a href={META_APPS} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
            {t.openMeta} <ExternalLinkIcon aria-hidden />
          </a>
        </>
      ),
    },
    {
      title: f.f2,
      time: minutes(1),
      done: !!app,
      body:
        app?.source === "env" ? (
          <p className="text-muted-foreground">{f.f2Env}</p>
        ) : (
          <>
            <Where>{f.f2Where}</Where>
            <FbAppForm savedId={app?.appId} savedConfigId={app?.configId} />
          </>
        ),
    },
    {
      title: f.f3,
      time: minutes(2),
      manual: true,
      done: connected,
      body: (
        <>
          <Where>{f.f3Where}</Where>
          <p className="text-muted-foreground">{f.f3a}</p>
          <CopyField label={t.callbackUrl} value={`${url}/webhook`} />
          <CopyField label={t.verifyToken} value={verifyToken} secret />
          <p>
            {f.f3b}{" "}
            {FB_WEBHOOK_FIELDS.map((s) => (
              <CopyChip key={s} value={s} />
            ))}
          </p>
        </>
      ),
    },
    {
      title: f.f4,
      time: minutes(1),
      manual: true,
      done: connected,
      body: (
        <>
          <Where>{f.f4Where}</Where>
          <CopyField label={t.redirectUri} value={`${url}/api/facebook/callback`} hint={t.redirectHint} />
        </>
      ),
    },
    {
      title: f.f5,
      time: minutes(2),
      done: connected,
      body: (
        <>
          <p className="text-muted-foreground">{f.f5Text}</p>
          {app ? (
            <a href="/api/facebook/connect" className={cn(buttonVariants(), "w-fit")}>
              {connected ? f.connectMore : f.connect}
            </a>
          ) : (
            <p className="text-xs text-muted-foreground">{f.f5NoApp}</p>
          )}
          <p className="text-xs text-muted-foreground">{f.testNote}</p>
          <p className="text-xs text-muted-foreground">{f.followNote}</p>
        </>
      ),
    },
  ]
  const currentIndex = steps.findIndex((s) => !s.done)
  return (
    <OpsSection
      id="guia-facebook"
      title={f.guideTitle}
      meta={<ChannelBadge channel="facebook" className="size-4 rounded" />}
      className="gap-4"
    >
      <p className="text-sm text-muted-foreground">{f.guideIntro}</p>
      <ol className="grid gap-3">
        {steps.map((s, i) => (
          <StepCard
            key={s.title}
            n={i + 1}
            step={s}
            current={i === currentIndex}
            t={t}
            open={currentIndex !== -1 && i >= currentIndex && steps.slice(currentIndex, i).every((p) => p.manual)}
          />
        ))}
      </ol>
    </OpsSection>
  )
}

async function NetworkSetup({ searchParams }: { searchParams: PageProps<"/[lang]/conectar">["searchParams"] }) {
  const [params, { t: all }] = await Promise.all([searchParams, getT()])
  const t = all.conectar
  return (
    <OpsSection id="network-setup" title={t.setupTitle} className="min-w-0 gap-2">
      <details id="guia" open={params.setup === "instagram"} className="group/guide scroll-mt-6 rounded-xl border border-border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold hover:bg-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          {t.instagramSetup}
          <ChevronDownIcon className="size-4 text-muted-foreground group-open/guide:rotate-180 motion-safe:transition-transform" aria-hidden />
        </summary>
        <div className="border-t border-border p-3.5 sm:p-5">
          <Suspense fallback={<Skeleton className="h-24 bg-muted/60" />}>
            <Guide />
          </Suspense>
        </div>
      </details>
      <details id="facebook" open={params.setup === "facebook"} className="group/guide scroll-mt-6 rounded-xl border border-border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold hover:bg-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          {t.facebookSetup}
          <ChevronDownIcon className="size-4 text-muted-foreground group-open/guide:rotate-180 motion-safe:transition-transform" aria-hidden />
        </summary>
        <div className="border-t border-border p-3.5 sm:p-5">
          <Suspense fallback={<Skeleton className="h-24 bg-muted/60" />}>
            <FacebookGuide />
          </Suspense>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2.5 px-2 py-2.5">
        <ChannelBadge channel="tiktok" className="size-7 rounded-md" />
        <span className="text-sm font-semibold">TikTok</span>
        <StatusBadge status="draft" label={all.common.comingSoon} />
        <p className="basis-full text-xs text-muted-foreground sm:basis-auto">{t.tiktokText}</p>
      </div>
    </OpsSection>
  )
}

export default async function ConectarPage({ searchParams }: PageProps<"/[lang]/conectar">) {
  const t = (await getT()).t.conectar
  return (
    <Page>
      <PageHeader title={t.title} description={t.directoryIntro} />
      <Suspense fallback={null}>
        <Banners searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-64 bg-muted/60" />}>
        <Channels searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-24 bg-muted/60" />}>
        <NetworkSetup searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
