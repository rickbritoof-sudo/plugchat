"use client"

import Link from "next/link"
import { Popover } from "@base-ui/react/popover"
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronsUpDownIcon, SearchIcon } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { useT } from "@/components/i18n"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { num } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { cn } from "@/lib/utils"

type Entry = { id: string; label: string; platform?: string }
type AccountLink = Entry & { href: string }
const PAGE_SIZE = 6

const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/^@/, "").toLowerCase()

function AccountResults<T extends Entry>({
  accounts, renderAccount, alwaysSearch, searchRef,
}: {
  accounts: T[]
  renderAccount: (item: T) => ReactNode
  alwaysSearch?: boolean
  searchRef?: React.RefObject<HTMLInputElement | null>
}) {
  const { t, locale } = useT()
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  const words = normalize(query).split(/\s+/).filter(Boolean)
  const matches = words.length ? accounts.filter((account) => {
    const description = normalize(`${account.label} ${account.platform ?? ""}`)
    return words.every((word) => description.includes(word))
  }) : accounts
  const lastPage = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1)
  const current = Math.min(page, lastPage)
  const start = current * PAGE_SIZE
  return (
    <div className="grid min-w-0 gap-2">
      {(alwaysSearch || accounts.length > PAGE_SIZE) && (
        <div className="relative">
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            type="search"
            aria-label={t.common.searchAccounts}
            placeholder={t.common.searchAccounts}
            className="min-h-11 pl-9"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(0)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault()
            }}
          />
        </div>
      )}
      {matches.length ? (
        <ul className="grid min-w-0 gap-1">
          {matches.slice(start, start + PAGE_SIZE).map((account) => <li key={account.id} className="min-w-0">{renderAccount(account)}</li>)}
        </ul>
      ) : <p role="status" className="px-2 py-3 text-sm text-muted-foreground">{t.common.noMatchingAccounts}</p>}
      {lastPage > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-1">
          <span role="status" className="pl-2 text-xs text-muted-foreground tabular-nums">
            {fmt(t.common.accountRange, { from: num(start + 1, locale), to: num(Math.min(start + PAGE_SIZE, matches.length), locale), total: num(matches.length, locale) })}
          </span>
          <div className="flex">
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t.common.previousAccounts} disabled={current === 0} onClick={() => setPage(current - 1)}>
              <ArrowLeftIcon aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t.common.nextAccounts} disabled={current === lastPage} onClick={() => setPage(current + 1)}>
              <ArrowRightIcon aria-hidden />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function PlatformIcon({ name }: { name?: string }) {
  const channel = name?.toLowerCase()
  if (channel === "facebook" || channel === "instagram" || channel === "whatsapp" || channel === "threads") {
    return <ChannelBadge channel={channel} />
  }
  return null
}

export function AccountPicker({ accounts, currentId }: { accounts: AccountLink[]; currentId: string }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const current = accounts.find((account) => account.id === currentId)
  if (!current) return null
  const caption = (
    <span className="grid min-w-0 gap-0.5">
      <span className="max-w-full truncate font-semibold" title={current.label}>{current.label}</span>
      {current.platform && <span className="truncate text-xs font-normal text-muted-foreground">{current.platform}</span>}
    </span>
  )
  if (accounts.length === 1) return <div className="flex min-w-0 items-center gap-2 px-1 text-sm"><PlatformIcon name={current.platform} />{caption}</div>
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-fit max-w-full gap-2.5 px-3 py-1.5 text-left sm:max-w-80")}>
        <span className="sr-only">{t.common.chooseAccount}</span>
        <PlatformIcon name={current.platform} />
        {caption}
        <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup
            initialFocus={searchRef}
            className="max-h-[var(--available-height)] w-84 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-pop outline-none"
          >
            <Popover.Title className="sr-only">{t.common.chooseAccount}</Popover.Title>
            <AccountResults
              accounts={accounts}
              alwaysSearch
              searchRef={searchRef}
              renderAccount={(account) => (
                <Link
                  href={account.href}
                  prefetch={false}
                  scroll={false}
                  onClick={() => setOpen(false)}
                  aria-current={account.id === currentId ? "page" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted aria-[current=page]:bg-brand-subtle"
                >
                  <PlatformIcon name={account.platform} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-medium wrap-anywhere">{account.label}</span>
                    {account.platform && <span className="text-xs text-muted-foreground">{account.platform}</span>}
                  </span>
                  {account.id === currentId && <CheckIcon className="size-4 shrink-0" aria-hidden />}
                </Link>
              )}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function AccountDirectory({ accounts, alwaysSearch }: {
  accounts: (Entry & { content: ReactNode })[]
  alwaysSearch?: boolean
}) {
  return <AccountResults accounts={accounts} alwaysSearch={alwaysSearch} renderAccount={(account) => account.content} />
}
