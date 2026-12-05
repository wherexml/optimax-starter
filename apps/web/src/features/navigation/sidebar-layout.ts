export const SIDEBAR_MIN_WIDTH = 176;
export const SIDEBAR_MAX_WIDTH = 224;

export interface SidebarWidthInput {
  brandTitle: string;
  navLabels: readonly string[];
  groupLabels: readonly string[];
  collapsibleGroupLabels?: readonly string[];
  userName: string;
  roleLabel: string;
}

export type TextWidthMeasurer = (text: string, font: string) => number;

const FONT_FAMILY = 'Inter, "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
const BRAND_FONT = `600 16px ${FONT_FAMILY}`;
const NAV_LABEL_FONT = `600 14px ${FONT_FAMILY}`;
const GROUP_LABEL_FONT = `500 12px ${FONT_FAMILY}`;
const USER_NAME_FONT = `600 13px ${FONT_FAMILY}`;
const ROLE_LABEL_FONT = `400 12px ${FONT_FAMILY}`;

/** 各区域左右内边距、图标/头像、间距与折叠按钮的固定像素开销 */
const BRAND_CHROME_PX = 88;
const NAV_LINK_CHROME_PX = 54;
const GROUP_TITLE_CHROME_PX = 28;
const COLLAPSIBLE_GROUP_CHROME_PX = 72;
const IDENTITY_CHROME_PX = 78;

let cachedCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedCtx !== undefined) return cachedCtx;
  if (typeof document === "undefined") {
    cachedCtx = null;
    return null;
  }
  const canvas = document.createElement("canvas");
  cachedCtx = canvas.getContext("2d");
  return cachedCtx;
}

function parseFontPx(font: string): number {
  const match = /\b(\d+(?:\.\d+)?)px\b/.exec(font);
  return match ? Number(match[1]) : 14;
}

function defaultMeasureTextPx(text: string, font: string): number {
  if (!text) return 0;
  const ctx = getMeasureContext();
  if (ctx) {
    ctx.font = font;
    return ctx.measureText(text).width;
  }
  const fontSize = parseFontPx(font);
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) <= 0x7f ? fontSize * 0.58 : fontSize;
  }
  return width;
}

/**
 * 基于品牌名、当前可见菜单文案、分组标题与登录账号信息，
 * 在 176px–224px 紧凑区间内计算桌面侧栏展开宽度。
 */
export function computeSidebarExpandedWidth(
  input: SidebarWidthInput,
  measureTextPx: TextWidthMeasurer = defaultMeasureTextPx,
): number {
  let maxRequired = SIDEBAR_MIN_WIDTH;

  const brandWidth = measureTextPx(input.brandTitle.trim(), BRAND_FONT) + BRAND_CHROME_PX;
  if (brandWidth > maxRequired) maxRequired = brandWidth;

  for (const label of input.navLabels) {
    const required = measureTextPx(label.trim(), NAV_LABEL_FONT) + NAV_LINK_CHROME_PX;
    if (required > maxRequired) maxRequired = required;
  }

  for (const group of input.groupLabels) {
    const required = measureTextPx(group.trim(), GROUP_LABEL_FONT) + GROUP_TITLE_CHROME_PX;
    if (required > maxRequired) maxRequired = required;
  }

  for (const group of input.collapsibleGroupLabels ?? []) {
    const required = measureTextPx(group.trim(), NAV_LABEL_FONT) + COLLAPSIBLE_GROUP_CHROME_PX;
    if (required > maxRequired) maxRequired = required;
  }

  const userWidth = measureTextPx(input.userName.trim(), USER_NAME_FONT) + IDENTITY_CHROME_PX;
  const roleWidth = measureTextPx(input.roleLabel.trim(), ROLE_LABEL_FONT) + IDENTITY_CHROME_PX;
  maxRequired = Math.max(maxRequired, userWidth, roleWidth);

  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.ceil(maxRequired)));
}
