import { Tooltip, TooltipContent, TooltipTrigger } from "@optimax-starter/ui/components/tooltip";
import { useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import {
  type KeyboardEvent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { AssistantBrandMark } from "./AssistantBrandMark";
import type { AgentScope } from "./api";
import {
  closeAssistantDrawer,
  closeAssistantPanel,
  getAssistantDockState,
  resetAssistantOpen,
  subscribeAssistantDock,
  toggleAssistantWide,
  useAssistantAvailability,
  useAssistantDrawer,
} from "./assistant-drawer-store";
import { DrawerResizeHandle, PANEL_ID } from "./DrawerResizeHandle";
import "./assistant.css";

const AssistantPanel = lazy(() => import("./AssistantPanel"));
const NARROW_QUERY = "(max-width: 720px)";

export function AskAssistant({ scope, label = "问助理" }: { scope?: AgentScope; label?: string }) {
  const dock = useAssistantDrawer();
  const { visible, hint } = useAssistantAvailability();
  if (!visible) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="starter-assistant-ask"
      aria-expanded={dock.open}
      aria-controls={PANEL_ID}
      title={hint ? `智能助理（${hint}）` : "智能助理"}
      onClick={(event) => dock.show(event.currentTarget, scope)}
    >
      <AssistantBrandMark size={16} />
      {label}
    </Button>
  );
}

export function SidebarAssistantTrigger({ compact }: { compact: boolean }) {
  const dock = useAssistantDrawer();
  const { visible, hint } = useAssistantAvailability();
  if (!visible) return null;
  const title = hint ? `智能助理（${hint}）` : "智能助理";
  const buttonNode = (
    <button
      type="button"
      className="nav-search nav-assistant"
      aria-label={title}
      title={compact ? undefined : title}
      aria-expanded={dock.open}
      aria-controls={PANEL_ID}
      data-compact={compact || undefined}
      onClick={(event) => (dock.open ? dock.close() : dock.show(event.currentTarget))}
    >
      <AssistantBrandMark size={16} />
      <span>智能助理</span>
      {hint && <small className="nav-assistant-hint">{hint}</small>}
    </button>
  );

  if (compact) {
    return (
      <Tooltip>
        <TooltipTrigger render={buttonNode} />
        <TooltipContent side="right" sideOffset={10} className="whitespace-nowrap">
          {title}
        </TooltipContent>
      </Tooltip>
    );
  }

  return buttonNode;
}

/** Renders the drawer (portal). Optional children are passed through for wrapper-style mounting. */
export function AssistantDock({ children }: { children?: ReactNode }) {
  const dock = useSyncExternalStore(
    subscribeAssistantDock,
    getAssistantDockState,
    getAssistantDockState,
  );
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches,
  );
  const panel = useRef<HTMLElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const prevPathname = useRef(pathname);

  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const sync = () => setNarrow(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!dock.open) return;
    const root = document.documentElement;
    root.dataset.assistantPanel = "open";
    panel.current?.focus({ preventScroll: true });
    return () => {
      delete root.dataset.assistantPanel;
    };
  }, [dock.open]);
  useEffect(() => {
    // Narrow screens: the drawer is modal, so the shell behind it becomes inert.
    const shell = document.querySelector<HTMLElement>(".workspace");
    if (!dock.open || !narrow || !shell) return;
    const previous = shell.inert;
    shell.inert = true;
    return () => {
      shell.inert = previous;
    };
  }, [dock.open, narrow]);
  useEffect(() => {
    // Desktop fullscreen: cover <main> and keep keyboard focus inside the assistant/sidebar.
    if (!dock.open || !dock.wide || narrow) return;
    const main = document.querySelector<HTMLElement>(".workspace > main");
    if (!main) return;
    const previous = main.inert;
    main.inert = true;
    return () => {
      main.inert = previous;
    };
  }, [dock.open, dock.wide, narrow]);
  useEffect(() => {
    if (prevPathname.current === pathname) return;
    prevPathname.current = pathname;
    const current = getAssistantDockState();
    if (current.open && current.wide && !narrow) {
      closeAssistantPanel({ restoreFocus: false });
    }
  }, [pathname, narrow]);
  useEffect(() => {
    if (!dock.open || !dock.wide || narrow) return;
    const onDocumentClick = (event: globalThis.MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest("#console-sidebar nav a, .user-menu a.user-menu-item, .quick-nav-item")
      ) {
        closeAssistantPanel({ restoreFocus: false });
      }
    };
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
      if (!(event.target instanceof Element) || !event.target.closest(".quick-nav")) return;
      setTimeout(() => {
        const current = getAssistantDockState();
        if (!document.querySelector(".quick-nav") && current.open && current.wide) {
          closeAssistantPanel({ restoreFocus: false });
        }
      }, 0);
    };
    document.addEventListener("click", onDocumentClick);
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => {
      document.removeEventListener("click", onDocumentClick);
      document.removeEventListener("keydown", onDocumentKeyDown);
    };
  }, [dock.open, dock.wide, narrow]);
  // Leaving the authenticated shell (logout) closes the drawer without wiping wide preference.
  useEffect(() => () => resetAssistantOpen(), []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    if (
      target.matches("input, select") ||
      document.querySelector("[data-radix-popper-content-wrapper]")
    ) {
      return;
    }
    event.preventDefault();
    closeAssistantDrawer();
  }

  return (
    <>
      {children}
      {dock.mounted &&
        createPortal(
          <>
            {dock.open && narrow && (
              <div
                className="starter-assistant-backdrop"
                aria-hidden="true"
                onClick={closeAssistantDrawer}
              />
            )}
            {(() => {
              const panelBody = (
                <>
                  {!narrow && !dock.wide && <DrawerResizeHandle />}
                  <Suspense
                    fallback={
                      <button
                        type="button"
                        className="pi-icon starter-assistant-close"
                        aria-label="关闭智能助理"
                        onClick={closeAssistantDrawer}
                      >
                        <X size={17} />
                      </button>
                    }
                  >
                    <AssistantPanel
                      request={dock.request}
                      wide={dock.wide}
                      onExpand={toggleAssistantWide}
                      onClose={closeAssistantDrawer}
                    />
                  </Suspense>
                </>
              );
              const common = {
                id: PANEL_ID,
                ref: panel,
                hidden: !dock.open,
                className: "starter-assistant-panel",
                "data-wide": dock.wide || undefined,
                "aria-label": "智能助理",
                tabIndex: -1,
                onKeyDown,
              };
              // Closed panels stay mounted (hidden) to keep the conversation; only an open narrow
              // panel exposes dialog semantics, so overlay detection never sees a hidden dialog.
              return narrow ? (
                dock.open ? (
                  <section {...common} role="dialog" aria-modal={true}>
                    {panelBody}
                  </section>
                ) : (
                  <section {...common}>{panelBody}</section>
                )
              ) : (
                <aside {...common}>{panelBody}</aside>
              );
            })()}
          </>,
          document.body,
        )}
    </>
  );
}
