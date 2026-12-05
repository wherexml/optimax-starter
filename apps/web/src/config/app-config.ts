import { type Account, defaultPermissionCodes } from "@optimax-starter/api";
import {
  Activity,
  Boxes,
  LayoutDashboard,
  type LucideIcon,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";

const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const slug = metaEnv.VITE_APP_SLUG?.trim() || "optimax-starter";
const rawTitle = metaEnv.VITE_APP_TITLE?.trim() || "";
const title = rawTitle || "OptiMax";
const loginTitle = rawTitle && rawTitle !== "OptiMax" ? rawTitle : "Optimax Starter";
const loginTagline = metaEnv.VITE_APP_TAGLINE?.trim() || "";
const enableDemos = metaEnv.VITE_ENABLE_DEMOS !== "false";
const enableJobs = metaEnv.VITE_ENABLE_JOBS !== "false";
const enableApiTokens = metaEnv.VITE_ENABLE_API_TOKENS !== "false";

export const APP_CONFIG = {
  slug,
  title,
  loginTitle,
  loginTagline,
  logoSrc: "/brand/optimax-starter.svg",
  storagePrefix: slug,
  enableDemos,
  enableJobs,
  enableApiTokens,
} as const;

export function storageKey(suffix: string): string {
  return `${APP_CONFIG.storagePrefix}.${suffix}`;
}

export type NavTarget =
  | "/"
  // @starter:example-assets-start
  | "/assets"
  // @starter:example-assets-end
  | "/accounts"
  | "/permissions"
  | "/system"
  | "/audit"
  | "/settings"
  // @starter:nav-targets
  | "/demo/forms";

export interface NavLeafItem {
  kind: "item";
  to: NavTarget;
  label: string;
  icon: LucideIcon;
  collapsedIcon?: LucideIcon;
  collapsedLabel?: string;
  aliases: string[];
  permissionCode?: string;
  permissionCodes?: readonly string[];
  adminOnly?: boolean;
  demoOnly?: boolean;
  exact?: boolean;
  sidebar?: boolean;
  defaultSearch?: Record<string, string>;
  /** Optional key sequence such as "g a"; only entries the account can access are bound. */
  shortcut?: string;
}

export interface NavGroupItem {
  kind: "group";
  label: string;
  icon?: LucideIcon;
  defaultCollapsed?: boolean;
  adminOnly?: boolean;
  demoOnly?: boolean;
  // Enforces AGENTS.md max 2-level sidebar rule: groups can only contain leaf items, never nested groups.
  children: readonly NavLeafItem[];
}

export type NavNode = NavLeafItem | NavGroupItem;

// Single navigation registry shared by Sidebar, Mobile Drawer and Cmd/Ctrl+K QuickNav.
export const NAV_REGISTRY: readonly NavNode[] = [
  {
    kind: "item",
    to: "/",
    label: "概览",
    icon: LayoutDashboard,
    aliases: ["概览", "工作台", "总览", "dashboard", "home", "overview", "首页"],
    permissionCode: "workbench:read",
    exact: true,
    shortcut: "g o",
  },
  // @starter:example-assets-start
  {
    kind: "item",
    to: "/assets",
    label: "资产台账",
    icon: Boxes,
    aliases: ["assets", "ledger", "inventory", "资产"],
    permissionCode: "assets:read",
    shortcut: "g a",
  },
  // @starter:example-assets-end
  // @starter:nav-items
  {
    kind: "group",
    label: "系统管理",
    icon: Settings,
    defaultCollapsed: true,
    children: [
      {
        kind: "item",
        to: "/accounts",
        label: "账户管理",
        icon: Users,
        collapsedLabel: "系统管理 账户管理",
        aliases: ["accounts", "users", "members", "账户", "用户", "人员"],
        permissionCode: "accounts:read",
        adminOnly: true,
        shortcut: "g u",
      },
      {
        kind: "item",
        to: "/permissions",
        label: "系统权限",
        icon: ShieldCheck,
        collapsedLabel: "系统管理 系统权限",
        aliases: ["permissions", "rbac", "roles", "matrix", "权限", "角色矩阵"],
        permissionCode: "system:permission:read",
        adminOnly: true,
        shortcut: "g p",
      },
      {
        kind: "item",
        to: "/system",
        label: "系统配置",
        icon: Activity,
        collapsedLabel: "系统管理 系统配置",
        aliases: [
          "system",
          "status",
          "health",
          "ai",
          "circuit",
          "timezone",
          "系统",
          "探针",
          "熔断",
          "时区",
          "开关",
          ...(enableJobs ? ["jobs", "后台任务", "导出"] : []),
        ],
        permissionCodes: enableJobs
          ? ["system:settings:read", "system:ai:read", "jobs:read"]
          : ["system:settings:read", "system:ai:read"],
        adminOnly: true,
        defaultSearch: { tab: "status" },
        shortcut: "g s",
      },
      {
        kind: "item",
        to: "/audit",
        label: "操作日志",
        icon: ScrollText,
        collapsedLabel: "系统管理 操作日志",
        aliases: ["audit", "logs", "activity", "日志", "审计"],
        permissionCode: "audit:read",
        adminOnly: true,
        shortcut: "g l",
      },
    ],
  },
  {
    kind: "item",
    to: "/settings",
    label: "个人设置",
    icon: Settings,
    aliases: ["settings", "profile", "account", "password", "security", "设置", "资料", "密码"],
    sidebar: false,
    shortcut: "g e",
  },
  {
    kind: "group",
    label: "Demo",
    demoOnly: true,
    children: [
      {
        kind: "item",
        to: "/demo/forms",
        label: "表单弹窗",
        icon: SlidersHorizontal,
        collapsedIcon: SlidersHorizontal,
        collapsedLabel: "Demo 表单弹窗",
        aliases: ["forms", "modal", "dialog", "input", "表单", "弹窗", "输入框"],
        demoOnly: true,
      },
    ],
  },
];

type AccessSubject = Account | boolean | null | undefined;

function resolvePermissions(subject: AccessSubject): {
  isSuperAdmin: boolean;
  isAdminLike: boolean;
  codes: Set<string>;
} {
  if (typeof subject === "boolean") {
    const role = subject ? "super_admin" : "member";
    return {
      isSuperAdmin: subject,
      isAdminLike: subject,
      codes: new Set(defaultPermissionCodes(role)),
    };
  }
  if (!subject) {
    return { isSuperAdmin: false, isAdminLike: false, codes: new Set() };
  }
  const isSuperAdmin = subject.role === "super_admin";
  const isAdminLike = isSuperAdmin || subject.role === "admin";
  const list = isSuperAdmin
    ? defaultPermissionCodes("super_admin")
    : Array.isArray(subject.permissions)
      ? subject.permissions
      : defaultPermissionCodes(subject.role);
  return { isSuperAdmin, isAdminLike, codes: new Set(list) };
}

export function canAccessNavLeaf(leaf: NavLeafItem, subject: AccessSubject): boolean {
  if (leaf.demoOnly && !APP_CONFIG.enableDemos) return false;
  if (!leaf.permissionCode && !leaf.permissionCodes?.length && !leaf.adminOnly) {
    return true;
  }
  const { isSuperAdmin, isAdminLike, codes } = resolvePermissions(subject);
  if (isSuperAdmin) return true;
  if (leaf.permissionCode) return codes.has(leaf.permissionCode);
  if (leaf.permissionCodes?.length) {
    return leaf.permissionCodes.some((c) => codes.has(c));
  }
  return Boolean(leaf.adminOnly && isAdminLike);
}

export function getSidebarNodes(subject: AccessSubject): NavNode[] {
  const out: NavNode[] = [];
  for (const node of NAV_REGISTRY) {
    if (node.demoOnly && !APP_CONFIG.enableDemos) continue;
    if (node.kind === "item") {
      if (node.sidebar === false) continue;
      if (!canAccessNavLeaf(node, subject)) continue;
      out.push(node);
    } else {
      const children = node.children.filter(
        (child) => child.sidebar !== false && canAccessNavLeaf(child, subject),
      );
      if (children.length) out.push({ ...node, children });
    }
  }
  return out;
}

export interface QuickNavEntry {
  to: NavTarget;
  label: string;
  aliases: string[];
  admin: boolean;
  icon: LucideIcon;
  defaultSearch?: Record<string, string>;
  shortcut?: string;
}

export function getQuickNavEntries(subject: AccessSubject): QuickNavEntry[] {
  const entries: QuickNavEntry[] = [];
  for (const node of NAV_REGISTRY) {
    if (node.demoOnly && !APP_CONFIG.enableDemos) continue;
    if (node.kind === "item") {
      if (!canAccessNavLeaf(node, subject)) continue;
      entries.push({
        to: node.to,
        label: node.label,
        aliases: node.aliases,
        admin: Boolean(node.adminOnly),
        icon: node.collapsedIcon ?? node.icon,
        defaultSearch: node.defaultSearch,
        shortcut: node.shortcut,
      });
    } else {
      for (const child of node.children) {
        if (!canAccessNavLeaf(child, subject)) continue;
        entries.push({
          to: child.to,
          label: child.demoOnly ? `${child.label} Demo` : child.label,
          aliases: child.aliases,
          admin: Boolean(child.adminOnly || node.adminOnly),
          icon: child.collapsedIcon ?? child.icon,
          defaultSearch: child.defaultSearch,
          shortcut: child.shortcut,
        });
      }
    }
  }
  return entries;
}

export interface NavShortcut {
  to: NavTarget;
  label: string;
  /** Normalized sequence, e.g. "g a". */
  sequence: string;
  /** Display key caps, e.g. ["G", "A"]. */
  keys: string[];
  defaultSearch?: Record<string, string>;
}

/** Key sequences for pages the subject can open; inaccessible entries are neither bound nor listed. */
export function getNavShortcuts(subject: AccessSubject): NavShortcut[] {
  return getQuickNavEntries(subject)
    .filter((entry) => Boolean(entry.shortcut?.trim()))
    .map((entry) => {
      const parts = entry.shortcut!.trim().toLowerCase().split(/\s+/);
      return {
        to: entry.to,
        label: entry.label,
        sequence: parts.join(" "),
        keys: parts.map((k) => k.toUpperCase()),
        defaultSearch: entry.defaultSearch,
      };
    });
}

function flattenLeaves(): NavLeafItem[] {
  const leaves: NavLeafItem[] = [];
  for (const node of NAV_REGISTRY) {
    if (node.kind === "item") leaves.push(node);
    else leaves.push(...node.children);
  }
  return leaves;
}

export type PageWidthTier = "narrow" | "standard" | "wide";

const NARROW_PATHS = new Set(["/settings", "/permissions"]);
const WIDE_PATHS = new Set(["/assets", "/accounts", "/audit", "/system"]);

/**
 * 按页面原型分级约束超大屏内容宽度（全站统一左对齐贴齐侧栏基准轴，不居中跳动）：
 * - narrow (1080px): 表单配置与权限矩阵页，防止单行输入框拉宽过长
 * - standard (1560px): 总览仪表盘、可视化详情与组件演示页，维持图表最佳长宽比
 * - wide (1840px): 高密度数据台账列表与含宽表的系统配置页（系统配置内的表单面板内部单独限宽 1080px）
 */
export function getPageWidthTier(pathname: string): PageWidthTier {
  if (NARROW_PATHS.has(pathname)) return "narrow";
  if (WIDE_PATHS.has(pathname)) return "wide";
  return "standard";
}

export function isNavLeafActive(leaf: NavLeafItem, pathname: string): boolean {
  return leaf.exact
    ? pathname === leaf.to
    : pathname === leaf.to || pathname.startsWith(`${leaf.to}/`);
}

export function isPathAccessible(pathname: string, account: Account | null | undefined): boolean {
  if (!account) return true;
  if (pathname === "/login" || pathname === "/settings") return true;
  for (const leaf of flattenLeaves()) {
    if (isNavLeafActive(leaf, pathname)) return canAccessNavLeaf(leaf, account);
  }
  return true;
}

export function getFirstAccessiblePath(account: Account | null | undefined): NavTarget {
  for (const leaf of flattenLeaves()) {
    if (leaf.sidebar === false || leaf.demoOnly) continue;
    if (canAccessNavLeaf(leaf, account)) return leaf.to;
  }
  return "/settings";
}
