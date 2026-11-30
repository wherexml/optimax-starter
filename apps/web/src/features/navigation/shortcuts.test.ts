import type { Account } from "@optimax-starter/api";
import { describe, expect, it } from "vitest";
import { getNavShortcuts, NAV_REGISTRY } from "@/config/app-config";
import {
  buildShortcutSheet,
  createSequenceMatcher,
  findShortcutConflicts,
  hasVisibleOverlay,
  isEditableTarget,
  shortcutKeys,
  shouldIgnoreKeyEvent,
} from "./shortcuts";

// vitest runs in the node environment, so targets are minimal element-like objects.
type FakeElement = {
  tagName: string;
  getAttribute: (name: string) => string | null;
  parentElement: FakeElement | null;
};

function el(
  tag: string,
  attrs: Record<string, string> = {},
  parent: FakeElement | null = null,
): EventTarget {
  const node: FakeElement = {
    tagName: tag.toUpperCase(),
    getAttribute: (name) => attrs[name] ?? null,
    parentElement: parent,
  };
  return node as unknown as EventTarget;
}

const asParent = (target: EventTarget) => target as unknown as FakeElement;

const baseEvent = {
  isComposing: false,
  keyCode: 71,
  defaultPrevented: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  target: null as EventTarget | null,
};

const BINDINGS = { "g a": "/assets", "g o": "/", "g l": "/audit" };

describe("isEditableTarget", () => {
  it("treats text inputs, textarea, select, contenteditable descendants and combobox as editable", () => {
    expect(isEditableTarget(el("input", { type: "text" }))).toBe(true);
    expect(isEditableTarget(el("input"))).toBe(true);
    expect(isEditableTarget(el("textarea"))).toBe(true);
    expect(isEditableTarget(el("select"))).toBe(true);
    const editor = el("div", { contenteditable: "true" });
    expect(isEditableTarget(el("span", {}, asParent(editor)))).toBe(true);
    expect(isEditableTarget(el("div", { role: "combobox" }))).toBe(true);
    expect(isEditableTarget(el("div", { role: "searchbox" }))).toBe(true);
  });

  it("does not treat buttons, links, checkboxes, plain blocks or null as editable", () => {
    expect(isEditableTarget(el("button"))).toBe(false);
    expect(isEditableTarget(el("a", { href: "/assets" }))).toBe(false);
    expect(isEditableTarget(el("input", { type: "checkbox" }))).toBe(false);
    expect(isEditableTarget(el("div"))).toBe(false);
    expect(isEditableTarget(el("div", { contenteditable: "false" }))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe("shouldIgnoreKeyEvent", () => {
  it("ignores IME composition", () => {
    expect(shouldIgnoreKeyEvent({ ...baseEvent, isComposing: true }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, keyCode: 229 }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent(baseEvent, false)).toBe(false);
  });

  it("ignores open overlays, modifier chords, prevented events and editable targets", () => {
    expect(shouldIgnoreKeyEvent(baseEvent, true)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, metaKey: true }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, ctrlKey: true }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, altKey: true }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, defaultPrevented: true }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, target: el("textarea") }, false)).toBe(true);
    expect(shouldIgnoreKeyEvent({ ...baseEvent, target: el("button") }, false)).toBe(false);
  });
});

describe("hasVisibleOverlay", () => {
  const overlay = ({
    attrs = {},
    rects = 1,
    hiddenAncestor = false,
  }: {
    attrs?: Record<string, string>;
    rects?: number;
    hiddenAncestor?: boolean;
  } = {}) => ({
    hasAttribute: (name: string) => Object.hasOwn(attrs, name),
    getAttribute: (name: string) => attrs[name] ?? null,
    closest: () => (hiddenAncestor ? {} : null),
    getClientRects: () => ({ length: rects }),
  });

  it("ignores a closed assistant panel that stays mounted with hidden", () => {
    const closedPanel = overlay({ attrs: { role: "dialog", hidden: "" }, rects: 0 });
    expect(hasVisibleOverlay([closedPanel])).toBe(false);
  });

  it("ignores aria-hidden, hidden ancestors and unrendered nodes", () => {
    expect(hasVisibleOverlay([overlay({ attrs: { "aria-hidden": "true" } })])).toBe(false);
    expect(hasVisibleOverlay([overlay({ hiddenAncestor: true })])).toBe(false);
    expect(hasVisibleOverlay([overlay({ rects: 0 })])).toBe(false);
    expect(hasVisibleOverlay([])).toBe(false);
  });

  it("detects a visible dialog among hidden ones", () => {
    expect(
      hasVisibleOverlay([overlay({ attrs: { hidden: "" }, rects: 0 }), overlay({ rects: 1 })]),
    ).toBe(true);
  });

  it("ignores visibility: hidden / collapse nodes that still keep client rects", () => {
    const styleOf =
      (visibility: string, display = "block") =>
      () => ({ visibility, display });
    expect(hasVisibleOverlay([overlay({ rects: 1 })], styleOf("hidden"))).toBe(false);
    expect(hasVisibleOverlay([overlay({ rects: 1 })], styleOf("collapse"))).toBe(false);
    expect(hasVisibleOverlay([overlay({ rects: 1 })], styleOf("visible", "none"))).toBe(false);
    expect(hasVisibleOverlay([overlay({ rects: 1 })], styleOf("visible"))).toBe(true);
  });
});

