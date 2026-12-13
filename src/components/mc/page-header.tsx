import type { ReactNode } from "react"

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="grid min-w-0 flex-1 basis-80 gap-2">
        <h1 className="text-[clamp(1.55rem,2.5vw,2rem)] leading-[1.22] font-bold tracking-[-0.04em] wrap-anywhere">{title}</h1>
        {description && <p className="max-w-[74ch] text-pretty text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {action}
    </header>
  )
}

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] min-w-0 max-w-[var(--tk-layout-content-max)] content-start gap-5 px-4 py-5 sm:px-6 md:py-7 xl:px-9 xl:gap-6">{children}</main>
}
