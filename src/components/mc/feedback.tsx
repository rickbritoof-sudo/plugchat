import type { ComponentType, ReactNode } from "react"
import { CircleCheckIcon, InfoIcon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Illustration, type IllustrationName } from "@/components/mc/illustrations"

const BANNER = {
  info: { icon: InfoIcon, className: "bg-muted text-foreground", role: "status" },
  success: { icon: CircleCheckIcon, className: "bg-success-subtle text-success", role: "status" },
  warning: { icon: TriangleAlertIcon, className: "bg-warning-subtle text-warning", role: "status" },
  danger: { icon: OctagonXIcon, className: "bg-danger-subtle text-destructive", role: "alert" },
} as const

export function Banner({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: keyof typeof BANNER
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  const b = BANNER[tone]
  const Icon = b.icon
  return (
    <div role={b.role} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-current/15 px-4 py-2.5", b.className)}>
      <Icon className="size-4 shrink-0" aria-hidden />
      <div className="grid min-w-0 flex-1 basis-36 gap-0.5 wrap-anywhere">
        <p className="text-sm font-semibold">{title}</p>
        {children && <div className="text-sm text-foreground">{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  illustration,
}: {
  icon: ComponentType<{ className?: string }>
  /** Line drawing shown instead of the small icon. */
  illustration?: IllustrationName
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="workspace-surface grid grid-cols-[minmax(0,1fr)] justify-items-center gap-2 px-5 py-10 text-center">
      {illustration ? <Illustration name={illustration} className="mb-2" /> : <Icon className="size-8 text-muted-foreground" aria-hidden />}
      <p className="font-heading text-lg font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-2 max-w-full">{action}</div>}
    </div>
  )
}
