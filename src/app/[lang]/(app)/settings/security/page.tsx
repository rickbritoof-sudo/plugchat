import Link from "next/link"
import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { Banner } from "@/components/mc/feedback"
import { OpsPanel, OpsPill, OpsRow } from "@/components/mc/ops"
import { Page, PageHeader } from "@/components/mc/page-header"
import { deviceLabel } from "@/lib/device"
import { timeAgo } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { passwordFromEnv } from "@/server/bootstrap"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { PasswordForm } from "./password-form"
import { RevokeOthersButton, RevokeSessionButton } from "./session-buttons"

export const generateMetadata = pageTitle((t) => t.settings.securityTitle)

async function Sessions() {
  const [user, { locale, t }] = await Promise.all([requireUser(), getT()])
  const db = await getDb()
  const rows = await db.query<{ id: string; created_at: Date; last_seen_at: Date; ip: string | null; user_agent: string | null }>(
    `select id, created_at, last_seen_at, ip, user_agent from sessions
     where user_id = $1 and revoked_at is null and expires_at > now()
     order by last_seen_at desc`,
    [user.id],
  )
  const others = rows.filter((r) => r.id !== user.sessionId).length
  return (
    <div className="grid gap-4">
      <ul className="grid">
        {rows.map((r) => {
          const current = r.id === user.sessionId
          return (
            <OpsRow key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="grid min-w-0 flex-1 basis-48 gap-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  {deviceLabel(r.user_agent, locale)}
                  {current && <OpsPill tone="green">{t.settings.thisSession}</OpsPill>}
                </span>
                <span className="text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                  {fmt(t.settings.sessionMeta, {
                    ip: r.ip ?? t.common.unknown,
                    created: timeAgo(r.created_at, locale),
                    seen: timeAgo(r.last_seen_at, locale),
                  })}
                </span>
              </div>
              <RevokeSessionButton sessionId={r.id} current={current} />
            </OpsRow>
          )
        })}
      </ul>
      {others > 0 && (
        <div>
          <RevokeOthersButton />
        </div>
      )}
    </div>
  )
}

async function Password() {
  const [user, { t }] = await Promise.all([requireUser(), getT()])
  const fromEnv = passwordFromEnv(user.email)
  return (
    <OpsPanel id="clave" title={t.settings.passwordTitle}>
      {fromEnv ? (
        <Banner tone="info" title={t.settings.passwordFromEnvTitle}>
          {t.settings.passwordFromEnvText}
        </Banner>
      ) : (
        <PasswordForm />
      )}
    </OpsPanel>
  )
}

export default async function SecurityPage() {
  const { t } = await getT()
  const s = t.settings
  return (
    <Page>
      <PageHeader
        title={s.securityTitle}
        description={s.securityDescription}
        action={<Link href="/settings" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">{s.backToSettings}</Link>}
      />
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <OpsPanel id="sesiones" title={s.sessionsTitle}>
            <Suspense fallback={<Skeleton className="h-24 bg-muted" />}>
              <Sessions />
            </Suspense>
          </OpsPanel>
          <Banner tone="info" title={s.securityHowTitle}>
            {s.securityHowText}
          </Banner>
        </div>
        <Suspense fallback={<Skeleton className="h-48 bg-muted" />}>
          <Password />
        </Suspense>
      </div>
    </Page>
  )
}
