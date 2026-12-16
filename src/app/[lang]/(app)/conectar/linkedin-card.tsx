import { LinkedInGlyph } from "@/components/mc/channel-icons"
import { OpsPanel } from "@/components/mc/ops"
import { StatusBadge } from "@/components/mc/status-badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { daysLeft } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { env } from "@/server/env"
import { getDb } from "@/server/db"
import { getT } from "@/server/i18n"
import { listIntegrationAccounts } from "@/server/integrations"
import { listIntegrationPostsByProvider } from "@/server/integration-publish"
import { LINKEDIN_MAX_POST_CHARS, LINKEDIN_SCOPES } from "@/server/linkedin"
import { requireUser } from "@/server/session"
import { disconnectIntegrationAction } from "./actions"
import { CopyField } from "./conectar-client"
import { IntegrationComposer } from "./integration-composer"
import { IntegrationPosts } from "./integration-posts"

/** Connect LinkedIn: env-config check, connected profiles, publishing, recent posts and setup help. */
export async function LinkedInCard({ origin }: { origin: string }) {
  const user = await requireUser()
  const db = await getDb()
  const [accounts, { locale, t: all }, posts] = await Promise.all([
    listIntegrationAccounts(db, user.id, "linkedin"),
    getT(),
    listIntegrationPostsByProvider(db, user.id, "linkedin"),
  ])
  const t = all.linkedin
  const configured = !!(env.linkedinClientId() && env.linkedinClientSecret())
  const redirectUri = `${origin}/api/linkedin/callback`

  return (
    <OpsPanel
      id="linkedin"
      title={t.title}
      meta={
        <span className="grid size-6 place-items-center rounded bg-[#0a66c2] text-white">
          <LinkedInGlyph className="size-4" />
        </span>
      }
      action={
        configured && (
          <a href="/api/linkedin/connect" className={cn(buttonVariants({ size: "sm" }), "min-h-9")}>
            {accounts.length ? t.connectMore : t.connect}
          </a>
        )
      }
      className="min-w-0"
    >
      <div className="grid content-start gap-3.5">
        <p className="text-sm leading-relaxed text-muted-foreground">{t.text}</p>
        {accounts.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-subtle/40 px-4 py-5 text-sm text-muted-foreground">
            {t.noAccounts}
          </p>
        ) : (
          <ul className="grid gap-2">
            {accounts.map((account) => {
              const days = daysLeft(account.token_expires_at)
              const expired = account.status !== "ok" || days <= 0
              return (
                <li key={account.id} className="grid gap-3 rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar size="lg">
                      {account.profile_pic_url && <AvatarImage src={account.profile_pic_url} alt="" />}
                      <AvatarFallback>{account.username.slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 gap-1">
                      <span className="min-w-0 text-sm font-semibold wrap-anywhere">{account.username}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        {expired ? (
                          <StatusBadge status="error" label={t.statusExpired} />
                        ) : (
                          <>
                            <StatusBadge status="live" label={t.statusOk} />
                            <span className="text-xs text-muted-foreground">{fmt(t.renews, { n: days })}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <form action={disconnectIntegrationAction}>
                      <input type="hidden" name="provider" value="linkedin" />
                      <input type="hidden" name="id" value={account.id} />
                      <Button type="submit" variant="outline" size="sm" className="min-h-11">
                        {t.disconnect}
                      </Button>
                    </form>
                  </div>
                  {!expired && (
                    <div className="grid gap-2">
                      <p className="text-sm font-semibold">{t.publishTitle}</p>
                      <p className="text-xs text-muted-foreground">{t.publishText}</p>
                      <IntegrationComposer accountId={account.id} provider="linkedin" maxChars={LINKEDIN_MAX_POST_CHARS} labels={t} />
                    </div>
                  )}
                  <IntegrationPosts posts={posts.get(account.id) ?? []} labels={t} locale={locale} />
                </li>
              )
            })}
          </ul>
        )}
        <details open={!configured} className="grid gap-3 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-md px-2 text-muted-foreground hover:bg-subtle">
            {t.setupTitle}
          </summary>
          <div className="grid gap-3">
            <p className="text-muted-foreground">{t.setupText}</p>
            <CopyField label={t.redirectLabel} value={redirectUri} />
            <CopyField label={t.scopesLabel} value={LINKEDIN_SCOPES.join(" ")} />
            {!configured && (
              <p role="status" className="rounded-md bg-warning-subtle px-3 py-2 text-xs text-warning">
                {t.noApp}
              </p>
            )}
          </div>
        </details>
      </div>
    </OpsPanel>
  )
}
