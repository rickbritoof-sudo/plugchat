import Link from "next/link"
import { Suspense } from "react"
import { PaletteIcon, Wand2Icon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { buttonVariants } from "@/components/ui/button"
import { Page, PageHeader } from "@/components/mc/page-header"
import { EmptyState } from "@/components/mc/feedback"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { listBrandKits, type KitView } from "@/server/brand-kits"
import { fmt } from "@/lib/i18n/locale"
import type { Messages } from "@/lib/i18n"
import { MarcaDialogo, type ContaLigavel } from "./marca-dialogo"

export const generateMetadata = pageTitle((t) => t.estudio.title)

/** One colour chip. A hairline ring keeps it readable on light and dark. */
function Swatches({ cores }: { cores: KitView["colors"] }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {[cores.primary, cores.secondary, cores.accent].map((cor) => (
        <span key={cor} className="size-3.5 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: cor }} />
      ))}
    </span>
  )
}

function MarcaCard({ kit, contas, t }: { kit: KitView; contas: ContaLigavel[]; t: Messages }) {
  const porId = new Map(contas.map((c) => [c.id, c]))
  const ligadas = kit.accounts.map((id) => porId.get(id)).filter((c): c is ContaLigavel => Boolean(c))
  return (
    <article className="workspace-surface grid content-start gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 className="truncate text-base font-semibold">{kit.name}</h2>
          <p className="text-xs text-muted-foreground">
            {[kit.sector, kit.tone].filter(Boolean).join(" · ") || t.estudio.dialogTitle}
          </p>
        </div>
        <Swatches cores={kit.colors} />
      </div>

      {kit.description && <p className="line-clamp-2 text-sm text-muted-foreground">{kit.description}</p>}

      <div className="grid gap-1 text-xs text-muted-foreground">
        <p>{fmt(t.estudio.formalityValue, { n: kit.formality })}</p>
        <p>
          {ligadas.length
            ? ligadas.map((c) => `@${c.username}`).join(" · ")
            : t.estudio.noAccountsLinked}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-xs text-muted-foreground">{kit.language.toUpperCase()}</span>
        <div className="flex items-center gap-1.5">
          <MarcaDialogo kit={kit} contas={contas} />
          <Link href={`/estudio/${kit.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Wand2Icon />
            {t.estudio.piece}
          </Link>
        </div>
      </div>
    </article>
  )
}

async function Estudio() {
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const contas = await db.query<{ id: string; username: string; platform: string }>(
    `select id, username, platform from ig_accounts
     where user_id = $1 and platform <> 'whatsapp' order by created_at`,
    [user.id],
  )

  if (!contas.length) {
    return <EmptyState icon={PaletteIcon} title={t.estudio.emptyTitle} description={t.estudio.noAccounts} />
  }

  const kits = await listBrandKits(db, { userId: user.id, keyId: null, keyName: "panel" })
  const listaDeContas: ContaLigavel[] = contas.map((c) => ({ id: c.id, username: c.username, platform: c.platform }))

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{fmt(t.estudio.brandCount, { n: kits.length })}</p>
        <MarcaDialogo kit={null} contas={listaDeContas} />
      </div>

      {kits.length === 0 ? (
        <EmptyState icon={PaletteIcon} title={t.estudio.emptyTitle} description={t.estudio.emptyText} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {kits.map((kit) => (
            <MarcaCard key={kit.id} kit={kit} contas={listaDeContas} t={t} />
          ))}
        </div>
      )}
    </div>
  )
}

export default async function EstudioPage() {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.title} description={t.estudio.description} />
      <Suspense fallback={<Skeleton className="h-64 bg-muted" />}>
        <Estudio />
      </Suspense>
    </Page>
  )
}
