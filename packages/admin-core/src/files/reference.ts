import type { FileRef } from "@/api/common/files";

export type BusinessImage = FileRef | string | null;
export function isFileRef(value: unknown): value is FileRef {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2
  )
    return false;
  const { refId, version } = value as Partial<FileRef>;
  return (
    typeof refId === "string" &&
    /^[A-Za-z0-9_-]{1,100}$/.test(refId) &&
    typeof version === "string" &&
    /^[1-9][0-9]{0,18}$/.test(version)
  );
}
export function isIconName(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]*:[a-z0-9][a-z0-9-]*$/.test(value);
}
export function localPreview(value: unknown) {
  return typeof value === "string" &&
    /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(value)
    ? value
    : undefined;
}
