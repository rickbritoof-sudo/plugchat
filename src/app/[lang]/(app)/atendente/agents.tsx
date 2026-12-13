"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition, type ReactNode } from "react"
import { BotIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { AccountDirectory } from "@/components/mc/account-picker"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { cn } from "@/lib/utils"
import { assignAccount, changeAgentName, newAgent, removeAgent } from "./actions"

export type AccountView = { id: string; username: string; platform: "instagram" | "facebook" | "whatsapp"; agentId: string | null }
export type AgentView = { id: string; name: string; enabled: boolean; accounts: AccountView[] }

const handle = (a: Pick<AccountView, "username" | "platform">) => (a.platform === "facebook" || a.platform === "whatsapp" ? a.username : `@${a.username}`)
const selectCls =
  "h-9 min-w-0 max-w-full rounded-lg border border-input bg-card px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 max-sm:h-11"

/** The agents, as a list: which accounts each one answers and whether it is on. */
export function AgentCards({ agents, current }: { agents: AgentView[]; current: string }) {
  const { t } = useT()
  const a = t.ai
  return (
    <nav aria-label={a.agentsTitle}>
      <ul className="-m-1 grid max-h-52 grid-cols-1 gap-1 overflow-y-auto overscroll-contain p-1 sm:grid-cols-2 lg:max-h-[50svh] lg:grid-cols-1">
        {agents.map((ag) => {
          const active = ag.id === current
          return (
            <li key={ag.id}>
              <Link
                href={`/atendente?agente=${ag.id}`}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "grid grid-cols-1 gap-1.5 rounded-lg px-2.5 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:transition-colors",
                  active ? "bg-brand-subtle text-on-brand-subtle" : "hover:bg-subtle",
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", ag.enabled ? "bg-success" : "bg-muted-foreground/40")}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={ag.name}>{ag.name}</span>
                  <span className={cn("text-xs", ag.enabled ? "text-success" : "text-muted-foreground")}>{ag.enabled ? a.statusOn : a.statusOff}</span>
                </span>
                <span className="flex min-w-0 flex-wrap gap-1 pl-4">
                  {ag.accounts.length ? (
                    ag.accounts.length > 1 ? (
                      <span className="text-xs text-muted-foreground">{fmt(t.home.channelsOther, { n: ag.accounts.length })}</span>
                    ) : (
                      <span className="inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <ChannelBadge channel={ag.accounts[0].platform} className="size-4 shrink-0" />
                        <span className="truncate">{handle(ag.accounts[0])}</span>
                      </span>
                    )
                  ) : (
                    <span className="text-xs text-warning">{a.agentNoAccounts}</span>
                  )}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export type AgentTab = "overview" | "knowledge" | "behavior" | "simulator" | "triggers" | "skills" | "lessons"

/** The agent's sections as tabs; every panel stays mounted so unsaved edits survive a switch. */
export function AgentTabs({ panels }: { panels: Record<AgentTab, ReactNode> }) {
  const { t } = useT()
  const a = t.ai
  const [tab, setTab] = useState<AgentTab>("overview")
  // links like /atendente#gatilhos open that tab
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1)
      const map: Record<string, AgentTab> = { gatilhos: "triggers", base: "knowledge", comportamento: "behavior", simulador: "simulator", aprendizados: "lessons", skills: "skills" }
      if (map[h]) setTab(map[h])
    }
    fromHash()
    window.addEventListener("hashchange", fromHash)
    return () => window.removeEventListener("hashchange", fromHash)
  }, [])
  const labels: [AgentTab, string][] = [
    ["overview", a.tabOverview],
    ["knowledge", a.tabKnowledge],
    ["behavior", a.tabBehavior],
    ["simulator", a.simTitle],
    ["triggers", a.tabTriggers],
    ["skills", a.tabSkills],
    ["lessons", a.lessonsTitle],
  ]
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as AgentTab)} className="min-w-0 gap-5">
      <TabsList className="w-full flex-wrap justify-start gap-1 rounded-xl p-1 group-data-horizontal/tabs:h-auto">
        {labels.map(([v, label]) => (
          <TabsTrigger key={v} value={v} className="h-auto min-h-11 flex-auto rounded-lg px-2.5 py-1.5 text-muted-foreground data-active:bg-card md:min-h-9">
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {labels.map(([v]) => (
        <TabsContent key={v} value={v} keepMounted className="grid min-w-0 grid-cols-1 gap-5 wrap-anywhere data-[hidden]:hidden max-sm:[&_[data-slot=button]]:min-h-11">
          {panels[v]}
        </TabsContent>
      ))}
    </Tabs>
  )
}

export function NewAgentButton({ agents, max }: { agents: { id: string; name: string }[]; max: number }) {
  const { t } = useT()
  const a = t.ai
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [copy, setCopy] = useState("")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const create = () =>
    start(async () => {
      setError("")
      const r = await newAgent(name, copy || null).catch(() => ({ ok: false as const, error: a.errToggle }))
      if (!r.ok) return setError(r.error)
      toast.success(a.agentCreated)
      setOpen(false)
      setName("")
      setCopy("")
      if (r.id) router.push(`/atendente?agente=${r.id}`, { scroll: false })
    })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="max-sm:min-h-11" disabled={agents.length >= max} />}>
        <PlusIcon aria-hidden /> {a.agentNew}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{a.agentNew}</DialogTitle>
          <DialogDescription>{a.agentCopyHint}</DialogDescription>
        </DialogHeader>
        <form
          className="grid grid-cols-1 gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            create()
          }}
        >
          <label className="grid gap-1.5 text-sm font-medium">
            {a.agentNewName}
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={a.agentNewPlaceholder} maxLength={60} autoFocus />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {a.agentCopyFrom}
            <select value={copy} onChange={(e) => setCopy(e.target.value)} className={cn(selectCls, "w-full font-normal")}>
              <option value="">{a.agentBlank}</option>
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {fmt(a.agentCopyOf, { name: ag.name })}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>{t.common.cancel}</DialogClose>
            <Button type="submit" loading={pending}>
              {a.agentCreate}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The agent's name, with rename and delete. */
export function AgentHeader({ id, name, canDelete }: { id: string; name: string; canDelete: boolean }) {
  const { t } = useT()
  const a = t.ai
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [pending, start] = useTransition()
  const save = () =>
    start(async () => {
      const r = await changeAgentName(id, value)
      if (!r.ok) return void toast.error(r.error)
      toast.success(a.agentRenamed)
      setEditing(false)
    })
  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:[&_[data-slot=button]]:min-h-11">
      {editing ? (
        <form
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <Input value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} aria-label={a.agentNewName} className="min-w-0 flex-1 basis-44 sm:max-w-xs" autoFocus />
          <Button type="submit" size="sm" loading={pending}>
            {a.save}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => (setValue(name), setEditing(false))}>
            {t.common.cancel}
          </Button>
        </form>
      ) : (
        <>
          <h2 className="min-w-0 basis-full text-xl font-semibold wrap-anywhere sm:flex-1">{name}</h2>
          <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setEditing(true)}>
            <PencilIcon aria-hidden /> {a.agentRename}
          </Button>
          {canDelete && (
            <Dialog>
              <DialogTrigger render={<Button type="button" size="sm" variant="ghost" className="text-muted-foreground" />}>
                <Trash2Icon aria-hidden /> {a.agentDelete}
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{a.agentDelete}</DialogTitle>
                  <DialogDescription className="wrap-anywhere">{fmt(a.agentDeleteConfirm, { name })}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>{t.common.cancel}</DialogClose>
                  <Button
                    variant="destructive"
                    loading={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await removeAgent(id)
                        if (!r.ok) return void toast.error(r.error)
                        toast.success(a.agentDeleted)
                        router.push("/atendente", { scroll: false })
                      })
                    }
                  >
                    {t.common.delete}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
    </div>
  )
}

