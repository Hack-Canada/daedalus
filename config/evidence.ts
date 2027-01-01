export const EVIDENCE_MAX_FILES = 3;
export const EVIDENCE_MAX_MB = 50;
export const EVIDENCE_MAX_BYTES = EVIDENCE_MAX_MB * 1024 * 1024;

// Browsers often report HEIC and MOV with an empty type, so the extension decides
const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

export const EVIDENCE_LABELS = ["JPG", "PNG", "HEIC", "MP4", "MOV"];
export const EVIDENCE_ACCEPT = Object.keys(TYPES)
  .map((e) => `.${e}`)
  .join(",");

export const extensionOf = (name: string) =>
  name.split(".").pop()?.toLowerCase() ?? "";

export const evidenceType = (name: string): string | undefined =>
  Object.hasOwn(TYPES, extensionOf(name))
    ? TYPES[extensionOf(name)]
    : undefined;

export function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
