export const STATUS_MAX_BYTES = 25 * 1024 * 1024;
export const STATUS_LIFETIME_MS = 24 * 60 * 60 * 1000;

const formats = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", avif: "image/avif", heic: "image/heic", heif: "image/heif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  "3gp": "video/3gpp",
} as const;
const statusFormats = new Set<string>(Object.values(formats));

export function statusMediaMime(mime: string, fileName = ""): string | null {
  const declared = (typeof mime === "string" ? mime : "").toLowerCase().split(";")[0].trim();
  if (statusFormats.has(declared)) return declared;
  if (declared === "video/x-m4v") return "video/mp4";
  if (declared && declared !== "application/octet-stream") return null;
  const extension = (typeof fileName === "string" ? fileName : "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return extension && Object.hasOwn(formats, extension) ? formats[extension as keyof typeof formats] : null;
}

export function statusFallbackMediaUrl(original: string, kind: "image" | "video"): string | null {
  let url: URL;
  try { url = new URL(original); } catch { return null; }
  if (url.origin !== "https://res.cloudinary.com" || url.username || url.password) return null;
  const match = url.pathname.match(/^\/([^/]+)\/(image|video)\/upload\/(v\d+\/[^?#]+)\.([a-z0-9]+)$/i);
  if (!match || match[2] !== kind) return null;
  const extension = match[4].toLowerCase();
  // These are opt-in playback fallbacks. Keep original assets and avoid transformations
  // on uploads, ordinary browsers, and working legacy statuses.
  if (kind === "image" && !["heic","heif","avif","webp"].includes(extension)) return null;
  const transform = kind === "video" ? "f_mp4,vc_h264,w_1280,c_limit" : "f_jpg,w_1600,c_limit";
  url.pathname = `/${match[1]}/${kind}/upload/${transform}/${match[3]}.${kind === "video" ? "mp4" : "jpg"}`;
  return url.href;
}
