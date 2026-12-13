import { Suspense } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { MailIcon } from "lucide-react";
import { Banner } from "@/components/mc/feedback";
import { OpsPanel, OpsPill, OpsRow } from "@/components/mc/ops";
import { Page, PageHeader } from "@/components/mc/page-header";
import { fmt } from "@/lib/i18n/locale";
import { getDb } from "@/server/db";
import { countAudience, getEmailConfig, listCampaigns } from "@/server/email";
import { getT, pageTitle } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { CampaignButtons, CampaignForm, ConfigForm } from "./forms";

export const generateMetadata = pageTitle((t) => t.email.title);

async function Content() {
  const [user, { t }] = await Promise.all([requireUser(), getT()]);
  const e = t.email;
  const db = await getDb();
  const [cfg, campaigns, accs] = await Promise.all([
    getEmailConfig(db),
    listCampaigns(db, user.id),
    db.query<{ id: string; username: string }>(
      `select id, username from ig_accounts where user_id = $1 order by username`,
      [user.id],
    ),
  ]);
  const accounts = await Promise.all(
    accs.map(async (a) => ({ ...a, audience: await countAudience(db, a.id) })),
  );
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <OpsPanel id="cfg" title={e.setupTitle}>
        <div className="grid gap-3">
          <Banner
            tone={cfg.keyPresent ? "success" : "warning"}
            title={cfg.keyPresent ? e.keyOk : e.keyMissing}
          />
          <ConfigForm
            fromName={cfg.fromName}
            fromAddress={cfg.fromAddress}
            consentText={cfg.consentText}
            dailyLimit={cfg.dailyLimit}
          />
        </div>
      </OpsPanel>
      <OpsPanel id="camp" title={e.campaignsTitle} meta={campaigns.length || undefined}>
        <div className="grid grid-cols-1 gap-4">
          {accounts.length > 0 ? (
            <CampaignForm accounts={accounts} />
          ) : (
            <Link href="/conectar" className="inline-flex min-h-11 items-center text-sm font-medium text-link hover:underline">
              {e.noAccounts}
            </Link>
          )}
          {campaigns.length === 0 ? (
            <div className="flex items-start gap-3 border-t border-border pt-4">
              <MailIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="grid gap-1 text-sm">
                <p className="font-semibold">{e.noCampaigns}</p>
                <p className="text-muted-foreground">{e.noCampaignsText}</p>
              </div>
            </div>
          ) : (
            <ul className="grid grid-cols-1 border-t border-border pt-4">
              {campaigns.map((c) => (
                <OpsRow key={c.id} className="grid gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 basis-40 font-medium wrap-anywhere">
                      {c.subject}
                    </span>
                    <OpsPill>
                      {(e as Record<string, string>)[`status_${c.status}`]}
                    </OpsPill>
                  </div>
                  <span className="text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                    @{c.username} ·{" "}
                    {fmt(e.progress, {
                      sent: c.sent,
                      queued: c.queued,
                      failed: c.failed,
                      skipped: c.skipped,
                    })}
                  </span>
                  <CampaignButtons id={c.id} status={c.status} />
                </OpsRow>
              ))}
            </ul>
          )}
        </div>
      </OpsPanel>
    </div>
  );
}

export default async function EmailPage() {
  const { t } = await getT();
  return (
    <Page>
      <PageHeader
        title={t.email.title}
        description={t.email.description}
        action={<Link href="/settings" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground">{t.settings.backToSettings}</Link>}
      />
      <Suspense fallback={<Skeleton className="h-48 bg-muted" />}>
        <Content />
      </Suspense>
    </Page>
  );
}
