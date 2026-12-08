import { AtSignIcon } from "lucide-react"
import { AccountPicker } from "@/components/mc/account-picker"
import { buttonVariants } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { accountLabel } from "@/lib/account-label"
import { daysLeft } from "@/lib/format"
import { threadsApp } from "@/server/config"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import { getT } from "@/server/i18n"
import { threadsGaps, threadsLacksReplyScopes, type ThreadsGap } from "@/server/threads"
import { fmt } from "@/lib/i18n/locale"
import { CopyField } from "./conectar-client"
import { ThreadsAppForm } from "./threads-form"
import { ThreadsTriggers } from "./threads-triggers"
import { listTriggers } from "@/server/threads-triggers"
import { getAutoReply } from "@/server/threads-auto"

type Row = { id: string; username: string; profile_pic_url: string | null; status: string; token_expires_at: Date; scopes: string[] | null }

/** Connect Threads: app ID/secret, the login button and what is still missing on each profile (never a token). */
export async function ThreadsCard({ origin, searchParams }: { origin: string; searchParams: PageProps<"/[lang]/conectar">["searchParams"] }) {
  const user = await requireUser()
  const db = await getDb()
  const [app, accounts, { t: all }, params] = await Promise.all([
    threadsApp().catch(() => null),
    db.query<Row>(
      `select id, username, profile_pic_url, status, token_expires_at, scopes from ig_accounts
       where user_id = $1 and platform = 'threads' and status <> 'disconnected' order by created_at`,
      [user.id],
    ),
    getT(),
    searchParams,
  ])
  const account = accounts.find((a) => a.id === params.threadsAccount) ?? accounts[0]
  const [triggers, auto] = account ? await Promise.all([
    listTriggers(db, user.id, account.id),
    getAutoReply(db, user.id, account.id),
  ]) : [[], null]
  const gaps = account ? threadsGaps(account) : []
  const lacksReplyScopes = account ? threadsLacksReplyScopes(account.scopes) : false
  const days = account ? daysLeft(account.token_expires_at) : 0
  const t = all.threads
  const gapText: Record<ThreadsGap, string> = { publish_permission: t.gapPublish, token_expired: t.gapToken }
  return (
    <section aria-labelledby="threads" className="grid min-w-0 content-start gap-4 rounded-xl border border-border bg-card p-3.5 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-black text-white">
          <AtSignIcon className="size-5" aria-hidden />
        </span>
        <span className="grid min-w-0 flex-1 basis-40 gap-0.5">
          <h2 id="threads" className="text-base font-semibold">
            {t.title}
          </h2>
          <span className="text-xs text-muted-foreground">{t.text}</span>
        </span>
        {app && (
          <a href="/api/threads/connect" className={cn(buttonVariants(), "min-h-11")}>
            {accounts.length ? t.connectMore : t.connect}
          </a>
        )}
      </div>
      {!account ? (
        <p className="text-sm text-muted-foreground">{t.noAccounts}</p>
      ) : (
        <>
          {accounts.length > 1 && <AccountPicker currentId={account.id} accounts={accounts.map((a) => ({
            id: a.id, label: accountLabel(a.username, "threads"), href: `/conectar?canal=threads&threadsAccount=${a.id}#threads`,
          }))} />}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <Avatar size="lg">
              {account.profile_pic_url && <AvatarImage src={account.profile_pic_url} alt="" />}
              <AvatarFallback>{account.username.slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 flex-1 gap-1">
              <span className="truncate font-semibold">{accountLabel(account.username, "threads")}</span>
              {gaps.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t.statusOk} · {fmt(t.renews, { n: days })}
                </p>
              ) : (
                gaps.map((g) => (
                  <p key={g} role="alert" className="text-xs text-destructive">
                    {gapText[g]}
                  </p>
                ))
              )}
            </div>
            <div className="basis-full">
              <ThreadsTriggers
                key={account.id}
                accountId={account.id}
                triggers={triggers.map((x) => ({ id: x.id, name: x.name, keywords: x.keywords_include, exclude: x.keywords_exclude, replyText: x.reply_text, active: x.is_active }))}
                canReply={!lacksReplyScopes && gaps.length === 0}
                autoReply={auto?.ok ? auto.autoReply.enabled : false}
                hasAgent={auto?.ok ? auto.autoReply.hasAgent : false}
              />
            </div>
            {gaps.length === 0 && lacksReplyScopes && <p className="basis-full text-xs text-muted-foreground">{t.gapReplies}</p>}
            {(gaps.length > 0 || lacksReplyScopes) && app && (
              <a href="/api/threads/connect" className={buttonVariants({ size: "sm" })}>
                {t.reconnect}
              </a>
            )}
          </div>
        </>
      )}
      <details open={!app} className="grid gap-3 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center rounded-md px-2 text-muted-foreground hover:bg-subtle">{t.appHelp}</summary>
        {app?.source === "env" ? <p className="text-muted-foreground">{t.errEnv}</p> : <ThreadsAppForm savedId={app?.appId} />}
        <p className="text-muted-foreground">{t.redirectHelp}</p>
        <CopyField label="redirect_uri" value={`${origin}/api/threads/callback`} />
      </details>
    </section>
  )
}
