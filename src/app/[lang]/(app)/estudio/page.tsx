import Link from "next/link"
import { Suspense } from "react"
import { PaletteIcon, Wand2Icon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { buttonVariants } from "@/components/ui/button"
import { Page, PageHeader } from "@/components/mc/page-header"
import { EmptyState } from "@/components/mc/feedback"
import { Catalogo, EscolhaMarca } from "@/components/estudio/catalogo"
import { getDb } from "@/server/db"
import { cartoesSalvos } from "@/server/estudio/card-images"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { listBrandKits, type KitView } from "@/server/brand-kits"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { fmt } from "@/lib/i18n/locale"
import {
  abreFluxo,
  itemPorId,
  rotaDoItem,
  tipoDoFiltro,
  type ItemCatalogo,
} from "@/lib/estudio/catalogo"
import type { Messages } from "@/lib/i18n"
import { MarcaDialogo, type ContaLigavel } from "./marca-dialogo"

export const generateMetadata = pageTitle((t) => t.estudio.title)

/** One colour chip. A hairline ring keeps it readable on light and dark. */
function Swatches({ cores }: { cores: KitView["colors"] }) {
  return (
    <span className="flex h-10 overflow-hidden rounded-lg ring-1 ring-foreground/10" aria-hidden>
      {[cores.primary, cores.secondary, cores.accent].map((cor, i) => (
        <span key={i} className="h-full flex-1 first:flex-2" style={{ backgroundColor: cor }} />
      ))}
    </span>
  )
}

function MarcaCard({
  kit,
  contas,
  t,
  alvo,
  ideia,
}: {
  kit: KitView
  contas: ContaLigavel[]
  t: Messages
  /** Set once a card (or a typed idea) was chosen: the button creates that piece. */
  alvo: ItemCatalogo | null
  ideia: string
}) {
  const porId = new Map(contas.map((c) => [c.id, c]))
  const ligadas = kit.accounts.map((id) => porId.get(id)).filter((c): c is ContaLigavel => Boolean(c))
  const criar = alvo && abreFluxo(alvo) ? alvo : null
  return (
    <article className="workspace-surface flex flex-col gap-3 p-4 wrap-anywhere">
      <Swatches cores={kit.colors} />
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 className="text-lg font-bold">{kit.name}</h2>
          <p className="text-xs text-muted-foreground">
            {[kit.sector, kit.tone].filter(Boolean).join(" · ") || t.estudio.dialogTitle}
          </p>
        </div>
      </div>

      {kit.description && <p className="line-clamp-2 text-sm text-muted-foreground">{kit.description}</p>}

      <div className="grid gap-1 text-xs text-muted-foreground">
        <p>{fmt(t.estudio.formalityValue, { n: kit.formality })}</p>
        {ligadas.length > 1 ? (
          <details>
            <summary className="w-fit cursor-pointer py-2 font-semibold text-link hover:underline">
              {fmt(t.estudio.accountsLinked, { n: ligadas.length })}
            </summary>
            <ul className="max-h-36 divide-y divide-border overflow-y-auto overscroll-contain">
              {ligadas.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-1 py-2">
                  <span className="font-medium text-foreground">{accountLabel(c.username, c.platform)}</span>
                  {accountChannel(c.platform)}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p>{ligadas.length ? accountLabel(ligadas[0].username, ligadas[0].platform) : t.estudio.noAccountsLinked}</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-xs text-muted-foreground">{kit.language.toUpperCase()}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <MarcaDialogo kit={kit} contas={contas} />
          <Link
            href={criar ? rotaDoItem(kit.id, criar, ideia) : `/estudio/${kit.id}`}
            className={buttonVariants({ size: "sm" })}
          >
            <Wand2Icon />
            {t.estudio.piece}
          </Link>
        </div>
      </div>
    </article>
  )
}

async function Estudio({ searchParams }: { searchParams: PageProps<"/[lang]/estudio">["searchParams"] }) {
  const sp = await searchParams
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const filtro = tipoDoFiltro(sp.filtro)
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 240) : ""
  const tipo = itemPorId(sp.tipo)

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
  const marcas = kits.map((k) => ({ id: k.id, name: k.name }))
  const escolhendo = Boolean(tipo || q)
  // Card art already generated. One select; a missing card is fetched lazily by the browser.
  const cartoes = await cartoesSalvos(db)

  return (
    <div className="grid gap-5">
      <Catalogo t={t} filtro={filtro} q={q} tipo={tipo} marcas={marcas} imagens={cartoes.thumb} />

      {escolhendo && kits.length > 1 && (
        <EscolhaMarca t={t} tipo={tipo} q={q} banners={cartoes.banner} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">{fmt(t.estudio.brandCount, { n: kits.length })}</p>
        <MarcaDialogo kit={null} contas={listaDeContas} />
      </div>

      {kits.length === 0 ? (
        <EmptyState icon={PaletteIcon} title={t.estudio.emptyTitle} description={t.estudio.emptyText} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
          {kits.map((kit) => (
            <MarcaCard key={kit.id} kit={kit} contas={listaDeContas} t={t} alvo={tipo} ideia={q} />
          ))}
        </div>
      )}
    </div>
  )
}

export default async function EstudioPage({ searchParams }: PageProps<"/[lang]/estudio">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.title} description={t.estudio.description} />
      <Suspense fallback={<Skeleton className="h-64 bg-muted" />}>
        <Estudio searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
