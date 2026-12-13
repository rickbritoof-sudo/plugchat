import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { ArrowLeftIcon, KanbanIcon, MessageCircleIcon, MessagesSquareIcon, UserPlusIcon, UsersIcon, WorkflowIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ContactAvatar, type AvatarChannel } from "@/components/mc/contact-avatar"
import { OpsPanel, OpsPill } from "@/components/mc/ops"
import { Page } from "@/components/mc/page-header"
import { fmt } from "@/lib/i18n/locale"
import type { Messages } from "@/lib/i18n"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { contactState } from "@/server/ai/contact-data"
import { contactFicha, type TimelineEvent } from "@/server/contact-timeline"
import { isSourceChannel } from "@/server/contact-origin"
import { getConversationContact } from "@/server/inbox"
import { requireUser } from "@/server/session"
import { ContactCard } from "../contact-client"

export const generateMetadata = pageTitle((t) => t.contacts.fic_ficha)

type T = Messages["contacts"]

const eventIcons = {
  first_contact: UserPlusIcon,
  comment: MessageCircleIcon,
  step: WorkflowIcon,
  deal: KanbanIcon,
  handoff: UsersIcon,
  whatsapp: MessagesSquareIcon,
}

function eventText(e: TimelineEvent, t: T): string {
  const dict = t as Record<string, string>
  switch (e.type) {
    case "first_contact":
      return e.channel && isSourceChannel(e.channel) ? fmt(t.fic_ev_first_via, { channel: t[`origin_${e.channel}`] }) + (e.keyword ? ` («${e.keyword}»)` : "") : t.fic_ev_first
    case "comment":
      return fmt(t.fic_ev_comment, { text: e.text })
    case "step":
      return fmt(dict[`fic_st_${e.step}`] ?? e.step, { automation: e.automation })
    case "deal":
      return e.kind === "moved"
        ? fmt(t.fic_ev_moved, { from: e.from ?? "—", to: e.to ?? "—" })
        : e.kind === "note"
          ? fmt(t.fic_ev_note, { note: e.note ?? "" })
          : dict[`fic_ev_${e.kind}`]
    case "handoff":
      return fmt(t.fic_ev_handoff, { reason: dict[`fic_hand_${e.reason}`] ?? t.fic_hand_other })
    case "whatsapp":
      return t.fic_ev_whatsapp
  }
}

async function Ficha({ params }: { params: PageProps<"/[lang]/contacts/[id]">["params"] }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [user, { locale, t: all }] = await Promise.all([requireUser(), getT()])
  const t = all.contacts
  const db = await getDb()
  const contact = await getConversationContact(user.id, id, db)
  if (!contact) notFound()
  const [state, ficha, em, acc] = await Promise.all([
    contactState(db, contact.id, contact.account_id),
    contactFicha(db, contact.id),
    db.query<{ email: string | null; email_status: string }>(`select email, email_status from contacts where id = $1`, [contact.id]),
    db.query<{ platform: string }>(`select case when platform = 'instagram_fb' then 'instagram' else platform end platform from ig_accounts where id = $1`, [contact.account_id]),
  ])
  const email = em[0]
  const platform = (acc[0]?.platform ?? "instagram") as AvatarChannel
  const name = state.fields.find((f) => f.key === "nome")?.value || contact.name || (contact.username ? `@${contact.username}` : `ID ${contact.igsid}`)
  const when = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  return (
    <>
      <Link href="/contacts" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden /> {t.fic_back}
      </Link>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(19rem,22.5rem)_minmax(0,1fr)]">
        <section className="workspace-surface grid grid-cols-1 gap-4 p-4 wrap-anywhere sm:p-5">
          <div className="flex items-center gap-3">
            <ContactAvatar name={name} src={contact.profile_pic_url} channel={platform} size="lg" className="[&_[data-slot=avatar]]:size-14" />
            <div className="min-w-0">
              <h1 className="text-xl leading-tight font-bold">{name}</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                {contact.username ? `@${contact.username} · ` : ""}
                {fmt(t.onAccount, { account: contact.account })}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 items-start gap-3 border-t border-border pt-4 text-sm">
            <div className="grid gap-0.5">
              <dt className="text-xs text-muted-foreground">{t.originTitle}</dt>
              <dd>{ficha.origin.channel && isSourceChannel(ficha.origin.channel) ? t[`origin_${ficha.origin.channel}`] : "—"}</dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-xs text-muted-foreground">{t.fic_stage}</dt>
              <dd>{ficha.stage ? <OpsPill tone="blue" className="max-w-full whitespace-normal">{ficha.stage.name}</OpsPill> : <span className="text-muted-foreground">{t.fic_noStage}</span>}</dd>
            </div>
          </dl>
          {email?.email && (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0">{email.email}</span>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{(t as Record<string, string>)[`fic_em_${email.email_status}`]}</span>
            </p>
          )}
          <p className="text-xs text-muted-foreground">{fmt(t.fic_msgs, { n: ficha.messages.total, in: ficha.messages.inbound })}</p>
          <Link href={`/inbox?c=${contact.id}`} className={buttonVariants({ className: "min-h-11 w-full" })}>
            <MessageCircleIcon className="size-4" aria-hidden /> {t.fic_openChat}
          </Link>
          <div className="border-t border-border pt-4">
            <ContactCard
              key={contact.id}
              contactId={contact.id}
              fields={state.fields.map((f) => ({ key: f.key, label: f.label, value: f.value, byAi: f.byAi, type: f.type, options: f.options ?? null }))}
              tags={state.tags}
              summary={state.summary}
              whatsappSent={null}
            />
          </div>
        </section>
        <OpsPanel id="fic-timeline" title={t.fic_timeline}>
          {ficha.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.fic_noTimeline}</p>
          ) : (
            <ol className="grid grid-cols-1">
              {ficha.events.map((e, i) => {
                const Icon = eventIcons[e.type]
                return (
                  <li key={i} className="relative flex gap-3 pb-5 text-sm last:pb-0 not-last:before:absolute not-last:before:inset-y-0 not-last:before:left-4 not-last:before:w-px not-last:before:bg-border">
                    <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-muted-foreground" aria-hidden>
                      <Icon className="size-4" />
                    </span>
                    <div className="grid min-w-0 flex-1 content-center gap-1 xl:grid-cols-[minmax(0,1fr)_auto] xl:gap-4">
                      <span className="wrap-anywhere">{eventText(e, t)}</span>
                      <time dateTime={e.at.toISOString()} className="text-xs leading-5 text-muted-foreground tabular-nums">
                        {when.format(e.at)}
                      </time>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </OpsPanel>
      </div>
    </>
  )
}

export default function ContactPage({ params }: PageProps<"/[lang]/contacts/[id]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Ficha params={params} />
      </Suspense>
    </Page>
  )
}
