import Link from "next/link"
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { fmt } from "@/lib/i18n/locale"
import { getT } from "@/server/i18n"

export async function ListPagination({ page, label, previous, next }: {
  page: number
  label: string
  previous?: string
  next?: string
}) {
  if (!previous && !next) return null
  const { t } = await getT()
  const button = buttonVariants({ variant: "ghost", size: "icon", className: "size-11" })
  return (
    <nav aria-label={label} className="flex shrink-0 items-center justify-center gap-2 border-t border-border bg-card p-1">
      {previous && (
        <Link href={previous} className={button} aria-label={t.common.previousPage} prefetch={false}>
          <ArrowLeftIcon aria-hidden />
        </Link>
      )}
      <span className="text-xs text-muted-foreground tabular-nums">{fmt(t.common.pageNumber, { n: page })}</span>
      {next && (
        <Link href={next} className={button} aria-label={t.common.nextPage} prefetch={false}>
          <ArrowRightIcon aria-hidden />
        </Link>
      )}
    </nav>
  )
}
