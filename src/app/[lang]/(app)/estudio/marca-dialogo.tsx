"use client"

// The brand dialog, in five steps.
//
// The order is the order of the work: the client hands over the documents, the studio reads
// them, and the owner corrects what the reading got wrong. Every field shows where its value
// came from, because a generated brand is only trustworthy when it can be audited.
//
// The dialog uploads before the kit exists — the routes accept a null kit and the create
// transaction claims the unclaimed pile. That is what lets the first brand be generated from
// its briefing instead of typed and then compared.

import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"
import { ArchiveIcon, LayersIcon, PaletteIcon, PlusIcon, SparklesIcon, Trash2Icon, WandSparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AccountDirectory } from "@/components/mc/account-picker"
import { OpsEmpty, OpsPill } from "@/components/mc/ops"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { useT } from "@/components/i18n"
import { FORMATOS, type Cores, type Marca } from "@/lib/brand-contract"
import type { Local, Proveniencia } from "@/lib/estudio/derivar"
import { fmt } from "@/lib/i18n/locale"
import { analisarMarcaAction, arquivarMarcaAction, salvarMarcaAction, type Analise, type Result } from "./acoes"
import { Campo, Cor } from "./marca-campos"
import { Arquivos, Logo, useLogo, useReferencias } from "./marca-referencias"

/** The dialog reads only what it edits: the parsed kit plus the accounts wearing it. */
export type KitInicial = Marca & { accounts: string[]; origem?: Proveniencia }
export type ContaLigavel = { id: string; username: string; platform: string }

type Form = {
  name: string
  description: string
  sector: string
  website: string
  instagramHandle: string
  language: string
  objective: string
  uniqueValue: string
  products: string
  idealCustomer: string
  painPoints: string
  desires: string
  objections: string
  personality: string
  tone: string
  formality: number
  wordsUse: string
  wordsAvoid: string
  colors: Cores
  visualStyle: string
  visualDescription: string
  designDirectives: string
  zonas: Record<"feed" | "square" | "wide", { top: number; bottom: number; left: number; right: number }>
  accountIds: string[]
  locations: Local[]
  logoId: string | null
}

