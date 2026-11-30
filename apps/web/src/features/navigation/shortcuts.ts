// Pure keyboard shortcut helpers shared by the global listener, QuickNav and ShortcutSheet.
// No React or DOM globals here so the logic stays unit-testable in the node environment.

export type ShortcutGroup = "导航" | "操作" | "通用";

export interface ShortcutSpec {
  /** Stable id used only for React keys and tests; never rendered. */
  id: string;
  group: ShortcutGroup;
  /** Chinese business label. */
  label: string;
  /** Key caps in display order, e.g. ["G", "A"], ["⌘", "K"], ["?"]. */
  keys: string[];
}

export const SEQUENCE_TIMEOUT_MS = 1200;

type ElementLike = {
  tagName?: string;
  getAttribute?: (name: string) => string | null;
  parentElement?: ElementLike | null;
  isContentEditable?: boolean;
};

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);
const EDITABLE_ROLES = new Set(["textbox", "combobox", "searchbox"]);

function isEditableNode(node: ElementLike): boolean {
  const tag = (node.tagName ?? "").toUpperCase();
  const attr = (name: string) => node.getAttribute?.(name) ?? null;
  if (tag === "INPUT") {
    const type = (attr("type") ?? "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (node.isContentEditable === true) return true;
  const editable = attr("contenteditable");
  if (editable !== null && editable.toLowerCase() !== "false") return true;
  const role = attr("role");
  return role !== null && EDITABLE_ROLES.has(role.toLowerCase());
}

/** True when the target (or an ancestor) accepts text input. */
export function isEditableTarget(target: EventTarget | null): boolean {
  let node = target as ElementLike | null;
  let depth = 0;
  while (node && typeof node === "object" && depth < 64) {
    if (typeof node.getAttribute === "function" || typeof node.tagName === "string") {
      if (isEditableNode(node)) return true;
    }
    node = node.parentElement ?? null;
    depth += 1;
  }
  return false;
}

export interface ShortcutKeyEvent {
  isComposing: boolean;
  keyCode: number;
  defaultPrevented: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}

export const OVERLAY_SELECTOR =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]';

export type OverlayCandidate = {
  hasAttribute: (name: string) => boolean;
  getAttribute: (name: string) => string | null;
  closest?: (selector: string) => unknown;
  getClientRects: () => { length: number };
};

export type OverlayStyle = { display: string; visibility: string };

const defaultOverlayStyle = (node: OverlayCandidate): OverlayStyle | null =>
  typeof globalThis.getComputedStyle === "function" &&
  typeof Element !== "undefined" &&
  node instanceof Element
    ? globalThis.getComputedStyle(node)
    : null;

/**
 * True when at least one overlay candidate is actually shown. Hidden (`hidden`, `aria-hidden`,
 * inside a hidden ancestor, `display: none`, `visibility: hidden | collapse`) or unrendered nodes,
 * such as a closed but still mounted assistant panel, do not count as open overlays. Computed
 * `visibility` is inherited, so a hidden ancestor is covered unless a descendant overrides it.
 */
export function hasVisibleOverlay(
  candidates: Iterable<OverlayCandidate>,
  getStyle: (node: OverlayCandidate) => OverlayStyle | null = defaultOverlayStyle,
): boolean {
  for (const node of candidates) {
    if (node.hasAttribute("hidden")) continue;
    if (node.getAttribute("aria-hidden") === "true") continue;
    if (node.closest?.('[hidden],[aria-hidden="true"]')) continue;
    if (node.getClientRects().length === 0) continue;
    const style = getStyle(node);
    if (style?.display === "none") continue;
    if (style?.visibility === "hidden" || style?.visibility === "collapse") continue;
    return true;
  }
  return false;
}

/** Shared guard for single-key shortcuts (`?` and G sequences). Cmd/Ctrl+K is handled separately. */
export function shouldIgnoreKeyEvent(e: ShortcutKeyEvent, overlayOpen: boolean): boolean {
  if (e.isComposing || e.keyCode === 229) return true;
  if (e.defaultPrevented) return true;
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  if (overlayOpen) return true;
  return isEditableTarget(e.target);
}

const normalizeBinding = (binding: string) =>
  binding.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");

export interface SequenceMatcher {
  feed(key: string, now: number): { matched?: string; pending: boolean };
  reset(): void;
}

/** Matches multi-key sequences such as "g a"; an unregistered key or timeout resets silently. */
export function createSequenceMatcher(
  bindings: Record<string, string>,
  timeoutMs = SEQUENCE_TIMEOUT_MS,
): SequenceMatcher {
  const table = new Map<string, string>();
  for (const [binding, target] of Object.entries(bindings)) {
    const key = normalizeBinding(binding);
    if (key) table.set(key, target);
  }
  const prefixes = new Set<string>();
  for (const key of table.keys()) {
    const parts = key.split(" ");
    for (let i = 1; i < parts.length; i += 1) prefixes.add(parts.slice(0, i).join(" "));
  }

  let buffer: string[] = [];
  let last = 0;

  const reset = () => {
    buffer = [];
    last = 0;
  };

  const attempt = (keys: string[], now: number) => {
    const joined = keys.join(" ");
    const matched = table.get(joined);
    if (matched !== undefined) {
      reset();
      return { matched, pending: false };
    }
    if (prefixes.has(joined)) {
      buffer = keys;
      last = now;
      return { pending: true };
    }
    return null;
  };

  return {
    feed(key, now) {
      const k = key.toLowerCase();
      if (!k || /\s/.test(k)) {
        reset();
        return { pending: false };
      }
      if (buffer.length && now - last > timeoutMs) reset();
      if (buffer.length) {
        const next = attempt([...buffer, k], now);
        if (next) return next;
        reset();
      }
      // Restart from this key so a repeated prefix (g g o) never locks the matcher.
      return attempt([k], now) ?? { pending: false };
    },
    reset,
  };
}

/** Duplicated bindings, or bindings that are a prefix of another binding. */
export function findShortcutConflicts(bindings: readonly string[]): string[] {
  const normalized = bindings.map(normalizeBinding).filter(Boolean);
  const conflicts: string[] = [];
  const add = (b: string) => {
    if (!conflicts.includes(b)) conflicts.push(b);
  };
  normalized.forEach((b, i) => {
    if (normalized.indexOf(b) !== i) add(b);
    if (normalized.some((other) => other !== b && other.startsWith(`${b} `))) add(b);
  });
  return conflicts;
}

/** "g a" becomes ["G", "A"] for key cap rendering. */
export function shortcutKeys(binding: string): string[] {
  return normalizeBinding(binding)
    .split(" ")
    .filter(Boolean)
    .map((k) => k.toUpperCase());
}

export interface NavShortcutRow {
  to: string;
  label: string;
  sequence: string;
  keys: string[];
}

export function buildShortcutSheet({
  mac,
  nav,
  canApplySettings,
}: {
  mac: boolean;
  nav: readonly NavShortcutRow[];
  canApplySettings: boolean;
}): ShortcutSpec[] {
  const mod = mac ? "⌘" : "Ctrl";
  const rows: ShortcutSpec[] = nav.map((item) => ({
    id: `nav:${item.to}`,
    group: "导航",
    label: item.label,
    keys: item.keys,
  }));
  rows.push(
    { id: "action:palette", group: "操作", label: "在搜索中执行操作", keys: [mod, "K"] },
    { id: "action:move", group: "操作", label: "上下选择", keys: ["↑", "↓"] },
    { id: "action:run", group: "操作", label: "执行选中项", keys: ["Enter"] },
  );
  rows.push(
    { id: "general:search", group: "通用", label: "打开搜索", keys: [mod, "K"] },
    { id: "general:sheet", group: "通用", label: "快捷键速查", keys: ["?"] },
    { id: "general:close", group: "通用", label: "关闭弹窗", keys: ["Esc"] },
  );
  if (canApplySettings) {
    rows.push({ id: "general:apply", group: "通用", label: "应用系统配置", keys: [mod, "S"] });
  }
  return rows;
}
