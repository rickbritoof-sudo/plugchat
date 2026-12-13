"use client"

import { useState, useTransition } from "react"
import { CheckIcon, CopyIcon, KeyRoundIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { OpsEmpty, OpsPill, OpsRow } from "@/components/mc/ops"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { makeKey, removeCoordinatorKey } from "./actions"

export type KeyView = { id: string; name: string; hint: string; scope: "read" | "write"; created: string; lastUsed: string | null }

function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useT()
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setDone(true)
          setTimeout(() => setDone(false), 2000)
        } catch {
          toast.error(t.ai.coordKeyCopyFail)
        }
      }}
    >
      {done ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />} {done ? t.ai.coordKeyCopied : label}
    </Button>
  )
}

export function Keys({ keys, apiUrl }: { keys: KeyView[]; apiUrl: string }) {
  const { t } = useT()
  const a = t.ai
  const [name, setName] = useState("")
  const [scope, setScope] = useState<"read" | "write">("read")
  const [fresh, setFresh] = useState<string | null>(null)
  const [pending, start] = useTransition()

  return (
    <div className="grid grid-cols-1 gap-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          start(async () => {
            const r = await makeKey(name, scope).catch(() => ({ ok: false as const, error: a.coordKeyFail }))
            if (r.ok) {
              setFresh(r.value)
              setName("")
            } else toast.error(r.error)
          })
        }}
      >
        <label className="grid min-w-0 flex-1 basis-44 gap-1.5 text-sm">
          <span className="font-medium">{a.coordKeyName}</span>
          <Input value={name} maxLength={60} placeholder={a.coordKeyNameHint} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm max-sm:w-full">
          <span className="font-medium">{a.coordKeyAccess}</span>
          <select className="h-9 min-w-0 rounded-lg border border-input bg-card px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:h-11" value={scope} onChange={(e) => setScope(e.target.value as "read" | "write")}>
            <option value="read">{a.coordKeyRead}</option>
            <option value="write">{a.coordKeyWrite}</option>
          </select>
        </label>
        <Button type="submit" className="max-sm:w-full" loading={pending}>
          <KeyRoundIcon aria-hidden /> {a.coordKeyGenerate}
        </Button>
      </form>

      {fresh && (
        <div className="grid gap-2 rounded-lg border border-warning/25 bg-warning-subtle px-3 py-2.5 text-sm" role="status">
          <p className="font-medium text-foreground">{a.coordKeyOnce}</p>
          <code className="rounded-md border border-warning/20 bg-card px-2 py-1.5 text-xs break-all">{fresh}</code>
          <div className="flex flex-wrap gap-1.5">
            <CopyButton value={fresh} label={a.coordKeyCopy} />
            <Button type="button" size="sm" variant="ghost" onClick={() => setFresh(null)}>
              {a.coordKeyDone}
            </Button>
          </div>
        </div>
      )}

      {keys.length === 0 ? (
        <OpsEmpty>{a.coordKeyEmpty}</OpsEmpty>
      ) : (
        <ul className="grid">
          {keys.map((k) => (
            <OpsRow key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="grid min-w-0 flex-1 basis-44 gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-foreground">{k.name}</span>
                  <span className="font-mono text-[0.6875rem] text-muted-foreground">…{k.hint}</span>
                  <OpsPill tone={k.scope === "write" ? "blue" : "neutral"}>{k.scope === "write" ? a.coordKeyWrite : a.coordKeyRead}</OpsPill>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {fmt(a.coordKeyCreated, { when: k.created })} · {k.lastUsed ? fmt(a.coordKeyLastUsed, { when: k.lastUsed }) : a.coordKeyNeverUsed}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(fmt(a.coordKeyRevokeConfirm, { name: k.name }))) return
                  start(async () => {
                    const r = await removeCoordinatorKey(k.id)
                    if (r.ok) toast.success(a.coordKeyRevoked)
                    else toast.error(r.error)
                  })
                }}
              >
                <Trash2Icon aria-hidden /> {a.coordKeyRevoke}
              </Button>
            </OpsRow>
          ))}
        </ul>
      )}

      <div className="grid gap-2 border-t border-border pt-3 text-sm">
        <p className="font-medium">{a.coordKeyAddress}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 rounded-md bg-subtle px-2 py-2 font-mono text-xs break-all">{apiUrl}</code>
          <CopyButton value={apiUrl} label={a.coordKeyCopyAddress} />
        </div>
        <p className="max-w-[68ch] text-muted-foreground">{a.coordKeyHelp}</p>
      </div>
    </div>
  )
}
