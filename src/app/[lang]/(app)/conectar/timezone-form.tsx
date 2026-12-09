"use client"

import { useState, useTransition } from "react"
import { CheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useT } from "@/components/i18n"
import { saveTimezoneAction } from "./actions"

/** The zones most of our audience is in, plus whatever the account already has. */
const ZONES = [
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "America/Montevideo",
  "America/Santiago",
  "America/La_Paz",
  "America/Lima",
  "America/Bogota",
  "America/Guayaquil",
  "America/Caracas",
  "America/Mexico_City",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/Madrid",
  "Europe/Lisbon",
  "UTC",
]

export function TimezoneForm({ current }: { current: string }) {
  const t = useT().t.conectar
  const [zone, setZone] = useState(current)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const zones = zone && !ZONES.includes(zone) ? [zone, ...ZONES] : ZONES

  // Calling the action ourselves (instead of <form action>) keeps the chosen
  // zone on screen: React resets form fields after a form action.
  const save = (data: FormData) => {
    start(async () => {
      const result = await saveTimezoneAction({}, data)
      if (result.error) {
        setError(result.error)
        setSaved(false)
      } else {
        setError(undefined)
        setSaved(true)
      }
    })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save(new FormData(event.currentTarget))
      }}
      className="grid gap-2"
    >
      <label className="grid gap-1.5 text-sm font-medium">
        <span className="sr-only">{t.tzTitle}</span>
        <select
          name="timezone"
          value={zone}
          onChange={(event) => {
            setZone(event.target.value)
            setSaved(false)
          }}
          className="h-11 w-full rounded-lg border border-input bg-card px-3 text-sm"
        >
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" loading={pending}>
          {t.tzSave}
        </Button>
        {saved && (
          <span role="status" className="flex items-center gap-1 text-sm text-success">
            <CheckIcon className="size-4" aria-hidden /> {t.tzSaved}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
