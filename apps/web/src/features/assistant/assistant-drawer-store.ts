import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useSyncExternalStore } from "react";
import { storageKey } from "@/config/app-config";
import { hasPermission, useAccount } from "@/features/auth/session";
import type { QuickNavAction } from "@/features/navigation/QuickNav";
import { AGENT_STATUS_KEY, type AgentScope, fetchAgentStatus } from "./api";
import { PANEL_ID } from "./DrawerResizeHandle";

const WIDE_PREFERENCE_KEY = storageKey("agent.drawer-wide");

function readWidePreference(): boolean {
  try {
    return localStorage.getItem(WIDE_PREFERENCE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeWidePreference(wide: boolean) {
  try {
    localStorage.setItem(WIDE_PREFERENCE_KEY, wide ? "1" : "0");
  } catch {
    /* Storage is optional. */
  }
}

/** Page scope sent with the next question; `nonce` lets the same page re-open a fresh request. */
export type AssistantRequest = { scope?: AgentScope; nonce: number };

// ---------------------------------------------------------------------------
// Drawer state lives in a tiny module store, so host pages only render <AssistantDock /> once and
// triggers anywhere in the tree can open it without wrapping the shell in a provider.
// ---------------------------------------------------------------------------
export type DockState = {
  open: boolean;
  mounted: boolean;
  wide: boolean;
  request: AssistantRequest;
};

let state: DockState = {
  open: false,
  mounted: false,
  wide: readWidePreference(),
  request: { nonce: 0 },
};
let trigger: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setState(next: Partial<DockState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function getAssistantDockState(): DockState {
  return state;
}

export function subscribeAssistantDock(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function showAssistantDrawer(element: HTMLElement, scope?: AgentScope) {
  trigger = element;
  setState({
    open: true,
    mounted: true,
    wide: state.open ? state.wide : readWidePreference(),
    request: scope ? { scope, nonce: state.request.nonce + 1 } : state.request,
  });
  document.getElementById(PANEL_ID)?.focus({ preventScroll: true });
}

export function closeAssistantPanel({ restoreFocus = true }: { restoreFocus?: boolean } = {}) {
  // Closing hides the drawer without discarding the user's persisted wide preference.
  setState({ open: false });
  if (!restoreFocus) return;
  requestAnimationFrame(() => {
    const restore =
      trigger?.isConnected && !trigger.closest("[inert]")
        ? trigger
        : document.querySelector<HTMLElement>(".nav-assistant, .menu-opener");
    restore?.focus({ preventScroll: true });
  });
}

export function closeAssistantDrawer() {
  closeAssistantPanel();
}

export function resetAssistantOpen() {
  setState({ open: false });
}

export function toggleAssistantWide() {
  const next = !state.wide;
  writeWidePreference(next);
  setState({ wide: next });
}

/** 全屏态下点击引用或执行页面跳转工具时，临时退回右侧窄抽屉以便对照查看，不覆盖持久化的全屏偏好。 */
export function stepDownAssistantWidth() {
  if (state.open && state.wide) {
    setState({ wide: false });
  }
}

export function useAssistantDrawer() {
  const open = useSyncExternalStore(
    subscribeAssistantDock,
    () => state.open,
    () => false,
  );
  return { open, show: showAssistantDrawer, close: closeAssistantDrawer };
}

/**
 * Shared visibility gate. Accounts without `agent:use` never see the assistant. When the model is
 * unconfigured or the circuit is open, only accounts that can fix it (settings / AI readers) see
 * a trigger; everyone else sees nothing.
 */
export function useAssistantAvailability() {
  const me = useAccount();
  const canUse = hasPermission(me.data, "agent:use");
  const status = useQuery({
    queryKey: AGENT_STATUS_KEY,
    queryFn: fetchAgentStatus,
    staleTime: 30_000,
    enabled: Boolean(me.data) && canUse,
  });
  const canFix =
    hasPermission(me.data, "system:settings:read") || hasPermission(me.data, "system:ai:read");
  const data = status.data;
  const visible = canUse && !!data && (data.enabled || canFix);
  const hint = !data || data.enabled ? "" : data.circuitOpen ? "已熔断" : "待配置";
  return { visible, status: data, hint };
}

/** Cmd/Ctrl+K "打开智能助理" action; null when the account cannot use the assistant. */
export function useAssistantQuickAction(): QuickNavAction | null {
  const { visible } = useAssistantAvailability();
  if (!visible) return null;
  return {
    id: "action:assistant",
    label: "打开智能助理",
    keywords: ["assistant", "agent", "ai", "chat", "助理", "智能助理", "对话"],
    icon: Sparkles,
    run: () => {
      const active = document.activeElement;
      const opener =
        active instanceof HTMLElement && active !== document.body
          ? active
          : document.querySelector<HTMLElement>(".nav-assistant, .menu-opener");
      showAssistantDrawer(opener ?? document.body);
    },
  };
}