const VAZIO: Form = {
  name: "", description: "", sector: "", website: "", instagramHandle: "",
  language: "pt", objective: "engage", uniqueValue: "", products: "",
  idealCustomer: "", painPoints: "", desires: "", objections: "", personality: "",
  tone: "", formality: 3,
  wordsUse: "", wordsAvoid: "",
  colors: { primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" },
  visualStyle: "", visualDescription: "", designDirectives: "",
  zonas: {
    feed: { top: 0, bottom: 0, left: 0, right: 0 },
    square: { top: 0, bottom: 0, left: 0, right: 0 },
    wide: { top: 0, bottom: 0, left: 0, right: 0 },
  },
  accountIds: [],
  locations: [],
  logoId: null,
}

const texto = (v: string | null) => v ?? ""

function inicialDe(kit: KitInicial): Form {
  return {
    name: kit.name,
    description: texto(kit.description),
    sector: texto(kit.sector),
    website: texto(kit.website),
    instagramHandle: texto(kit.instagram_handle),
    language: kit.language,
    objective: kit.objective,
    uniqueValue: texto(kit.unique_value),
    products: texto(kit.products),
    idealCustomer: texto(kit.ideal_customer),
    painPoints: texto(kit.pain_points),
    desires: texto(kit.desires),
    objections: texto(kit.objections),
    personality: texto(kit.personality),
    tone: texto(kit.tone),
    formality: kit.formality,
    wordsUse: texto(kit.words_use),
    wordsAvoid: texto(kit.words_avoid),
    colors: kit.colors,
    visualStyle: texto(kit.visual_style),
    visualDescription: texto(kit.visual_description),
    designDirectives: kit.design_directives.join("\n"),
    zonas: {
      feed: { ...VAZIO.zonas.feed, ...(kit.safe_zones.feed ?? {}) },
      square: { ...VAZIO.zonas.square, ...(kit.safe_zones.square ?? {}) },
      wide: { ...VAZIO.zonas.wide, ...(kit.safe_zones.wide ?? {}) },
    },
    accountIds: kit.accounts,
    locations: kit.locations ?? [],
    logoId: kit.logo_id ?? null,
  }
}

export function MarcaDialogo({ kit, contas }: { kit: KitInicial | null; contas: ContaLigavel[] }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant={kit ? "outline" : "default"} size={kit ? "sm" : "default"}>
            {kit ? <PaletteIcon /> : <PlusIcon />}
            {kit ? t.estudio.openDialog : t.estudio.newBrand}
          </Button>
        }
      />
      <DialogContent className="grid max-h-[92svh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{kit ? t.estudio.editBrand : t.estudio.dialogNewTitle}</DialogTitle>
          <DialogDescription>{kit ? t.estudio.dialogEditDescription : t.estudio.dialogDescription}</DialogDescription>
        </DialogHeader>
        {open && <Corpo kit={kit} contas={contas} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function Corpo({ kit, contas, onDone }: { kit: KitInicial | null; contas: ContaLigavel[]; onDone: () => void }) {
  const { t } = useT()
  const [form, setForm] = useState<Form>(kit ? inicialDe(kit) : VAZIO)
  const [origem, setOrigem] = useState<Proveniencia>(kit?.origem ?? {})
  const [editados, setEditados] = useState<string[]>([])
  const [pending, start] = useTransition()
  const [derivando, setDerivando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [leitura, setLeitura] = useState<{ arquivos: number; caracteres: number } | null>(null)

  const referencias = useReferencias(kit?.id ?? null)
  const logo = useLogo(kit?.id ?? null, kit?.logo_id ?? null)

  /** A typed value always wins, and the badge says so from the first keystroke. */
  const marcarManual = (campo: string) => {
    setEditados((atual) => (atual.includes(campo) ? atual : [...atual, campo]))
    setOrigem((o) => ({ ...o, [campo]: { fonte: "manual" } }))
  }

  const set = <K extends keyof Form>(chave: K, valor: Form[K], manual = true) => {
    setForm((f) => ({ ...f, [chave]: valor }))
    if (manual && chave !== "accountIds" && chave !== "language" && chave !== "objective" && chave !== "zonas") {
      marcarManual(String(chave))
    }
  }

  const setZona = (formato: keyof Form["zonas"], lado: "top" | "bottom" | "left" | "right", valor: string) =>
    setForm((f) => ({
      ...f,
      zonas: { ...f.zonas, [formato]: { ...f.zonas[formato], [lado]: Math.max(0, Math.min(35, Math.round(Number(valor) || 0))) } },
    }))

  const camposDerivaveis = useMemo(() => new Set<string>(editados), [editados])

  const aplicar = (r: Analise) => {
    // A name typed by the owner always wins; the brief's title only fills the empty field.
    const semNome = !form.name.trim()
    const sugerido = semNome ? r.nomeSugerido : null
    setForm((f) => {
      const proximo = { ...f }
      if (sugerido) proximo.name = sugerido
      for (const [chave, valor] of Object.entries(r.campos)) {
        if (chave === "locations" && Array.isArray(valor)) {
          proximo.locations = valor as Local[]
          continue
        }
        if (chave === "colors" && valor && typeof valor === "object" && !Array.isArray(valor)) {
          proximo.colors = valor as Cores
          continue
        }
        if (chave === "formality") {
          proximo.formality = Number(valor) || f.formality
          continue
        }
        if (chave in proximo) {
          ;(proximo as Record<string, unknown>)[chave] = valor
        }
      }
      return proximo
    })
    setOrigem(sugerido
      ? { ...r.origem, name: { fonte: "arquivo", nota: "título do documento" } }
      : r.origem)
  }

  const derivar = () => {
    setErro(null)
    if (!referencias.lista.length) {
      toast.error(t.estudio.deriveNoFiles)
      return
    }
    setDerivando(true)
    void (async () => {
      try {
        const atuais: Record<string, string | number | Local[] | Cores> = {}
        for (const campo of camposDerivaveis) {
          const valor = (form as unknown as Record<string, unknown>)[campo]
          if (typeof valor === "string" || typeof valor === "number") atuais[campo] = valor
        }
        // The current addresses are always part of the "already answered" set: a fill never
        // moves a counter the owner typed.
        const r = await analisarMarcaAction(kit?.id ?? null, {
          nome: form.name,
          language: form.language,
          coresDoLogo: logo.paleta ?? null,
          atuais: { ...atuais, locations: form.locations, colors: form.colors },
          editados,
          origemAtual: origem,
          usarIA: true,
        })
        if (!r.ok) {
          if (r.code === "no_files") toast.error(t.estudio.deriveNoFiles)
          else setErro(r.error)
          return
        }
        aplicar(r)
        setLeitura(r.leitura)
        if (r.preenchidos.length) {
          toast.success(fmt(t.estudio.deriveDone, { n: r.preenchidos.length, files: r.leitura.arquivos }))
        } else {
          toast.message(t.estudio.deriveNothing)
        }
      } finally {
        setDerivando(false)
      }
    })()
  }

  const limparGerado = () => {
    const derivados = Object.entries(origem)
      .filter(([campo, o]) => o.fonte !== "manual" && !editados.includes(campo))
      .map(([campo]) => campo)
    if (!derivados.length) {
      toast.message(t.estudio.deriveNothing)
      return
    }
    setForm((f) => {
      const proximo: Form = { ...f }
      for (const campo of derivados) {
        if (campo === "locations") proximo.locations = []
        else if (typeof (proximo as unknown as Record<string, unknown>)[campo] === "string") {
          ;(proximo as unknown as Record<string, unknown>)[campo] = ""
        } else if (campo === "formality") proximo.formality = 3
      }
      return proximo
    })
    setOrigem((o) => {
      const proximo = { ...o }
      for (const campo of derivados) delete proximo[campo]
      return proximo
    })
    setLeitura(null)
    toast.success(t.estudio.deriveCleared)
  }

  const rodar = (fn: () => Promise<Result>) =>
    start(async () => {
      setErro(null)
      const r = await fn()
      if (r.ok) {
        toast.success(t.estudio.saved)
        onDone()
      } else {
        setErro(r.error)
      }
    })

  const salvar = () => {
    if (!form.name.trim()) {
      toast.error(t.estudio.nameRequired)
      setErro(t.estudio.nameRequired)
      return
    }
    rodar(() => {
      // A format with every side at zero is "not defined": sending zeros would pin the text
      // to the edge, which is worse than the per-format default the contract already has.
      const zonas = Object.fromEntries(
        (Object.keys(form.zonas) as (keyof Form["zonas"])[])
          .map((f) => [f, form.zonas[f]] as const)
          .filter(([, z]) => z.top || z.bottom || z.left || z.right),
      )
      return salvarMarcaAction(kit?.id ?? null, {
        name: form.name, description: form.description, sector: form.sector,
        website: form.website, instagramHandle: form.instagramHandle,
        language: form.language, objective: form.objective,
        uniqueValue: form.uniqueValue, products: form.products,
        idealCustomer: form.idealCustomer, painPoints: form.painPoints,
        desires: form.desires, objections: form.objections,
        personality: form.personality, tone: form.tone, formality: form.formality,
        wordsUse: form.wordsUse, wordsAvoid: form.wordsAvoid,
        colors: form.colors, visualStyle: form.visualStyle,
        visualDescription: form.visualDescription,
        designDirectives: form.designDirectives.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8),
        safeZones: zonas,
        accountIds: form.accountIds,
        locations: form.locations,
        logoId: form.logoId,
        origem,
      })
    })
  }

  const aplicarPaleta = () => {
    if (!logo.paleta) return
    setForm((f) => ({ ...f, colors: logo.paleta! }))
    setOrigem((o) => ({ ...o, colors: { fonte: "logo" } }))
    toast.success(t.estudio.logoPaletteApplied)
  }

  const totalChars = referencias.lista.reduce((n, r) => n + (r.status === "ready" ? r.chars : 0), 0)

  return (
    <>
      <Tabs defaultValue={kit ? "identidade" : "arquivos"} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
        <TabsList className="grid w-full grid-cols-3 rounded-lg group-data-horizontal/tabs:h-auto sm:grid-cols-5 [&>button]:min-h-10">
          <TabsTrigger value="arquivos">{t.estudio.stepFiles}</TabsTrigger>
          <TabsTrigger value="identidade">{t.estudio.tabIdentity}</TabsTrigger>
          <TabsTrigger value="voz">{t.estudio.tabVoice}</TabsTrigger>
          <TabsTrigger value="visual">{t.estudio.tabVisual}</TabsTrigger>
          <TabsTrigger value="contas">{t.estudio.tabAccounts}</TabsTrigger>
        </TabsList>

        <div className="min-h-0 overflow-y-auto px-0.5 py-3">
          <TabsContent value="arquivos">
            <div className="grid gap-5">
              <section className="grid gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">{t.estudio.filesTitle}</h3>
                  {referencias.lista.length > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {fmt(t.estudio.readingLine, { files: referencias.lista.length, chars: totalChars.toLocaleString() })}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{t.estudio.filesHint}</p>
                <Arquivos
                  referencias={referencias.lista}
                  enviando={referencias.enviando}
                  onEnviar={referencias.enviar}
                  onRemover={referencias.remover}
                />
              </section>

              <section className="grid gap-2 rounded-xl border border-border px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <WandSparklesIcon className="size-4 text-muted-foreground" aria-hidden />
                  <h3 className="text-sm font-semibold">{t.estudio.deriveTitle}</h3>
                  {leitura && (
                    <OpsPill tone="green">
                      {fmt(t.estudio.readingLine, { files: leitura.arquivos, chars: leitura.caracteres.toLocaleString() })}
                    </OpsPill>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{t.estudio.deriveHint}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" loading={derivando} onClick={derivar}>
                    <SparklesIcon />
                    {derivando ? t.estudio.deriveRunning : t.estudio.deriveRun}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={limparGerado} disabled={derivando}>
                    <LayersIcon />
                    {t.estudio.deriveClear}
                  </Button>
                </div>
              </section>
            </div>
          </TabsContent>

          <TabsContent value="identidade">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo label={t.estudio.name}>
                <Input value={form.name} maxLength={80} placeholder={t.estudio.namePlaceholder}
                  onChange={(e) => set("name", e.target.value)} autoFocus />
              </Campo>
              <Campo label={t.estudio.sector} origem={origem.sector}>
                <Input value={form.sector} maxLength={200} placeholder={t.estudio.sectorPlaceholder}
                  onChange={(e) => set("sector", e.target.value)} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo label={t.estudio.descriptionField} origem={origem.description}>
                  <Textarea value={form.description} maxLength={1200} placeholder={t.estudio.descriptionPlaceholder}
                    onChange={(e) => set("description", e.target.value)} className="min-h-16" />
                </Campo>
              </div>
              <Campo label={t.estudio.website}>
                <Input value={form.website} maxLength={300} placeholder={t.estudio.websitePlaceholder}
                  onChange={(e) => set("website", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.handle}>
                <Input value={form.instagramHandle} maxLength={60} placeholder={t.estudio.handlePlaceholder}
                  onChange={(e) => set("instagramHandle", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.language}>
                <div className="flex gap-1.5">
                  {(["pt", "es", "en"] as const).map((l) => (
                    <Button key={l} type="button" size="sm" variant={form.language === l ? "default" : "outline"}
                      onClick={() => set("language", l, false)} aria-pressed={form.language === l}>
                      {l.toUpperCase()}
                    </Button>
                  ))}
                </div>
              </Campo>
              <Campo label={t.estudio.objective}>
                <div className="flex gap-1.5">
                  <Button type="button" size="sm" variant={form.objective === "engage" ? "default" : "outline"}
                    onClick={() => set("objective", "engage", false)} aria-pressed={form.objective === "engage"}>
                    {t.estudio.objectiveEngage}
                  </Button>
                  <Button type="button" size="sm" variant={form.objective === "sell" ? "default" : "outline"}
                    onClick={() => set("objective", "sell", false)} aria-pressed={form.objective === "sell"}>
                    {t.estudio.objectiveSell}
                  </Button>
                </div>
              </Campo>

              <div className="grid gap-2 sm:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">{t.estudio.addresses}</h3>
                  <EnderecosOrigem origem={origem.locations} />
                </div>
                <p className="text-xs text-muted-foreground">{t.estudio.addressesHint}</p>
                <ul className="grid gap-2">
                  {form.locations.map((local, i) => (
                    <li key={i} className="grid gap-2 rounded-lg border border-border px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-end">
                      <div className="grid gap-1">
                        <span className="text-[0.6875rem] text-muted-foreground">{t.estudio.addressLabel}</span>
                        <Input value={local.label} maxLength={60} placeholder={t.estudio.addressLabelPlaceholder}
                          onChange={(e) => set("locations", form.locations.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                      </div>
                      <div className="grid gap-1">
                        <span className="text-[0.6875rem] text-muted-foreground">{t.estudio.addressText}</span>
                        <Input value={local.address} maxLength={240} placeholder={t.estudio.addressTextPlaceholder}
                          onChange={(e) => set("locations", form.locations.map((x, j) => (j === i ? { ...x, address: e.target.value } : x)))} />
                      </div>
                      <Button type="button" variant="ghost" size="icon" aria-label={fmt(t.estudio.addressRemove, { n: i + 1 })}
                        onClick={() => set("locations", form.locations.filter((_, j) => j !== i))}>
                        <Trash2Icon className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
                {form.locations.length < 6 && (
                  <div>
                    <Button type="button" size="sm" variant="outline"
                      onClick={() => set("locations", [...form.locations, { label: "", address: "" }])}>
                      <PlusIcon />
                      {t.estudio.addressAdd}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="voz">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo label={t.estudio.tone} origem={origem.tone}>
                <Input value={form.tone} maxLength={200} placeholder={t.estudio.tonePlaceholder}
                  onChange={(e) => set("tone", e.target.value)} />
              </Campo>
              <Campo label={fmt(t.estudio.formalityValue, { n: form.formality })} origem={origem.formality}>
                <input type="range" min={1} max={5} step={1} value={form.formality}
                  onChange={(e) => set("formality", Number(e.target.value))}
                  className="mt-2 w-full accent-primary" aria-label={t.estudio.formality} />
              </Campo>
              <Campo label={t.estudio.personality} origem={origem.personality}>
                <Input value={form.personality} maxLength={600} placeholder={t.estudio.personalityPlaceholder}
                  onChange={(e) => set("personality", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.uniqueValue} origem={origem.uniqueValue}>
                <Input value={form.uniqueValue} maxLength={600} placeholder={t.estudio.uniqueValuePlaceholder}
                  onChange={(e) => set("uniqueValue", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.products} origem={origem.products}>
                <Input value={form.products} maxLength={600} placeholder={t.estudio.productsPlaceholder}
                  onChange={(e) => set("products", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.idealCustomer} origem={origem.idealCustomer}>
                <Input value={form.idealCustomer} maxLength={600} placeholder={t.estudio.idealCustomerPlaceholder}
                  onChange={(e) => set("idealCustomer", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.painPoints} origem={origem.painPoints}>
                <Input value={form.painPoints} maxLength={600} placeholder={t.estudio.painPointsPlaceholder}
                  onChange={(e) => set("painPoints", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.desires} origem={origem.desires}>
                <Input value={form.desires} maxLength={600} placeholder={t.estudio.desiresPlaceholder}
                  onChange={(e) => set("desires", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.objections} origem={origem.objections}>
                <Input value={form.objections} maxLength={600} placeholder={t.estudio.objectionsPlaceholder}
                  onChange={(e) => set("objections", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.wordsUse} origem={origem.wordsUse}>
                <Input value={form.wordsUse} maxLength={400} placeholder={t.estudio.wordsUsePlaceholder}
                  onChange={(e) => set("wordsUse", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.wordsAvoid} origem={origem.wordsAvoid}>
                <Input value={form.wordsAvoid} maxLength={400} placeholder={t.estudio.wordsAvoidPlaceholder}
                  onChange={(e) => set("wordsAvoid", e.target.value)} />
              </Campo>
            </div>
          </TabsContent>

          <TabsContent value="visual">
            <div className="grid gap-4">
              <section className="grid gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">{t.estudio.logoTitle}</h3>
                  <ProvenienciaLogo origem={origem.colors} />
                </div>
                <Logo
                  previa={logo.previa}
                  enviando={logo.enviando}
                  paleta={logo.paleta}
                  onSubir={async (arquivo) => {
                    const r = await logo.subir(arquivo)
                    if (r.ok) set("logoId", r.id, false)
                    return r
                  }}
                  onRemover={() => {
                    logo.remover()
                    set("logoId", null, false)
                  }}
                  onAplicarPaleta={aplicarPaleta}
                />
              </section>

              <div className="grid gap-3 sm:grid-cols-3">
                <Cor label={t.estudio.colorPrimary} value={form.colors.primary}
                  onChange={(v) => set("colors", { ...form.colors, primary: v })} />
                <Cor label={t.estudio.colorSecondary} value={form.colors.secondary}
                  onChange={(v) => set("colors", { ...form.colors, secondary: v })} />
                <Cor label={t.estudio.colorAccent} value={form.colors.accent}
                  onChange={(v) => set("colors", { ...form.colors, accent: v })} />
              </div>
              <p className="-mt-1 text-xs text-muted-foreground">{t.estudio.colorHint}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label={t.estudio.visualStyle} origem={origem.visualStyle}>
                  <Input value={form.visualStyle} maxLength={200} placeholder={t.estudio.visualStylePlaceholder}
                    onChange={(e) => set("visualStyle", e.target.value)} />
                </Campo>
                <Campo label={t.estudio.visualDescription} origem={origem.visualDescription}>
                  <Input value={form.visualDescription} maxLength={600} placeholder={t.estudio.visualDescriptionPlaceholder}
                    onChange={(e) => set("visualDescription", e.target.value)} />
                </Campo>
              </div>
              <div className="grid gap-2 rounded-xl border border-border p-3">
                <p className="text-sm font-medium">{t.estudio.safeZones}</p>
                <p className="text-xs text-muted-foreground">{t.estudio.safeZonesHint}</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(([
                    ["feed", t.estudio.safeZoneFeed, FORMATOS["feed-4x5"].ratio],
                    ["square", t.estudio.safeZoneSquare, FORMATOS["feed-1x1"].ratio],
                    ["wide", t.estudio.safeZoneWide, FORMATOS["feed-191x100"].ratio],
                  ]) as const).map(([id, nome, ratio]) => (
                    <div key={id} className="grid gap-1.5">
                      <p className="text-xs font-medium">{nome} · {ratio}</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(([
                          ["top", t.estudio.zoneTop],
                          ["bottom", t.estudio.zoneBottom],
                          ["left", t.estudio.zoneLeft],
                          ["right", t.estudio.zoneRight],
                        ]) as const).map(([lado, rotulo]) => (
                          <label key={lado} className="grid gap-1">
                            <span className="text-[0.6875rem] text-muted-foreground">{rotulo}</span>
                            <Input type="number" min={0} max={35} value={form.zonas[id][lado]}
                              onChange={(e) => setZona(id, lado, e.target.value)} className="h-8 text-xs" />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <Campo label={t.estudio.designDirectives} hint={t.estudio.designDirectivesHint} origem={origem.designDirectives}>
                <Textarea value={form.designDirectives} placeholder={t.estudio.designDirectivesPlaceholder}
                  onChange={(e) => set("designDirectives", e.target.value)} className="min-h-20" />
              </Campo>
            </div>
          </TabsContent>

          <TabsContent value="contas">
            <div className="grid gap-3">
              <div>
                <p className="text-sm font-medium">{t.estudio.accounts}</p>
                <p className="text-xs text-muted-foreground">{t.estudio.accountsHint}</p>
              </div>
              {contas.length === 0 ? (
                <OpsEmpty>{t.estudio.accountsEmpty}</OpsEmpty>
              ) : (
                <AccountDirectory accounts={contas.map((c) => ({
                  id: c.id,
                  platform: accountChannel(c.platform),
                  label: accountLabel(c.username, c.platform),
                  content: (
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted has-checked:border-brand/40 has-checked:bg-brand-subtle">
                      <Checkbox checked={form.accountIds.includes(c.id)}
                        onCheckedChange={(v) => set("accountIds", v
                          ? [...form.accountIds, c.id]
                          : form.accountIds.filter((x) => x !== c.id), false)} />
                      <span className="min-w-0 flex-1 font-medium wrap-anywhere">{accountLabel(c.username, c.platform)}</span>
                      <span className="text-xs text-muted-foreground">{accountChannel(c.platform)}</span>
                    </label>
                  ),
                }))} />
              )}
              <p className="text-xs text-muted-foreground">{t.estudio.limitHint}</p>
            </div>
          </TabsContent>
        </div>
      </Tabs>

      <DialogFooter className="mt-2 flex-wrap">
        {kit && (
          <Button variant="ghost" className="mr-auto text-destructive" disabled={pending}
            onClick={() => confirm(t.estudio.archiveConfirm) && rodar(() => arquivarMarcaAction(kit.id))}>
            <ArchiveIcon />
            {t.estudio.archive}
          </Button>
        )}
        <Button variant="outline" onClick={onDone} disabled={pending}>{t.estudio.cancel}</Button>
        <Button loading={pending} onClick={salvar}>{pending ? t.estudio.saving : t.estudio.save}</Button>
        {erro && <p role="alert" className="w-full text-xs text-destructive sm:w-auto sm:self-center">{erro}</p>}
      </DialogFooter>
    </>
  )
}

/** A tiny badge for the two group controls that have provenance but no per-field pill. */
function EnderecosOrigem({ origem }: { origem: Proveniencia["locations"] }) {
  const { t } = useT()
  if (!origem) return null
  return <OpsPill tone={origem.fonte === "manual" ? "neutral" : "green"}>{origem.fonte === "manual" ? t.estudio.srcManual : t.estudio.srcFile}</OpsPill>
}

function ProvenienciaLogo({ origem }: { origem: Proveniencia["colors"] }) {
  const { t } = useT()
  if (!origem) return null
  return <OpsPill tone={origem.fonte === "logo" ? "amber" : "neutral"}>{origem.fonte === "logo" ? t.estudio.srcLogo : t.estudio.srcManual}</OpsPill>
}