/** Ticks the accounts this agent answers; an account ticked here leaves its other agent. */
export function AgentAccounts({ agentId, accounts, agents }: { agentId: string; accounts: AccountView[]; agents: { id: string; name: string }[] }) {
  const { t } = useT()
  const a = t.ai
  const [pending, start] = useTransition()
  const nameOf = (id: string | null) => agents.find((x) => x.id === id)?.name
  return (
    <AccountDirectory accounts={accounts.map((acc) => {
      const mine = acc.agentId === agentId
      const other = !mine && acc.agentId ? nameOf(acc.agentId) : null
      return {
        id: acc.id,
        label: handle(acc),
        platform: acc.platform,
        content: (
          <label className={cn(
            "flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm motion-safe:transition-colors",
            mine ? "border-brand/20 bg-brand-subtle" : "border-border bg-card hover:bg-subtle",
          )}>
            <Checkbox
              checked={mine}
              disabled={pending}
              onCheckedChange={(v) =>
                start(async () => {
                  const r = await assignAccount(acc.id, v === true ? agentId : null)
                  if (r.ok) toast.success(a.agentAssigned)
                  else toast.error(r.error)
                })
              }
            />
            <ChannelBadge channel={acc.platform} className="size-5" />
            <span className="min-w-0 flex-1 basis-24 truncate font-medium">{handle(acc)}</span>
            <span className="ml-auto text-xs wrap-anywhere text-muted-foreground">
              {mine ? "" : other ? fmt(a.agentAccountOther, { name: other }) : a.agentAccountNone}
            </span>
          </label>
        ),
      }
    })} />
  )
}

/** On the Connect page: which agent answers this account. */
export function AccountAgentSelect({ accountId, agentId, agents }: { accountId: string; agentId: string | null; agents: { id: string; name: string }[] }) {
  const { t } = useT()
  const a = t.ai
  const [pending, start] = useTransition()
  const [value, setValue] = useState(agentId ?? "")
  return (
    <label className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <BotIcon className="size-3.5" aria-hidden />
      {a.agentSelect}
      <select
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value
          setValue(next)
          start(async () => {
            const r = await assignAccount(accountId, next || null)
            if (r.ok) toast.success(a.agentAssigned)
            else {
              setValue(agentId ?? "")
              toast.error(r.error)
            }
          })
        }}
        className={cn(selectCls, "text-foreground", !value && "text-warning")}
      >
        <option value="">{a.agentNoneOption}</option>
        {agents.map((ag) => (
          <option key={ag.id} value={ag.id}>
            {ag.name}
          </option>
        ))}
      </select>
    </label>
  )
}
