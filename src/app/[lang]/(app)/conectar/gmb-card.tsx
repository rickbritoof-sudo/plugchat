import { GoogleBusinessGlyph } from "@/components/mc/channel-icons"
import { OpsPanel } from "@/components/mc/ops"
import { StatusBadge } from "@/components/mc/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { daysLeft } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { env } from "@/server/env"
import { getDb } from "@/server/db"
import { getT } from "@/server/i18n"
import { listIntegrationAccounts } from "@/server/integrations"
import { listIntegrationAccountMetrics, listIntegrationPostsByProvider } from "@/server/integration-publish"
import { GMB_MAX_SUMMARY_CHARS, GMB_SCOPES } from "@/server/google-my-business"
import { requireUser } from "@/server/session"
import { disconnectIntegrationAction } from "./actions"
import { CopyField } from "./conectar-client"
import { IntegrationComposer } from "./integration-composer"
import { IntegrationMetricsStrip, IntegrationPosts } from "./integration-posts"

/** Connect Google Business Profile: env check, locations, publishing, metrics and setup help. */
export async function GmbCard({ origin }: { origin: string }) {
  const user = await requireUser()
  const db = await getDb()
  const [accounts, { locale, t: all }, posts, metrics] = await Promise.all([
    listIntegrationAccounts(db, user.id, "gmb"),
    getT(),
    listIntegrationPostsByProvider(db, user.id, "gmb"),
    listIntegrationAccountMetrics(db, user.id, "gmb"),
  ])
  const t = all.gmb
  const configured = !!(env.gmbClientId() && env.gmbClientSecret())
  const redirectUri = env.gmbRedirectUri() ?? `${origin}/api/gmb/callback`

  return (
    <OpsPanel
      id="gmb"
      title={t.title}
      meta={
        <span className="grid size-6 place-items-center rounded bg-[#1a73e8] text-white">
          <GoogleBusinessGlyph className="size-4" />
        </span>
      }
      action={
        configured && (
          <a href="/api/gmb/connect" className={cn(buttonVariants({ size: "sm" }), "min-h-9")}>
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
              const address = typeof account.metadata.address === "string" ? account.metadata.address : ""
              const location = metrics.get(account.id)
              return (
                <li key={account.id} className="grid gap-3 rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-subtle text-sm font-semibold text-foreground">
                      {account.username.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="grid min-w-0 flex-1 gap-1">
                      <span className="min-w-0 text-sm font-semibold wrap-anywhere">{account.username}</span>
                      {address && <span className="text-xs text-muted-foreground wrap-anywhere">{address}</span>}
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
                      <input type="hidden" name="provider" value="gmb" />
                      <input type="hidden" name="id" value={account.id} />
                      <Button type="submit" variant="outline" size="sm" className="min-h-11">
                        {t.disconnect}
                      </Button>
                    </form>
                  </div>
                  {location && (
                    <IntegrationMetricsStrip
                      metrics={location.metrics}
                      metricsAt={location.metrics_at}
                      title={t.accountMetricsTitle}
                      labels={t}
                      locale={locale}
                    />
                  )}
                  {!expired && (
                    <div className="grid gap-2">
                      <p className="text-sm font-semibold">{t.publishTitle}</p>
                      <p className="text-xs text-muted-foreground">{t.publishText}</p>
                      <IntegrationComposer
                        accountId={account.id}
                        provider="gmb"
                        maxChars={GMB_MAX_SUMMARY_CHARS}
                        allowImage
                        labels={t}
                      />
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
            <CopyField label={t.scopesLabel} value={GMB_SCOPES.join(" ")} />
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
