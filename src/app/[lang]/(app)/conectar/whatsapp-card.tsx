import { MessageCircleIcon } from "lucide-react"
import { AccountDirectory } from "@/components/mc/account-picker"
import { StatusBadge } from "@/components/mc/status-badge"
import { Button } from "@/components/ui/button"
import { getSetting } from "@/server/config"
import { getDb } from "@/server/db"
import { requireUser } from "@/server/session"
import { getT } from "@/server/i18n"
import { listWhatsAppNumbers } from "@/server/whatsapp/numbers"
import { connectWhatsAppNumberAction } from "./actions"

export async function WhatsAppCard({ origin }: { origin: string }) {
  const user = await requireUser()
  const db = await getDb()
  const [numbers, verified, { t: all }] = await Promise.all([
    listWhatsAppNumbers(db, user.id),
    getSetting("whatsapp_webhook_verified_at"),
    getT(),
  ])
  const t = all.whatsapp
  return (
    <section aria-labelledby="whatsapp" className="grid min-w-0 content-start gap-4 rounded-xl border border-border bg-card p-3.5 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#25d366] text-white">
          <MessageCircleIcon className="size-5" aria-hidden />
        </span>
        <span className="grid min-w-0 flex-1 basis-40 gap-0.5">
          <h2 id="whatsapp" className="text-base font-semibold">
            {t.title}
          </h2>
          <span className="text-xs text-muted-foreground">{t.text}</span>
        </span>
      </div>
      {verified ? (
        <StatusBadge className="w-fit" status="live" label={t.webhookOk} />
      ) : (
        <p className="text-xs text-muted-foreground wrap-anywhere">{t.webhookPending}{origin}/api/webhooks/whatsapp</p>
      )}
      {numbers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.noNumbers}</p>
      ) : (
        <AccountDirectory alwaysSearch={numbers.length > 1} accounts={numbers.map((n) => ({
          id: n.phone_number_id,
          label: n.display_phone ? `+${n.display_phone}` : n.phone_number_id,
          content: (
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <div className="grid min-w-0 gap-1">
                <span className="text-sm font-semibold wrap-anywhere tabular-nums">{n.display_phone ? `+${n.display_phone}` : n.phone_number_id}</span>
                <span className="text-xs text-muted-foreground">
                  {n.events} {t.events}
                  {n.last_at ? ` · ${t.lastEvent}${new Date(n.last_at).toLocaleString()}` : ""}
                </span>
              </div>
              <form action={connectWhatsAppNumberAction} className="flex flex-wrap items-center gap-2 text-sm">
                <input type="hidden" name="phone" value={n.phone_number_id} />
                {n.account_id ? (
                  <>
                    <input type="hidden" name="disconnect" value="1" />
                    <StatusBadge status="live" label={t.connected} />
                    <Button type="submit" variant="outline" size="sm" className="min-h-11">
                      {t.disconnect}
                    </Button>
                  </>
                ) : (
                  <>
                    <StatusBadge status="draft" label={t.notConnected} />
                    <Button type="submit" size="sm" className="min-h-11">
                      {t.connect}
                    </Button>
                  </>
                )}
              </form>
            </div>
          ),
        }))} />
      )}
    </section>
  )
}
