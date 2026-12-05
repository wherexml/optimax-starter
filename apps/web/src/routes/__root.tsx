import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@optimax-starter/ui/components/tooltip";
import { useQueryClient } from "@tanstack/react-query";
import { createRootRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ChevronRight,
  ChevronUp,
  Keyboard,
  Link2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import {
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { NotFoundFallback, RouteErrorFallback } from "@/components/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/FormDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Toaster, toast } from "@/components/ui/toast";
import {
  APP_CONFIG,
  getFirstAccessiblePath,
  getNavShortcuts,
  getPageWidthTier,
  getSidebarNodes,
  isNavLeafActive,
  isPathAccessible,
  type NavGroupItem,
  type NavLeafItem,
  storageKey,
} from "@/config/app-config";
import { getRoleLabel, hasPermission, useAccount } from "@/features/auth/session";
import { QuickNav, type QuickNavAction } from "@/features/navigation/QuickNav";
import { ShortcutSheet } from "@/features/navigation/ShortcutSheet";
import { buildShortcutSheet } from "@/features/navigation/shortcuts";
import { computeSidebarExpandedWidth } from "@/features/navigation/sidebar-layout";
import { useGlobalShortcuts } from "@/features/navigation/useGlobalShortcuts";
import { useSidebarGlide } from "@/features/navigation/useSidebarGlide";
import { WorkspaceRefresh } from "@/features/refresh/WorkspaceRefresh";
import { useTheme } from "@/features/theme/theme-context";
import { request } from "../console-client";

// @starter:agent-start
import "@/features/assistant/ui-agent-bridge";
import { AssistantDock, SidebarAssistantTrigger } from "@/features/assistant/AssistantDrawer";
import { useAssistantQuickAction } from "@/features/assistant/assistant-drawer-store";
// @starter:agent-end

import "../index.css";

const SIDEBAR_KEY = storageKey("sidebar");
const SIDEBAR_GROUPS_KEY = storageKey("sidebar.groups");
const MOBILE_QUERY = "(max-width: 720px)";
const NARROW_DESKTOP_ENTER_WIDTH = 1080;
const NARROW_DESKTOP_EXIT_WIDTH = 1120;
const MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function useAssistantPanelOpen() {
  const [open, setOpen] = useState(
    () =>
      typeof document !== "undefined" && document.documentElement.dataset.assistantPanel === "open",
  );
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setOpen(root.dataset.assistantPanel === "open");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-assistant-panel"] });
    return () => observer.disconnect();
  }, []);
  return open;
}

function useNarrowDesktop() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.innerWidth < NARROW_DESKTOP_ENTER_WIDTH,
  );
  useEffect(() => {
    const onResize = () => {
      const width = window.innerWidth;
      setNarrow((prev) => {
        if (!prev && width < NARROW_DESKTOP_ENTER_WIDTH) return true;
        if (prev && width >= NARROW_DESKTOP_EXIT_WIDTH) return false;
        return prev;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return narrow;
}

function readCompact() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "compact";
  } catch {
    return false;
  }
}
function writeCompact(compact: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, compact ? "compact" : "expanded");
  } catch {
    // 本地存储不可用时仅保留本次页面内的状态。
  }
}
function readOpenGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SIDEBAR_GROUPS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "boolean") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}
function writeOpenGroups(groups: Record<string, boolean>) {
  try {
    localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // 本地存储不可用时仅保留本次页面内的状态。
  }
}
function useMedia(query: string) {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const list = window.matchMedia(query);
    const sync = () => setMatches(list.matches);
    sync();
    list.addEventListener("change", sync);
    return () => list.removeEventListener("change", sync);
  }, [query]);
  return matches;
}
// Arrow keys, Home and End move focus between user-menu items. Tab order is unchanged.
function moveFocus(e: ReactKeyboardEvent<HTMLDivElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(".user-menu-item")];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  const last = items.length - 1;
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? last
        : e.key === "ArrowDown"
          ? (i + 1) % items.length
          : i <= 0
            ? last
            : i - 1;
  items[next]?.focus();
}

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: NotFoundFallback,
  errorComponent: RouteErrorFallback,
});
function Root() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Public pages (login, one-time activation links) render without the authenticated shell.
  const bare = path === "/login" || path.startsWith("/invite/");
  return (
    <>
      {bare ? <Outlet /> : <Shell />}
      <Toaster />
    </>
  );
}

