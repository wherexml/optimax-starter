import { useEffect, useRef } from "react";
import {
  createSequenceMatcher,
  hasVisibleOverlay,
  OVERLAY_SELECTOR,
  shouldIgnoreKeyEvent,
} from "./shortcuts";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"]);

function overlayOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    hasVisibleOverlay(document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR))
  );
}

export interface GlobalShortcutOptions {
  /** Sequence ("g a") to target path. Only accessible pages should be passed in. */
  bindings: Record<string, string>;
  onQuickNav: () => void;
  onShortcutSheet: () => void;
  onNavigate: (to: string) => void;
}

/**
 * The single window keydown listener for Cmd/Ctrl+K, `?` and G sequences.
 * It only reads events; preventDefault is limited to Cmd/Ctrl+K and the second key of a matched sequence.
 */
export function useGlobalShortcuts(options: GlobalShortcutOptions) {
  const latest = useRef(options);
  latest.current = options;
  const bindingKey = JSON.stringify(options.bindings);

  useEffect(() => {
    const matcher = createSequenceMatcher(latest.current.bindings);
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      // A handler that already consumed the key (editor, dialog, menu) wins, Cmd/Ctrl+K included.
      if (e.defaultPrevented) {
        matcher.reset();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        matcher.reset();
        latest.current.onQuickNav();
        return;
      }
      if (MODIFIER_KEYS.has(e.key)) return;
      if (e.key === "Escape") {
        matcher.reset();
        return;
      }
      if (shouldIgnoreKeyEvent(e, overlayOpen())) {
        matcher.reset();
        return;
      }
      if (e.key === "?") {
        matcher.reset();
        latest.current.onShortcutSheet();
        return;
      }
      if (e.key.length !== 1) {
        matcher.reset();
        return;
      }
      const result = matcher.feed(e.key, Date.now());
      if (result.matched) {
        e.preventDefault();
        latest.current.onNavigate(result.matched);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bindingKey]);
}
