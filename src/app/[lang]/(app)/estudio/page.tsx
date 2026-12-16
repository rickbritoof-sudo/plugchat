import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { Page } from "@/components/mc/page-header"
import { Mesa, type MesaEstilo } from "@/components/estudio/mesa"
import { getDb } from "@/server/db"
import { cartoesSalvos } from "@/server/estudio/card-images"
import { restantes } from "@/server/estudio/jobs"
import { pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { listBrandKits } from "@/server/brand-kits"
import type { ContaLigavel } from "./marca-dialogo"

export const generateMetadata = pageTitle((t) => t.estudio.title)

async function Estudio({ searchParams }: { searchParams: PageProps<"/[lang]/estudio">["searchParams"] }) {
  const sp = await searchParams
  const user = await requireUser()
  const db = await getDb()

  const contas = await db.query<{ id: string; username: string; platform: string }>(
    `select id, username, platform from ig_accounts
     where user_id = $1 and platform <> 'whatsapp' order by created_at`,
    [user.id],
  )
  const kits = await listBrandKits(db, { userId: user.id, keyId: null, keyName: "panel" })
  const listaDeContas: ContaLigavel[] = contas.map((c) => ({ id: c.id, username: c.username, platform: c.platform }))

  const idsDasMarcas = kits.map((k) => k.id)
  const estilos = idsDasMarcas.length
    ? await db.query<MesaEstilo>(
        `select id, brand_kit_id, name, is_default from brand_styles
          where brand_kit_id = any($1::uuid[]) order by is_default desc, name`,
        [idsDasMarcas],
      )
    : []

  // The ceiling is per account: count only the accounts that wear a brand, in one batch.
  const idsDasContas = [...new Set(kits.flatMap((k) => k.accounts))]
  const restantesPorConta: Record<string, number> = {}
  await Promise.all(
    idsDasContas.map(async (id) => {
      restantesPorConta[id] = await restantes(db, id)
    }),
  )

  // Card art already generated. One select; a missing card is fetched lazily by the browser.
  const cartoes = await cartoesSalvos(db)
  const marcaInicial = typeof sp.marca === "string" ? sp.marca : null
  const ideiaInicial = typeof sp.q === "string" ? sp.q.trim().slice(0, 240) : ""

  return (
    <Mesa
      marcas={kits}
      contas={listaDeContas}
      estilos={estilos}
      restantesPorConta={restantesPorConta}
      imagens={cartoes.thumb}
      marcaInicial={marcaInicial}
      ideiaInicial={ideiaInicial}
    />
  )
}

export default async function EstudioPage({ searchParams }: PageProps<"/[lang]/estudio">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Estudio searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
