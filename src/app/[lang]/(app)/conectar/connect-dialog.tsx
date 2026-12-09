"use client"

import { useState } from "react"
import { ArrowRightIcon, PlusIcon } from "lucide-react"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { cn } from "@/lib/utils"

type Platform = "instagram" | "facebook"

/**
 * The three things you need before leaving for Meta, then the button that starts
 * the OAuth. Showing them up front avoids the “why is it asking for this?” moment.
 */
export function ConnectButton({
  platform,
  href,
  label,
  guideHref,
}: {
  platform: Platform
  href: string
  label: string
  guideHref: string
}) {
  const [open, setOpen] = useState(false)
  const t = useT().t.conectar
  const network = platform === "instagram" ? "Instagram" : "Facebook"
  const steps =
    platform === "instagram"
      ? [
          { title: t.igStep1, text: t.igStep1Text },
          { title: t.igStep2, text: t.igStep2Text },
          { title: t.igStep3, text: t.igStep3Text },
        ]
      : [
          { title: t.fbStep1, text: t.fbStep1Text },
          { title: t.fbStep2, text: t.fbStep2Text },
          { title: t.fbStep3, text: t.fbStep3Text },
        ]

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} className="min-h-11">
        <PlusIcon aria-hidden />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <ChannelBadge channel={platform} className="size-10 rounded-lg" />
              <div className="grid gap-1">
                <DialogTitle>{fmt(t.connectModalTitle, { network })}</DialogTitle>
                <DialogDescription>{t.connectModalIntro}</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <ol className="grid gap-3">
            {steps.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span
                  className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-subtle text-xs font-bold text-link"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className="grid gap-0.5">
                  <span className="text-sm font-semibold">{step.title}</span>
                  <span className="text-sm text-muted-foreground">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="rounded-md bg-subtle px-3 py-2 text-xs text-muted-foreground">
            {platform === "instagram" ? t.igNote : t.fbNote}
          </p>
          <DialogFooter className="sm:justify-between">
            <a href={guideHref} className="self-center text-sm font-semibold text-link hover:underline">
              {t.modalGuide}
            </a>
            <a
              href={href}
              onClick={() => setOpen(false)}
              className={cn(buttonVariants(), "min-h-11")}
            >
              {platform === "instagram" ? t.igCta : t.fbCta}
              <ArrowRightIcon aria-hidden />
            </a>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
