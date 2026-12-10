import { MessageCircleIcon } from "lucide-react"
import { AccountDirectory } from "@/components/mc/account-picker"
import { OpsPanel } from "@/components/mc/ops"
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
    <OpsPanel
      id="whatsapp"
      title={t.title}
      meta={
        <span className="grid size-6 place-items-center rounded bg-[#25d366] text-white">
          <MessageCircleIcon className="size-3.5" aria-hidden />
        </span>
      }
      className="min-w-0"
    >
      <div className="grid content-start gap-3.5">
      <p className="text-xs text-muted-foreground">{t.text}</p>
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
      </div>
    </OpsPanel>
  )
}
