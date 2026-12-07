import { imageSize } from "image-size"
import { BlobSource, CustomSource, Input, MP4, QTFF } from "mediabunny"
import type { UploadError, UploadSpec } from "./post-upload"

type MediaFile = { size: number; read(start: number, end: number): Promise<Uint8Array> }

export async function inspectUpload(file: Blob | MediaFile, spec: UploadSpec, platform: string, type: string): Promise<UploadError | null> {
  if (platform === "instagram_fb") platform = "instagram"
  if (!file.size || file.size > spec.maxBytes) return "size"
  const read = (start: number, end: number) =>
    file instanceof Blob ? file.slice(start, end).arrayBuffer().then((b) => new Uint8Array(b)) : file.read(start, end)
  try {
    if (type === "image") {
      const image = imageSize(await read(0, file.size))
      if (image.type !== (spec.ext === "jpeg" ? "jpg" : spec.ext)) return "format"
      const rotate = image.orientation && image.orientation >= 5 && image.orientation <= 8
      const ratio = rotate ? image.height / image.width : image.width / image.height
      if (platform === "instagram" && (ratio < 0.8 || ratio > 1.91)) return "dimensions"
      return null
    }

    const input = new Input({
      formats: [MP4, QTFF],
      source: file instanceof Blob ? new BlobSource(file) : new CustomSource({ getSize: () => file.size, read }),
    })
    try {
      const video = await input.getPrimaryVideoTrack()
      if (!video) return "format"
      const [seconds, width, height, codec] = await Promise.all([
        video.getDurationFromMetadata(), video.getDisplayWidth(), video.getDisplayHeight(), video.getCodec(),
      ])
      if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "unreadable"
      if (seconds < spec.minSeconds || (spec.maxSeconds !== null && seconds > spec.maxSeconds)) return "duration"
      if (platform === "instagram" && codec !== "avc" && codec !== "hevc") return "format"
      if (platform === "instagram" && (width > 1920 || width / height < 0.01 || width / height > 10)) return "dimensions"
      if (platform === "facebook" && type === "reel" && (Math.min(width, height) < 540 || Math.max(width, height) < 960 ||
        width / height < 9 / 16 - 0.001 || width / height > 16 / 9 + 0.001)) return "dimensions"
      return null
    } finally {
      input.dispose()
    }
  } catch {
    return "unreadable"
  }
}
