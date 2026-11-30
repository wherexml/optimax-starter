// Global DataTable row density preference. Non-sensitive: stored per browser, not per account,
// and kept on logout. Storage errors silently fall back to the default density.

export const TABLE_DENSITIES = ["default", "compact"] as const;
export type TableDensity = (typeof TABLE_DENSITIES)[number];

export const TABLE_DENSITY_LABELS: Record<TableDensity, string> = {
  default: "默认",
  compact: "紧凑",
};

/** Must match the `--dt-row-h` CSS variable so virtual scrolling spacers stay aligned. */
export const TABLE_ROW_HEIGHT: Record<TableDensity, number> = { default: 44, compact: 36 };

export const TABLE_DENSITY_EVENT = "starter:table-density";
export const TABLE_DENSITY_STORAGE_SUFFIX = "table-density.v1";

export function parseTableDensity(raw: unknown): TableDensity {
  return typeof raw === "string" && (TABLE_DENSITIES as readonly string[]).includes(raw)
    ? (raw as TableDensity)
    : "default";
}

export function readTableDensity(
  storage: Pick<Storage, "getItem"> | null,
  key: string,
): TableDensity {
  if (!storage) return "default";
  try {
    return parseTableDensity(storage.getItem(key));
  } catch {
    return "default";
  }
}

export function writeTableDensity(
  storage: Pick<Storage, "setItem"> | null,
  key: string,
  value: TableDensity,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Storage may be unavailable (private mode, quota); keep the in-memory choice only.
  }
}
