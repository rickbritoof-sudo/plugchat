import { Suspense } from "react"
import { Logo } from "@/components/mc/logo"
import { SideNav } from "@/components/mc/side-nav"
import { listAccounts, unreadTotal } from "@/server/queries"
import { requireUser } from "@/server/session"
import { logout } from "./actions"

async function Nav() {
  const user = await requireUser()
  const [accounts, unread] = await Promise.all([listAccounts(user.id), unreadTotal(user.id)])
  const acc = accounts[0]
  return (
    <SideNav
      username={acc ? `@${acc.username}` : (user.name ?? user.email.split("@")[0])}
      picture={acc?.profile_pic_url ?? null}
      email={user.email}
      unread={unread}
      logout={logout}
    />
  )
}

function NavSkeleton() {
  return (
    <div className="hidden h-svh w-[var(--tk-layout-sidebar)] shrink-0 border-r border-border/80 bg-card/80 md:block">
      <div className="flex h-[var(--tk-layout-header)] items-center px-5">
        <Logo size="sm" />
      </div>
    </div>
  )
}

export default function AppLayout({ children }: LayoutProps<"/[lang]">) {
  return (
    <div className="relative isolate md:flex md:min-h-svh">
      <Suspense fallback={<NavSkeleton />}>
        <Nav />
      </Suspense>
      <div className="flex min-h-svh min-w-0 flex-1 flex-col">
        {children}
      </div>
    </div>
  )
}
