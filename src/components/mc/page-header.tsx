import type { ReactNode } from "react"

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border pb-4 sm:pb-5">
      <div className="grid min-w-0 gap-1.5">
        <h1 className="text-[1.5rem] leading-tight font-bold tracking-tight wrap-anywhere sm:text-[1.875rem]">{title}</h1>
        {description && <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {action}
    </header>
  )
}

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] min-w-0 max-w-[var(--tk-layout-content-max)] content-start gap-5 px-4 py-5 sm:px-6 md:py-8 xl:px-9 xl:gap-6">{children}</main>
}