function SidebarLeaf({
  item,
  groupLabel,
  compact,
  onNavigate,
}: {
  item: NavLeafItem;
  groupLabel?: string;
  compact: boolean;
  onNavigate?: () => void;
}) {
  const Icon = compact && item.collapsedIcon ? item.collapsedIcon : item.icon;
  const collapsedTitle =
    item.collapsedLabel ?? (groupLabel ? `${groupLabel} ${item.label}` : item.label);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    if (compact) {
      setTruncated(false);
      return;
    }
    const el = labelRef.current;
    if (!el) return;
    const sync = () => setTruncated(el.scrollWidth > el.clientWidth + 1);
    sync();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [compact, item.label]);

  const linkProps = item.defaultSearch
    ? {
        search: item.defaultSearch as never,
        activeOptions: { includeSearch: false, exact: item.exact },
      }
    : item.exact
      ? { activeOptions: { exact: true } }
      : {};

  const linkNode = (
    <Link
      to={item.to}
      {...linkProps}
      onClick={onNavigate}
      onPointerEnter={() => {
        if (!compact && labelRef.current) {
          setTruncated(labelRef.current.scrollWidth > labelRef.current.clientWidth + 1);
        }
      }}
      aria-label={compact ? collapsedTitle : undefined}
    >
      <Icon size={compact ? 18 : 16} aria-hidden="true" />
      {!compact && <span ref={labelRef}>{item.label}</span>}
    </Link>
  );

  if (compact || truncated) {
    return (
      <Tooltip>
        <TooltipTrigger render={linkNode} />
        <TooltipContent side="right" sideOffset={10} className="whitespace-nowrap">
          {compact ? collapsedTitle : item.label}
        </TooltipContent>
      </Tooltip>
    );
  }

  return linkNode;
}

