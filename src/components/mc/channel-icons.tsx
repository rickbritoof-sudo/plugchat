// Simple channel icons: lucide does not ship brand logos.

export function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function TikTokGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
      <path d="M14 3c.4 2.6 2.2 4.4 5 4.6" />
    </svg>
  )
}

export function ThreadsGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M16.6 7.4c-1.1-1.3-2.7-2-4.6-2-3.4 0-5.6 2.5-5.6 6.6s2.2 6.5 5.6 6.5c2.9 0 4.8-1.6 4.8-3.7 0-1.9-1.4-3.2-3.9-3.2-2.2 0-3.6 1-3.6 2.4 0 1.2 1 2 2.4 2 1.8 0 2.9-1.1 2.9-3.1 0-2.4-.9-4-2.6-4.9" />
    </svg>
  )
}

export function FacebookGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3z" />
    </svg>
  )
}

export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6L3 21z" />
      <path d="M9 9.5c.3 2 2.5 4.2 4.5 4.5l1.2-1.2-1.8-1-.8.6c-.7-.3-1.4-1-1.7-1.7l.6-.8-1-1.8L9 9.5z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function LinkedInGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M4.9 3.5a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zM3 9.4h3.8V20H3V9.4zm6.2 0H13v1.5h.05c.5-.95 1.75-1.95 3.6-1.95 3.85 0 4.55 2.5 4.55 5.75V20h-3.8v-4.65c0-1.1-.02-2.55-1.6-2.55-1.6 0-1.85 1.25-1.85 2.5V20H9.2V9.4z" />
    </svg>
  )
}

export function GoogleBusinessGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 9l1.5-5h15L21 9" />
      <path d="M4 9v11h16V9" />
      <path d="M9 20v-6h6v6" />
    </svg>
  )
}

/** Small square with the channel icon and its color, for the channel cards. */
export function ChannelBadge({ channel, className }: { channel: "instagram" | "facebook" | "tiktok" | "whatsapp" | "threads"; className?: string }) {
  const Icon = channel === "instagram" ? InstagramGlyph : channel === "facebook" ? FacebookGlyph : channel === "whatsapp" ? WhatsAppGlyph : channel === "threads" ? ThreadsGlyph : TikTokGlyph
  return (
    <span
      className={
        "grid size-8 shrink-0 place-items-center rounded-sm text-white " +
        (channel === "instagram"
          ? "bg-[linear-gradient(135deg,#f9a03f,#e1306c_55%,#8a3ab9)]"
          : channel === "facebook"
            ? "bg-[#1877f2]"
            : channel === "whatsapp"
              ? "bg-[#25d366]"
              : channel === "threads"
                ? "bg-[#101010]"
                : "bg-[#111]") +
        (className ? ` ${className}` : "")
      }
    >
      <Icon className="size-4" />
    </span>
  )
}
