import Link from "next/link"
import {
  FileTextIcon,
  GlobeIcon,
  ImageIcon,
  LayersIcon,
  LayoutGridIcon,
  MailIcon,
  MegaphoneIcon,
  MusicIcon,
  NewspaperIcon,
  PrinterIcon,
  RepeatIcon,
  ScrollTextIcon,
  SparklesIcon,
  SquareIcon,
  VideoIcon,
  Wand2Icon,
} from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CardImage } from "@/components/estudio/card-image"
import type { Messages } from "@/lib/i18n"
import {
  ARTE_ANIMADA,
  FILTROS,
  abreFluxo,
  itensDoFiltro,
  rotaDoItem,
  type Filtro,
  type ItemCatalogo,
  type ItemId,
} from "@/lib/estudio/catalogo"

const ICONE: Record<ItemId, typeof ImageIcon> = {
  post: ImageIcon,
  carrossel: LayoutGridIcon,
  quadrado: SquareIcon,
  panorama: ImageIcon,
  banner: SparklesIcon,
  campanha: MegaphoneIcon,
  fotos: ImageIcon,
  editavel: LayersIcon,
  adaptar: RepeatIcon,
  texto: FileTextIcon,
  fio: ScrollTextIcon,
  email: MailIcon,
  site: GlobeIcon,
  video: VideoIcon,
  reels: RepeatIcon,
  musica: MusicIcon,
  cartaz: PrinterIcon,
  flyer: PrinterIcon,
  encarte: NewspaperIcon,
}

/** Two labels per card, keyed by id so a new card cannot ship without a name. */
function rotulos(t: Messages, id: ItemId): [string, string] {
  const e = t.estudio
  switch (id) {
    case "post":
      return [e.catPost, e.catPostDesc]
    case "carrossel":
      return [e.catCarrossel, e.catCarrosselDesc]
    case "quadrado":
      return [e.catQuadrado, e.catQuadradoDesc]
    case "panorama":
      return [e.catPanorama, e.catPanoramaDesc]
    case "banner":
      return [e.catBanner, e.catBannerDesc]
    case "campanha":
      return [e.catCampanha, e.catCampanhaDesc]
    case "fotos":
      return [e.catFotos, e.catFotosDesc]
    case "editavel":
      return [e.catEditavel, e.catEditavelDesc]
    case "adaptar":
      return [e.catAdaptar, e.catAdaptarDesc]
    case "texto":
      return [e.catTexto, e.catTextoDesc]
    case "fio":
      return [e.catFio, e.catFioDesc]
    case "email":
      return [e.catEmail, e.catEmailDesc]
    case "site":
      return [e.catSite, e.catSiteDesc]
    case "video":
      return [e.catVideo, e.catVideoDesc]
    case "reels":
      return [e.catReels, e.catReelsDesc]
    case "musica":
      return [e.catMusica, e.catMusicaDesc]
    case "cartaz":
      return [e.catCartaz, e.catCartazDesc]
    case "flyer":
      return [e.catFlyer, e.catFlyerDesc]
    case "encarte":
      return [e.catEncarte, e.catEncarteDesc]
  }
}

const NOME_FILTRO: Record<Filtro, keyof Messages["estudio"]> = {
  todos: "filtroTodos",
  imagem: "filtroImagem",
  texto: "filtroTexto",
  video: "filtroVideo",
  impresso: "filtroImpresso",
}

/** Keeps the typed idea and the chosen card alive while the person changes tabs. */
export function linkDoFiltro(filtro: Filtro, q: string, tipo: ItemId | null): string {
  const p = new URLSearchParams()
  if (filtro !== "todos") p.set("filtro", filtro)
  if (q.trim()) p.set("q", q.trim().slice(0, 240))
  if (tipo) p.set("tipo", tipo)
  const s = p.toString()
  return s ? `/estudio?${s}` : "/estudio"
}

