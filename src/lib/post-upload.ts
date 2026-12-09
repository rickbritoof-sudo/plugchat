const MiB = 1024 * 1024
export const BATCH_MAX = 150
export const BATCH_PREVIEW = 40
export const CAROUSEL_MIN = 2
export const CAROUSEL_MAX = 10
const CONTENT_TYPES = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime",
} as const

export type UploadError = "format" | "size" | "duration" | "dimensions" | "unreadable" | "notFound" | "unavailable" | "missing" | "failed" | "carouselCount" | "used"
export type UploadType = "image" | "video" | "reel"
type Extension = keyof typeof CONTENT_TYPES

export function uploadSpec(platform: string, type: string, name: string) {
  if (platform === "instagram_fb") platform = "instagram"
  const ext = name.toLowerCase().split(".").pop() as Extension
  if (platform !== "instagram" && platform !== "facebook" && platform !== "threads") return null
  if (type === "image") {
    const extensions = platform === "facebook" ? ["jpg", "jpeg", "png", "gif"] : platform === "threads" ? ["jpg", "jpeg", "png"] : ["jpg", "jpeg"]
    if (!extensions.includes(ext)) return null
    return { ext, contentType: CONTENT_TYPES[ext], maxBytes: 8_000_000, minSeconds: 0, maxSeconds: 0 }
  }
  if ((type !== "video" && type !== "reel") || (type === "reel" && platform === "threads") || !["mp4", "mov"].includes(ext)) return null
  return {
    ext, contentType: CONTENT_TYPES[ext], maxBytes: platform === "instagram" ? 300_000_000 : 500 * MiB,
    minSeconds: platform === "instagram" || type === "reel" ? 3 : 0,
    maxSeconds: platform === "instagram" ? 900 : platform === "threads" ? 300 : type === "reel" ? 90 : null,
  }
}

export type UploadSpec = NonNullable<ReturnType<typeof uploadSpec>>

export function supportsUploadCarousel(platform: string) {
  return platform === "instagram" || platform === "instagram_fb"
}

export function isVideoMedia(url: string) {
  return /\.(mp4|mov)(\?|#|$)/i.test(url)
}

/** Only a Plugchat upload path in a private Vercel Blob URL is a managed attachment. */
export function privatePostMediaPath(url: string) {
  return /^https:\/\/[a-z0-9]+\.private\.blob\.vercel-storage\.com\/(post-media\/[0-9a-f-]{36}\.(?:jpe?g|png|gif|mp4|mov))$/i.exec(url)?.[1] ?? null
}

export function uploadTypes(name: string, platform: string): UploadType[] {
  return (["image", "video", "reel"] as const).filter((type) => uploadSpec(platform, type, name))
}

/** Media served by our own signing route, or a private upload we keep. The rest is a link. */
export function isManagedMedia(url: string) {
  return url.startsWith("/api/post-media?") || privatePostMediaPath(url) !== null
}

/**
 * Hosts whose file links stop answering after a while, so a post saved against one ends up
 * with a dead thumbnail. The panel refuses them at save; the Coordinator keeps its own flow.
 */
const EXPIRING_HOSTS = ["muse.ai"]

export function expiringMediaHost(url: string) {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return EXPIRING_HOSTS.find((name) => host === name || host.endsWith(`.${name}`)) ?? null
  } catch {
    return null
  }
}

/** The host to name in a message, without the leading "www.". */
export function mediaHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "")
  } catch {
    return url
  }
}
