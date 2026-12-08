export function accountLabel(username: string, platform: string) {
  return platform === "facebook" || platform === "whatsapp" ? username : `@${username.replace(/^@/, "")}`
}

export function accountChannel(platform: string) {
  if (platform === "facebook") return "Facebook"
  if (platform === "whatsapp") return "WhatsApp"
  if (platform === "threads") return "Threads"
  return "Instagram"
}