function Shell() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const mobile = useMedia(MOBILE_QUERY);
  const [userCompact, setUserCompact] = useState(readCompact);
  const assistantOpen = useAssistantPanelOpen();
  const narrowDesktop = useNarrowDesktop();
  const autoCompact = !mobile && (assistantOpen || narrowDesktop);
  const [manualOverride, setManualOverride] = useState<{
    value: boolean;
    assistantOpen: boolean;
    narrowDesktop: boolean;
  } | null>(null);
  const overrideValid =
    manualOverride !== null &&
    manualOverride.assistantOpen === assistantOpen &&
    manualOverride.narrowDesktop === narrowDesktop;
  const compact = autoCompact ? (overrideValid ? manualOverride.value : true) : userCompact;
  const [drawer, setDrawer] = useState(false);
  const [quick, setQuick] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [menu, setMenu] = useState(false);
  const [railGroupOpen, setRailGroupOpen] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(readOpenGroups);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const prevPathRef = useRef(path);
  const prevReadyRef = useRef(false);
  const aside = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const navPill = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const userTrigger = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const skipMenuReturn = useRef(false);
  const drawerWasOpen = useRef(false);
  const cache = useQueryClient();
  const me = useAccount();
  const ready = Boolean(me.data);
  const accessible = me.data ? isPathAccessible(path, me.data) : true;

  useEffect(() => {
    if (me.data && !accessible) {
      const target = getFirstAccessiblePath(me.data);
      if (target !== path) {
        void navigate({ to: target, replace: true });
      }
    }
  }, [accessible, me.data, navigate, path]);

  useEffect(() => {
    setDrawer(false);
    setMenu(false);
  }, [path, mobile]);
  useEffect(() => {
    if (!ready) return;
    const open = mobile && drawer;
    const side = aside.current;
    content.current?.toggleAttribute("inert", open);
    // 抽屉关闭时，若焦点仍在侧栏中（或已丢失），先移回打开按钮，再让侧栏变为 inert。
    if (drawerWasOpen.current && !open && mobile) {
      const active = document.activeElement;
      if (!active || active === document.body || side?.contains(active)) opener.current?.focus();
    }
    drawerWasOpen.current = open;
    side?.toggleAttribute("inert", mobile && !drawer);
    if (!open) return;
    nav.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, mobile, ready]);

  const navShortcuts = useMemo(() => getNavShortcuts(me.data), [me.data]);
  const shortcutBindings = useMemo(
    () => Object.fromEntries(navShortcuts.map((s) => [s.sequence, s.to])),
    [navShortcuts],
  );
  // Single global keydown listener: Cmd/Ctrl+K, `?` and G sequences.
  useGlobalShortcuts({
    bindings: shortcutBindings,
    onQuickNav: () => {
      setSheet(false);
      setQuick(true);
    },
    onShortcutSheet: () => setSheet(true),
    onNavigate: (to) => {
      if (to === path) return;
      const entry = navShortcuts.find((s) => s.to === to);
      if (!entry) return;
      if (entry.defaultSearch) {
        void navigate({ to: entry.to, search: entry.defaultSearch as never });
      } else {
        void navigate({ to: entry.to });
      }
    },
  });
  const theme = useTheme();
  // @starter:agent-start
  const assistantAction = useAssistantQuickAction();
  // @starter:agent-end

  const rail = compact && !mobile;
  const sidebarNodes = useMemo(() => (me.data ? getSidebarNodes(me.data) : []), [me.data]);
  const activeCollapsibleGroupLabel = useMemo(() => {
    for (const node of sidebarNodes) {
      if (node.kind !== "group") continue;
      const isCollapsible = node.defaultCollapsed !== undefined || Boolean(node.icon);
      if (!isCollapsible) continue;
      if (node.children.some((child) => isNavLeafActive(child, path))) {
        return node.label;
      }
    }
    return null;
  }, [sidebarNodes, path]);

  const isGroupOpen = (group: NavGroupItem) => openGroups[group.label] ?? !group.defaultCollapsed;
  const toggleGroup = (group: NavGroupItem) => {
    setOpenGroups((prev) => {
      const next = {
        ...prev,
        [group.label]: !(prev[group.label] ?? !group.defaultCollapsed),
      };
      writeOpenGroups(next);
      return next;
    });
  };

  useEffect(() => {
    if (!ready) return;
    if (!rail || mobile) {
      setRailGroupOpen(null);
      return;
    }
    setRailGroupOpen(activeCollapsibleGroupLabel);
  }, [ready, rail, mobile, activeCollapsibleGroupLabel, path]);

  useEffect(() => {
    if (!ready) return;
    const pathChanged = prevPathRef.current !== path;
    const becameReady = !prevReadyRef.current;
    prevPathRef.current = path;
    prevReadyRef.current = true;
    if ((!pathChanged && !becameReady) || !activeCollapsibleGroupLabel) return;
    const group = sidebarNodes.find(
      (node): node is NavGroupItem =>
        node.kind === "group" && node.label === activeCollapsibleGroupLabel,
    );
    if (!group) return;
    setOpenGroups((prev) => {
      if (prev[group.label] ?? !group.defaultCollapsed) return prev;
      const next = { ...prev, [group.label]: true };
      writeOpenGroups(next);
      return next;
    });
  }, [ready, path, activeCollapsibleGroupLabel, sidebarNodes]);

  const openGroupsKey = sidebarNodes
    .filter((n): n is NavGroupItem => n.kind === "group")
    .map((n) => `${n.label}:${isGroupOpen(n) ? 1 : 0}`)
    .join("|");
  useSidebarGlide(nav, navPill, path, rail, ready, openGroupsKey);

  const roleLabel = me.data ? getRoleLabel(me.data.role) : "";
  const sidebarContentKey = me.data
    ? [
        APP_CONFIG.title,
        me.data.name,
        roleLabel,
        ...sidebarNodes.flatMap((n) =>
          n.kind === "item" ? [n.label] : [n.label, ...n.children.map((c) => c.label)],
        ),
      ].join("|")
    : "";

  useEffect(() => {
    const root = document.documentElement;
    if (!me.data) return;
    const nodes = getSidebarNodes(me.data);
    const navLabels: string[] = [];
    const groupLabels: string[] = [];
    const collapsibleGroupLabels: string[] = [];
    for (const node of nodes) {
      if (node.kind === "item") navLabels.push(node.label);
      else {
        if (node.defaultCollapsed !== undefined || node.icon) {
          collapsibleGroupLabels.push(node.label);
        } else {
          groupLabels.push(node.label);
        }
        for (const child of node.children) navLabels.push(child.label);
      }
    }
    const input = {
      brandTitle: APP_CONFIG.title,
      navLabels,
      groupLabels,
      collapsibleGroupLabels,
      userName: me.data.name,
      roleLabel: getRoleLabel(me.data.role),
    };
    const applyWidth = () => {
      root.style.setProperty("--sidebar-expanded-width", `${computeSidebarExpandedWidth(input)}px`);
    };
    applyWidth();
    let cancelled = false;
    void document.fonts?.ready?.then(() => {
      if (!cancelled) applyWidth();
    });
    return () => {
      cancelled = true;
      root.style.removeProperty("--sidebar-expanded-width");
    };
  }, [me.data, sidebarContentKey]);

  if (!me.data)
    return me.isError ? (
      <main className="boot">
        <div role="alert" className="grid justify-items-center gap-3 text-center">
          <strong className="text-base text-foreground">服务暂时不可用</strong>
          <p className="m-0 text-sm">{me.error.message}</p>
          <Button
            variant="outline"
            size="sm"
            disabled={me.isFetching}
            onClick={() => void me.refetch()}
          >
            重试
          </Button>
        </div>
      </main>
    ) : (
      <main role="status" className="boot">
        正在加载…
      </main>
    );
  const canViewAccounts = hasPermission(me.data, "accounts:read");
  const initial = me.data.name.slice(0, 1);
  const toggleLabel = mobile ? "关闭菜单" : compact ? "展开菜单" : "折叠菜单";
  const ToggleIcon = mobile ? X : compact ? PanelLeftOpen : PanelLeftClose;
  // Desktop collapse toggle, shared by the brand button and the Cmd/Ctrl+K action.
  // While auto-collapsed (assistant open or narrow desktop) it only sets a temporary override.
  const toggleSidebar = () => {
    if (autoCompact) {
      setManualOverride({ value: !compact, assistantOpen, narrowDesktop });
      return;
    }
    writeCompact(!compact);
    setUserCompact(!compact);
    setManualOverride(null);
  };
  const copyPageLink = () => {
    if (!navigator.clipboard?.writeText) {
      toast.error("当前环境不支持自动复制");
      return;
    }
    void navigator.clipboard
      .writeText(location.href)
      .then(() => toast.success("已复制当前页链接"))
      .catch(() => toast.error("当前环境不支持自动复制"));
  };
  const quickActions: QuickNavAction[] = [];
  if (theme.preference !== "light") {
    quickActions.push({
      id: "action:theme-light",
      label: "切换为浅色",
      keywords: ["theme", "light", "主题", "浅色", "亮色"],
      icon: Sun,
      run: () => theme.setPreference("light"),
    });
  }
  if (theme.preference !== "dark") {
    quickActions.push({
      id: "action:theme-dark",
      label: "切换为深色",
      keywords: ["theme", "dark", "主题", "深色", "暗色"],
      icon: Moon,
      run: () => theme.setPreference("dark"),
    });
  }
  if (theme.preference !== "system") {
    quickActions.push({
      id: "action:theme-system",
      label: "主题跟随系统",
      keywords: ["theme", "system", "auto", "主题", "跟随系统", "自动"],
      icon: Monitor,
      run: () => theme.setPreference("system"),
    });
  }
  if (!mobile) {
    quickActions.push({
      id: "action:sidebar",
      label: compact ? "展开菜单" : "折叠菜单",
      keywords: ["sidebar", "menu", "collapse", "expand", "侧栏", "菜单", "折叠", "展开"],
      icon: compact ? PanelLeftOpen : PanelLeftClose,
      run: toggleSidebar,
    });
  }
  quickActions.push(
    {
      id: "action:copy-link",
      label: "复制当前页链接",
      keywords: ["copy", "link", "url", "share", "复制", "链接", "分享"],
      icon: Link2,
      run: copyPageLink,
    },
    {
      id: "action:shortcuts",
      label: "快捷键速查",
      keywords: ["shortcuts", "keyboard", "hotkeys", "快捷键", "键盘"],
      icon: Keyboard,
      run: () => setSheet(true),
    },
  );
  // @starter:agent-start
  if (assistantAction) quickActions.push(assistantAction);
  // @starter:agent-end
  const shortcutRows = buildShortcutSheet({
    mac: MAC,
    nav: navShortcuts,
    canApplySettings: hasPermission(me.data, "system:settings:manage"),
  });
  // When a menu item navigates or opens a dialog, focus does not return to the trigger, so it cannot land in a hidden sidebar or behind the dialog.
  const leaveMenu = () => {
    skipMenuReturn.current = true;
    setMenu(false);
  };
  async function logout() {
    setLoggingOut(true);
    try {
      await request("/logout", "POST", {});
    } catch {
      // 会话可能已失效，仍然回到登录页。
    }
    toast.dismiss();
    cache.clear();
    location.replace("/login");
  }

  return (
    <div className={`workspace${rail ? " compact" : ""}${mobile && drawer ? " drawer-open" : ""}`}>
      <aside id="console-sidebar" ref={aside} aria-label="侧边栏">
        <TooltipProvider>
          <header className="brand">
            <img
              className="mark"
              src={APP_CONFIG.logoSrc}
              alt={`${APP_CONFIG.title} Logo`}
              width={32}
              height={32}
            />
            <strong>{APP_CONFIG.title}</strong>
            {(() => {
              const toggleBtn = (
                <button
                  type="button"
                  className="rail-toggle"
                  aria-label={toggleLabel}
                  aria-controls="console-sidebar"
                  {...(mobile ? { title: toggleLabel } : { "aria-expanded": !compact })}
                  onClick={() => {
                    if (mobile) {
                      setDrawer(false);
                      return;
                    }
                    toggleSidebar();
                  }}
                >
                  <ToggleIcon size={16} />
                </button>
              );
              return mobile ? (
                toggleBtn
              ) : (
                <Tooltip>
                  <TooltipTrigger render={toggleBtn} />
                  <TooltipContent
                    side={rail ? "right" : "bottom"}
                    sideOffset={rail ? 10 : 6}
                    className="whitespace-nowrap"
                  >
                    {toggleLabel}
                  </TooltipContent>
                </Tooltip>
              );
            })()}
          </header>
          <nav id="console-nav" ref={nav} aria-label="主导航">
            <span ref={navPill} className="nav-glide-pill" aria-hidden="true" hidden />
            {sidebarNodes.map((node, idx) => {
              if (node.kind === "item") {
                return <SidebarLeaf key={node.to} item={node} compact={rail} />;
              }
              const isCollapsible = node.defaultCollapsed !== undefined || Boolean(node.icon);
              const isOpen = isGroupOpen(node);
              const activeChild = node.children.find((child) => isNavLeafActive(child, path));
              const hasActiveChild = Boolean(activeChild);
              const GroupIcon = node.icon ?? Settings;
              const groupPanelId = `nav-group-panel-${idx}`;

              if (rail) {
                if (!isCollapsible) {
                  return (
                    <Fragment key={node.label}>
                      {node.children.map((child) => (
                        <SidebarLeaf
                          key={child.to}
                          item={child}
                          groupLabel={node.label}
                          compact
                          onNavigate={() => setDrawer(false)}
                        />
                      ))}
                    </Fragment>
                  );
                }
                const isPopoverOpen = railGroupOpen === node.label;
                const railLabel = activeChild
                  ? `${node.label}（${activeChild.label}）`
                  : node.label;
                const railTrigger = (
                  <button
                    type="button"
                    className="nav-rail-group-toggle"
                    aria-label={railLabel}
                    aria-haspopup="menu"
                    aria-expanded={isPopoverOpen}
                    data-active={hasActiveChild ? "true" : undefined}
                  >
                    <GroupIcon size={18} aria-hidden="true" />
                  </button>
                );
                return (
                  <div key={node.label} className="nav-rail-group">
                    <Popover
                      open={isPopoverOpen}
                      onOpenChange={(next) => setRailGroupOpen(next ? node.label : null)}
                    >
                      <Tooltip disabled={isPopoverOpen}>
                        <PopoverTrigger asChild>
                          <TooltipTrigger render={railTrigger} />
                        </PopoverTrigger>
                        <TooltipContent side="right" sideOffset={10} className="whitespace-nowrap">
                          {railLabel}
                        </TooltipContent>
                      </Tooltip>
                      <PopoverContent
                        side="right"
                        align="start"
                        sideOffset={10}
                        collisionPadding={8}
                        aria-label={node.label}
                        className="user-menu w-44 p-1"
                        onOpenAutoFocus={(e) => e.preventDefault()}
                        onKeyDown={moveFocus}
                      >
                        {node.children.map((child) => {
                          const ChildIcon = child.icon;
                          const childActive = isNavLeafActive(child, path);
                          const childLinkProps = child.defaultSearch
                            ? { search: child.defaultSearch as never }
                            : {};
                          return (
                            <Link
                              key={child.to}
                              to={child.to}
                              {...childLinkProps}
                              className={`user-menu-item${childActive ? " is-current" : ""}`}
                              aria-current={childActive ? "page" : undefined}
                              onClick={() => setDrawer(false)}
                            >
                              <ChildIcon size={15} aria-hidden="true" />
                              <span>{child.label}</span>
                            </Link>
                          );
                        })}
                      </PopoverContent>
                    </Popover>
                  </div>
                );
              }

              if (!isCollapsible) {
                return (
                  <div key={node.label} className="nav-group">
                    <div className="nav-group-title" title={node.label}>
                      {node.label}
                    </div>
                    <div className="nav-children">
                      {node.children.map((child) => (
                        <SidebarLeaf
                          key={child.to}
                          item={child}
                          groupLabel={node.label}
                          compact={false}
                          onNavigate={() => setDrawer(false)}
                        />
                      ))}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={node.label}
                  className="nav-group is-collapsible"
                  data-collapsed={!isOpen || undefined}
                >
                  <button
                    type="button"
                    className="nav-group-toggle"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? groupPanelId : undefined}
                    data-active={!isOpen && hasActiveChild ? "true" : undefined}
                    onClick={() => toggleGroup(node)}
                  >
                    <GroupIcon size={16} aria-hidden="true" />
                    <span className="nav-group-title">{node.label}</span>
                    {!isOpen && activeChild ? (
                      <span className="nav-group-current">{activeChild.label}</span>
                    ) : null}
                    <ChevronRight size={14} aria-hidden="true" className="nav-group-chevron" />
                  </button>
                  {isOpen ? (
                    <div id={groupPanelId} className="nav-children is-sub">
                      {node.children.map((child) => (
                        <SidebarLeaf
                          key={child.to}
                          item={child}
                          groupLabel={node.label}
                          compact={false}
                          onNavigate={() => setDrawer(false)}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>
          <div className="nav-tools">
            {(() => {
              const shortcut = MAC ? "⌘K" : "Ctrl K";
              const searchBtn = (
                <button
                  type="button"
                  className="nav-search"
                  aria-label="搜索页面"
                  title={rail ? undefined : "搜索页面"}
                  aria-keyshortcuts="Meta+K Control+K"
                  onClick={() => setQuick(true)}
                >
                  <Search size={15} aria-hidden="true" />
                  <span>搜索</span>
                  <kbd aria-hidden="true">{shortcut}</kbd>
                </button>
              );
              return rail ? (
                <Tooltip>
                  <TooltipTrigger render={searchBtn} />
                  <TooltipContent side="right" sideOffset={10} className="whitespace-nowrap">
                    {`搜索（${shortcut}）`}
                  </TooltipContent>
                </Tooltip>
              ) : (
                searchBtn
              );
            })()}
            {/* @starter:agent-start */}
            <SidebarAssistantTrigger compact={rail} />
            {/* @starter:agent-end */}
          </div>
          {/* EASM SidebarFooter user dropdown, built on Radix Popover. */}
          <div className="identity">
            <Popover open={menu} onOpenChange={setMenu}>
              {(() => {
                const whoButton = (
                  <button
                    type="button"
                    ref={userTrigger}
                    className="who"
                    title={rail ? undefined : me.data.name}
                    aria-label={`用户菜单：${me.data.name}，${roleLabel}`}
                  >
                    <i aria-hidden="true">{initial}</i>
                    <span className="who-text">
                      <strong>{me.data.name}</strong>
                      <small>{roleLabel}</small>
                    </span>
                    <ChevronUp size={14} className="who-chevron" aria-hidden="true" />
                  </button>
                );
                return rail ? (
                  <Tooltip disabled={menu}>
                    <PopoverTrigger asChild>
                      <TooltipTrigger render={whoButton} />
                    </PopoverTrigger>
                    <TooltipContent side="right" sideOffset={10} className="whitespace-nowrap">
                      {`${me.data.name}（${roleLabel}）`}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <PopoverTrigger asChild>{whoButton}</PopoverTrigger>
                );
              })()}
              <PopoverContent
                ref={menuRef}
                side={mobile ? "top" : "right"}
                align={mobile ? "start" : "end"}
                sideOffset={8}
                collisionPadding={8}
                aria-label="用户菜单"
                className="user-menu w-60 p-1"
                onOpenAutoFocus={(e) => {
                  e.preventDefault();
                  menuRef.current?.querySelector<HTMLElement>(".user-menu-item")?.focus();
                }}
                onCloseAutoFocus={(e) => {
                  if (!skipMenuReturn.current) return;
                  skipMenuReturn.current = false;
                  e.preventDefault();
                }}
                onKeyDown={moveFocus}
              >
                <div className="user-menu-head">
                  <i aria-hidden="true">{initial}</i>
                  <span>
                    <strong>{me.data.name}</strong>
                    <small>
                      {me.data.username} {roleLabel}
                    </small>
                  </span>
                </div>
                <hr />
                <Link to="/settings" className="user-menu-item" onClick={leaveMenu}>
                  <Settings size={16} aria-hidden="true" />
                  个人设置
                </Link>
                {canViewAccounts && (
                  <Link to="/accounts" className="user-menu-item" onClick={leaveMenu}>
                    <Users size={16} aria-hidden="true" />
                    账户管理
                  </Link>
                )}
                <hr />
                <button
                  type="button"
                  className="user-menu-item"
                  data-tone="danger"
                  onClick={() => {
                    leaveMenu();
                    setLogoutOpen(true);
                  }}
                >
                  <LogOut size={16} aria-hidden="true" />
                  退出登录
                </button>
              </PopoverContent>
            </Popover>
          </div>
        </TooltipProvider>
      </aside>
      {mobile && drawer && (
        <div className="scrim" aria-hidden="true" onClick={() => setDrawer(false)} />
      )}
      <main>
        <section className="content" ref={content}>
          {mobile && !drawer && (
            <button
              type="button"
              ref={opener}
              className="menu-opener"
              aria-label="打开菜单"
              title="打开菜单"
              aria-expanded={false}
              aria-controls="console-sidebar"
              onClick={() => setDrawer(true)}
            >
              <Menu size={18} />
            </button>
          )}
          <WorkspaceRefresh key={path} path={path}>
            <div className="page" data-page-width={getPageWidthTier(path)}>
              {accessible ? (
                <div key={path} className="route-stage">
                  <Outlet />
                </div>
              ) : null}
            </div>
          </WorkspaceRefresh>
        </section>
      </main>
      <QuickNav open={quick} onOpenChange={setQuick} account={me.data} actions={quickActions} />
      <ShortcutSheet open={sheet} onOpenChange={setSheet} rows={shortcutRows} />
      <FormDialog
        open={logoutOpen}
        onOpenChange={(open) => {
          if (!loggingOut) setLogoutOpen(open);
        }}
        title="退出登录"
        description="确定要退出当前账户吗？"
        size="sm"
        submitText="退出登录"
        loading={loggingOut}
        onSubmit={() => void logout()}
        onCloseAutoFocus={(e) => {
          const t = userTrigger.current;
          if (t?.isConnected && !t.closest("[inert]")) {
            e.preventDefault();
            t.focus();
          }
        }}
      >
        {null}
      </FormDialog>
      {/* @starter:agent-start */}
      <AssistantDock />
      {/* @starter:agent-end */}
    </div>
  );
}
