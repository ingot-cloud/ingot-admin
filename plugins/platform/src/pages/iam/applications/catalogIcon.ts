import { isFileRef, localPreview } from "@ingot/admin-core";

export function isCatalogImageIcon(value: unknown): boolean {
  return isFileRef(value) || !!localPreview(value);
}