describe("createSequenceMatcher", () => {
  it("matches g then a within 1200ms", () => {
    const m = createSequenceMatcher(BINDINGS);
    expect(m.feed("g", 0)).toEqual({ pending: true });
    expect(m.feed("a", 1199)).toEqual({ matched: "/assets", pending: false });
  });

  it("does not match after the timeout and resets", () => {
    const m = createSequenceMatcher(BINDINGS);
    m.feed("g", 0);
    expect(m.feed("a", 1201)).toEqual({ pending: false });
    expect(m.feed("o", 1300)).toEqual({ pending: false });
  });

  it("resets on an unregistered second key and still matches afterwards", () => {
    const m = createSequenceMatcher(BINDINGS);
    m.feed("g", 0);
    expect(m.feed("x", 100)).toEqual({ pending: false });
    expect(m.feed("g", 200)).toEqual({ pending: true });
    expect(m.feed("o", 300)).toEqual({ matched: "/", pending: false });
  });

  it("does not lock up on a repeated prefix", () => {
    const m = createSequenceMatcher(BINDINGS);
    m.feed("g", 0);
    expect(m.feed("g", 100)).toEqual({ pending: true });
    expect(m.feed("o", 200)).toEqual({ matched: "/", pending: false });
  });

  it("is case-insensitive", () => {
    const m = createSequenceMatcher(BINDINGS);
    m.feed("G", 0);
    expect(m.feed("A", 10)).toEqual({ matched: "/assets", pending: false });
  });

  it("reset clears a pending prefix", () => {
    const m = createSequenceMatcher(BINDINGS);
    m.feed("g", 0);
    m.reset();
    expect(m.feed("a", 10)).toEqual({ pending: false });
  });
});

describe("findShortcutConflicts", () => {
  it("reports duplicated bindings once", () => {
    expect(findShortcutConflicts(["g a", "g a", "g o"])).toEqual(["g a"]);
    expect(findShortcutConflicts(["g a", "G  A"])).toEqual(["g a"]);
    expect(findShortcutConflicts(["g a", "g o"])).toEqual([]);
  });

  it("reports a binding that is the prefix of another binding", () => {
    expect(findShortcutConflicts(["g", "g a"])).toEqual(["g"]);
  });
});

describe("shortcutKeys", () => {
  it("renders a binding as upper-case key caps", () => {
    expect(shortcutKeys("g a")).toEqual(["G", "A"]);
  });
});

describe("navigation registry shortcuts", () => {
  const member: Account = {
    id: 2,
    username: "member@example.test",
    name: "成员",
    role: "member",
    active: true,
  };

  it("hides admin-only entries from members", () => {
    const targets = getNavShortcuts(member).map((s) => s.to);
    for (const hidden of ["/accounts", "/audit", "/permissions", "/system"]) {
      expect(targets).not.toContain(hidden);
    }
    expect(targets).toContain("/");
    expect(targets).toContain("/settings");
  });

  it("has no conflicting bindings in NAV_REGISTRY", () => {
    const bindings = NAV_REGISTRY.flatMap((node) =>
      node.kind === "item" ? [node] : [...node.children],
    )
      .map((leaf) => leaf.shortcut)
      .filter((s): s is string => Boolean(s));
    expect(bindings.length).toBeGreaterThanOrEqual(6);
    expect(findShortcutConflicts(bindings)).toEqual([]);
  });
});

describe("buildShortcutSheet", () => {
  const nav = [{ to: "/", label: "概览", sequence: "g o", keys: ["G", "O"] }];

  it("groups rows as 导航, 操作, 通用 and uses the platform modifier", () => {
    const mac = buildShortcutSheet({ mac: true, nav, canApplySettings: true });
    expect([...new Set(mac.map((s) => s.group))]).toEqual(["导航", "操作", "通用"]);
    expect(mac.find((s) => s.id === "nav:/")?.keys).toEqual(["G", "O"]);
    expect(mac.find((s) => s.id === "general:search")?.keys).toEqual(["⌘", "K"]);
    expect(mac.find((s) => s.id === "general:apply")?.keys).toEqual(["⌘", "S"]);
    const pc = buildShortcutSheet({ mac: false, nav, canApplySettings: true });
    expect(pc.find((s) => s.id === "general:search")?.keys).toEqual(["Ctrl", "K"]);
  });

  it("omits the settings row without system:settings:manage", () => {
    const rows = buildShortcutSheet({ mac: true, nav, canApplySettings: false });
    expect(rows.some((s) => s.id === "general:apply")).toBe(false);
    const general = rows.filter((s) => s.group === "通用").map((s) => s.label);
    expect(general).toEqual(["打开搜索", "快捷键速查", "关闭弹窗"]);
  });

  it("never joins key caps with plus signs or middle dots", () => {
    const rows = buildShortcutSheet({ mac: false, nav, canApplySettings: true });
    const middleDot = String.fromCharCode(0xb7);
    for (const row of rows) {
      for (const key of row.keys) {
        expect(key).not.toContain("+");
        expect(key).not.toContain(middleDot);
      }
    }
  });
});
