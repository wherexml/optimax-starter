import { describe, expect, it } from "vitest";
import {
  parseTableDensity,
  readTableDensity,
  TABLE_DENSITY_LABELS,
  TABLE_ROW_HEIGHT,
  writeTableDensity,
} from "./table-density";

describe("table density", () => {
  it("parses the compact value", () => {
    expect(parseTableDensity("compact")).toBe("compact");
    expect(parseTableDensity("default")).toBe("default");
  });

  it("falls back to default for unknown values", () => {
    expect(parseTableDensity(undefined)).toBe("default");
    expect(parseTableDensity("comfortable")).toBe("default");
    expect(parseTableDensity(42)).toBe("default");
    expect(parseTableDensity(null)).toBe("default");
  });

  it("reads default when storage is unavailable", () => {
    expect(readTableDensity(null, "k")).toBe("default");
  });

  it("reads default when getItem throws", () => {
    const storage = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(readTableDensity(storage, "k")).toBe("default");
  });

  it("does not throw when setItem throws", () => {
    const storage = {
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeTableDensity(storage, "k", "compact")).not.toThrow();
    expect(() => writeTableDensity(null, "k", "compact")).not.toThrow();
  });

  it("round-trips through storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    writeTableDensity(storage, "k", "compact");
    expect(readTableDensity(storage, "k")).toBe("compact");
  });

  it("keeps row heights aligned with the CSS variables and virtual scrolling", () => {
    expect(TABLE_ROW_HEIGHT).toEqual({ default: 44, compact: 36 });
    expect(TABLE_DENSITY_LABELS).toEqual({ default: "默认", compact: "紧凑" });
  });
});
