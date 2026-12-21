import { isFileRef, localPreview } from "@ingot/admin-core";

export const APP_ICON_DIR = "app/icon";

export function isCatalogImageIcon(value: unknown): boolean {
  return isFileRef(value) || !!localPreview(value);
}
