"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { ArchiveIcon, PaletteIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AccountDirectory } from "@/components/mc/account-picker"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { FORMATOS, type Cores, type Marca } from "@/lib/brand-contract"
import { fmt } from "@/lib/i18n/locale"
import { arquivarMarcaAction, salvarMarcaAction, type Result } from "./acoes"

/** The dialog reads only what it edits: the parsed kit plus the accounts wearing it. */
export type KitInicial = Marca & { accounts: string[] }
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
  }
}

function Campo({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Hex field with the picker in front: the picker cannot produce a partial value. */
function Cor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-card p-0.5"
          aria-label={label}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value.slice(0, 7))} className="font-mono" />
      </div>
    </div>
  )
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
  const [pending, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const set = <K extends keyof Form>(chave: K, valor: Form[K]) => setForm((f) => ({ ...f, [chave]: valor }))
  const setZona = (formato: keyof Form["zonas"], lado: "top" | "bottom" | "left" | "right", valor: string) =>
    setForm((f) => ({
      ...f,
      zonas: { ...f.zonas, [formato]: { ...f.zonas[formato], [lado]: Math.max(0, Math.min(35, Math.round(Number(valor) || 0))) } },
    }))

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

  const salvar = () =>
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
      })
    })

  return (
    <Tabs defaultValue="identidade" className="min-h-0">
      <TabsList className="grid w-full grid-cols-2 rounded-lg group-data-horizontal/tabs:h-auto sm:grid-cols-4 [&>button]:min-h-10">
        <TabsTrigger value="identidade">{t.estudio.tabIdentity}</TabsTrigger>
        <TabsTrigger value="voz">{t.estudio.tabVoice}</TabsTrigger>
        <TabsTrigger value="visual">{t.estudio.tabVisual}</TabsTrigger>
        <TabsTrigger value="contas">{t.estudio.tabAccounts}</TabsTrigger>
      </TabsList>

      <div className="min-h-0 overflow-y-auto px-0.5 py-2">
        <TabsContent value="identidade">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label={t.estudio.name}>
              <Input value={form.name} maxLength={80} placeholder={t.estudio.namePlaceholder}
                onChange={(e) => set("name", e.target.value)} autoFocus />
            </Campo>
            <Campo label={t.estudio.sector}>
              <Input value={form.sector} maxLength={200} placeholder={t.estudio.sectorPlaceholder}
                onChange={(e) => set("sector", e.target.value)} />
            </Campo>
            <div className="sm:col-span-2">
              <Campo label={t.estudio.descriptionField}>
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
                    onClick={() => set("language", l)} aria-pressed={form.language === l}>
                    {l.toUpperCase()}
                  </Button>
                ))}
              </div>
            </Campo>
            <Campo label={t.estudio.objective}>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant={form.objective === "engage" ? "default" : "outline"}
                  onClick={() => set("objective", "engage")} aria-pressed={form.objective === "engage"}>
                  {t.estudio.objectiveEngage}
                </Button>
                <Button type="button" size="sm" variant={form.objective === "sell" ? "default" : "outline"}
                  onClick={() => set("objective", "sell")} aria-pressed={form.objective === "sell"}>
                  {t.estudio.objectiveSell}
                </Button>
              </div>
            </Campo>
          </div>
        </TabsContent>

        <TabsContent value="voz">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label={t.estudio.tone}>
              <Input value={form.tone} maxLength={200} placeholder={t.estudio.tonePlaceholder}
                onChange={(e) => set("tone", e.target.value)} />
            </Campo>
            <Campo label={fmt(t.estudio.formalityValue, { n: form.formality })}>
              <input type="range" min={1} max={5} step={1} value={form.formality}
                onChange={(e) => set("formality", Number(e.target.value))}
                className="mt-2 w-full accent-primary" aria-label={t.estudio.formality} />
            </Campo>
            <Campo label={t.estudio.personality}>
              <Input value={form.personality} maxLength={600} placeholder={t.estudio.personalityPlaceholder}
                onChange={(e) => set("personality", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.uniqueValue}>
              <Input value={form.uniqueValue} maxLength={600} placeholder={t.estudio.uniqueValuePlaceholder}
                onChange={(e) => set("uniqueValue", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.products}>
              <Input value={form.products} maxLength={600} placeholder={t.estudio.productsPlaceholder}
                onChange={(e) => set("products", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.idealCustomer}>
              <Input value={form.idealCustomer} maxLength={600} placeholder={t.estudio.idealCustomerPlaceholder}
                onChange={(e) => set("idealCustomer", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.painPoints}>
              <Input value={form.painPoints} maxLength={600} placeholder={t.estudio.painPointsPlaceholder}
                onChange={(e) => set("painPoints", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.desires}>
              <Input value={form.desires} maxLength={600} placeholder={t.estudio.desiresPlaceholder}
                onChange={(e) => set("desires", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.objections}>
              <Input value={form.objections} maxLength={600} placeholder={t.estudio.objectionsPlaceholder}
                onChange={(e) => set("objections", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.wordsUse}>
              <Input value={form.wordsUse} maxLength={400} placeholder={t.estudio.wordsUsePlaceholder}
                onChange={(e) => set("wordsUse", e.target.value)} />
            </Campo>
            <Campo label={t.estudio.wordsAvoid}>
              <Input value={form.wordsAvoid} maxLength={400} placeholder={t.estudio.wordsAvoidPlaceholder}
                onChange={(e) => set("wordsAvoid", e.target.value)} />
            </Campo>
          </div>
        </TabsContent>

        <TabsContent value="visual">
          <div className="grid gap-4">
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
              <Campo label={t.estudio.visualStyle}>
                <Input value={form.visualStyle} maxLength={200} placeholder={t.estudio.visualStylePlaceholder}
                  onChange={(e) => set("visualStyle", e.target.value)} />
              </Campo>
              <Campo label={t.estudio.visualDescription}>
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
            <Campo label={t.estudio.designDirectives} hint={t.estudio.designDirectivesHint}>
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
              <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">{t.estudio.accountsEmpty}</p>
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
                        : form.accountIds.filter((x) => x !== c.id))} />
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
    </Tabs>
  )
}