export function Catalogo({
  t,
  filtro,
  q,
  tipo,
  marcas,
  imagens = {},
}: {
  t: Messages
  filtro: Filtro
  q: string
  tipo: ItemCatalogo | null
  marcas: { id: string; name: string }[]
  /** Card art already generated, keyed by card id. A missing key is generated on demand. */
  imagens?: Partial<Record<ItemId, string>>
}) {
  const e = t.estudio
  const itens = itensDoFiltro(filtro)
  // One brand is the common case: the card can open the piece directly.
  const unica = marcas.length === 1 ? marcas[0] : null

  return (
    <section className="grid gap-4">
      <div className="grid gap-1.5">
        <h2 className="text-xl font-bold">{e.hubTitle}</h2>
        <p className="text-sm text-muted-foreground">{e.hubDescription}</p>
      </div>

      <form action="/estudio" method="get" className="flex flex-wrap gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={240}
          placeholder={e.hubPlaceholder}
          aria-label={e.hubTitle}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {tipo && <input type="hidden" name="tipo" value={tipo.id} />}
        {filtro !== "todos" && <input type="hidden" name="filtro" value={filtro} />}
        <button type="submit" className={buttonVariants({ size: "sm" })}>
          {e.hubSubmit}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map((f) => {
          const ativo = f === filtro
          return (
            <Link
              key={f}
              href={linkDoFiltro(f, q, tipo?.id ?? null)}
              aria-current={ativo ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                ativo
                  ? "border-foreground/20 bg-foreground text-background"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {e[NOME_FILTRO[f]]}
            </Link>
          )
        })}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
        {itens.map((i) => {
          const [nome, desc] = rotulos(t, i.id)
          const Icone = ICONE[i.id]
          const pronto = abreFluxo(i)
          const destino = pronto
            ? unica
              ? rotaDoItem(unica.id, i, q)
              : linkDoFiltro(filtro, q, i.id)
            : null

          const corpo = (
            <>
              <span className="relative block">
                <CardImage
                  item={i.id}
                  alt={nome}
                  initialSrc={imagens[i.id]}
                  animacao={ARTE_ANIMADA[i.id]}
                  fallback={<Icone className="size-6" aria-hidden />}
                />
                {!pronto && (
                  <span className="absolute right-2 top-2 rounded-full border border-border bg-background/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {e.hubSoon}
                  </span>
                )}
              </span>
              <span className="grid gap-1 px-3 pb-3">
                <span className="text-sm font-bold">{nome}</span>
                <span className="line-clamp-2 text-xs text-muted-foreground">{desc}</span>
              </span>
            </>
          )

          return destino ? (
            <Link
              key={i.id}
              href={destino}
              className="workspace-surface flex flex-col overflow-hidden p-0 transition-colors hover:border-foreground/20 hover:bg-muted/40"
            >
              {corpo}
            </Link>
          ) : (
            <div key={i.id} aria-disabled className="workspace-surface flex flex-col overflow-hidden p-0 opacity-55">
              {corpo}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Shown above the brand list once a card (or an idea) was chosen. */
export function EscolhaMarca({
  t,
  tipo,
  q,
  banners = {},
}: {
  t: Messages
  tipo: ItemCatalogo | null
  q: string
  /** Wide card art for the chosen format, when one was generated. */
  banners?: Partial<Record<ItemId, string>>
}) {
  const titulo = tipo ? rotulos(t, tipo.id)[0] : t.estudio.hubSearchTitle
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        {tipo && (
          <CardImage
            item={tipo.id}
            tipo="banner"
            alt={titulo}
            initialSrc={banners[tipo.id]}
            fallback={<Wand2Icon className="size-4" aria-hidden />}
            className="hidden h-12 w-28 shrink-0 sm:grid"
          />
        )}
        <div className="grid min-w-0 gap-0.5">
          <p className="text-sm font-semibold">{t.estudio.hubPickTitle.replace("{tipo}", titulo)}</p>
          <p className="line-clamp-1 text-xs text-muted-foreground">{q.trim() || t.estudio.hubPickText}</p>
        </div>
      </div>
      <Link href="/estudio" className={buttonVariants({ size: "sm", variant: "ghost" })}>
        {t.estudio.hubClear}
      </Link>
    </div>
  )
}
