import { useCallback, useSyncExternalStore } from "react";
import { storageKey } from "@/config/app-config";
import {
  readTableDensity,
  TABLE_DENSITY_EVENT,
  TABLE_DENSITY_STORAGE_SUFFIX,
  type TableDensity,
  writeTableDensity,
} from "./table-density";

const KEY = storageKey(TABLE_DENSITY_STORAGE_SUFFIX);
const COARSE_QUERY = "(pointer: coarse)";

const safeStorage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

function subscribeDensity(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(TABLE_DENSITY_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(TABLE_DENSITY_EVENT, listener);
  };
}

function subscribeCoarse(listener: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const media = window.matchMedia(COARSE_QUERY);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

const readCoarse = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.(COARSE_QUERY).matches);

/**
 * Shared table density. All DataTables on the page and other tabs stay in sync.
 * Touch devices are forced to the default density so rows keep a 44px touch target.
 */
export function useTableDensity() {
  const stored = useSyncExternalStore(
    subscribeDensity,
    () => readTableDensity(safeStorage(), KEY),
    () => "default" as TableDensity,
  );
  const coarse = useSyncExternalStore(subscribeCoarse, readCoarse, () => false);
  const setDensity = useCallback((next: TableDensity) => {
    writeTableDensity(safeStorage(), KEY, next);
    window.dispatchEvent(new Event(TABLE_DENSITY_EVENT));
  }, []);
  return {
    density: coarse ? ("default" as TableDensity) : stored,
    setDensity,
    /** False on coarse pointers; the column settings hide the row height switch. */
    canChange: !coarse,
  };
}
