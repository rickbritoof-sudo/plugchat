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
} from "lucide-react"
import { CardImage } from "@/components/estudio/card-image"
import type { Messages } from "@/lib/i18n"
import {
  ARTE_ANIMADA,
  CATALOGO,
  abreFluxo,
  rotaDoItem,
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
export function rotulos(t: Messages, id: ItemId): [string, string] {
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

/**
 * The compact shortcut strip under the hub table. Every catalog card stays reachable in one
 * click: built cards open their flow with the selected brand and the typed idea; cards that
 * are still a promise keep the "soon" badge and stay visible. With no brand selected the
 * cards render dimmed so the strip never links to a route without an owner.
 */
export function Atalhos({
  t,
  marcaId,
  ideia,
  imagens = {},
}: {
  t: Messages
  marcaId: string | null
  /** The idea typed in the hub table travels with the shortcut. */
  ideia: string
  /** Card art already generated, keyed by card id. A missing key is generated on demand. */
  imagens?: Partial<Record<ItemId, string>>
}) {
  const e = t.estudio
  return (
    <section aria-labelledby="atalhos-title" className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="grid gap-0.5">
          <h2 id="atalhos-title" className="text-lg font-semibold tracking-[-0.02em]">
            {e.mesaShortcuts}
          </h2>
          <p className="text-xs text-muted-foreground">
            {marcaId ? e.mesaShortcutsHint : e.mesaNoBrandShortcuts}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {CATALOGO.map((i) => {
          const [nome, desc] = rotulos(t, i.id)
          const Icone = ICONE[i.id]
          const pronto = abreFluxo(i)
          const destino = pronto && marcaId ? rotaDoItem(marcaId, i, ideia) : null

          const corpo = (
            <>
              <span className="relative block">
                <CardImage
                  item={i.id}
                  alt={nome}
                  initialSrc={imagens[i.id]}
                  animacao={ARTE_ANIMADA[i.id]}
                  fallback={<Icone className="size-5" aria-hidden />}
                  className="rounded-none border-b border-border"
                />
                {!pronto && (
                  <span className="absolute top-1.5 right-1.5 rounded-full border border-border bg-background/90 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {e.hubSoon}
                  </span>
                )}
              </span>
              <span className="grid gap-0.5 px-2.5 pt-2 pb-2.5">
                <span className="truncate text-xs font-semibold leading-snug">{nome}</span>
                <span className="line-clamp-1 text-[11px] leading-snug text-muted-foreground">{desc}</span>
              </span>
            </>
          )

          return destino ? (
            <Link
              key={i.id}
              href={destino}
              className="workspace-surface flex min-w-0 flex-col overflow-hidden p-0 transition-colors hover:border-foreground/20 hover:bg-muted/40"
            >
              {corpo}
            </Link>
          ) : (
            <div
              key={i.id}
              aria-disabled
              className="workspace-surface flex min-w-0 flex-col overflow-hidden p-0 opacity-55"
            >
              {corpo}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Kept as an alias so older imports keep compiling. */
export const Catalogo = Atalhos

export type { ItemCatalogo }
