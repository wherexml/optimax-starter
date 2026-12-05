import { describe, expect, it } from "vitest";
import {
  computeSidebarExpandedWidth,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "./sidebar-layout";

describe("computeSidebarExpandedWidth", () => {
  it("默认短菜单保持 176px 紧凑基准宽度以兼容桌面规范与 E2E 门禁", () => {
    const width = computeSidebarExpandedWidth({
      brandTitle: "OptiMax",
      navLabels: ["概览", "资产台账", "账户管理", "系统权限", "系统配置", "操作日志", "表单弹窗"],
      groupLabels: ["系统管理", "Demo"],
      userName: "本地管理员",
      roleLabel: "超级管理员",
    });
    expect(width).toBe(SIDEBAR_MIN_WIDTH);
    expect(width).toBe(176);
  });

  it("当存在较长业务菜单或品牌名时按内容在 (176, 224] 区间平滑扩宽", () => {
    const width = computeSidebarExpandedWidth({
      brandTitle: "OptiMax",
      navLabels: ["概览", "跨境供应链合规准入审查台账"],
      groupLabels: ["系统管理"],
      userName: "张敏",
      roleLabel: "管理员",
    });
    expect(width).toBeGreaterThan(SIDEBAR_MIN_WIDTH);
    expect(width).toBeLessThanOrEqual(SIDEBAR_MAX_WIDTH);

    const longBrandWidth = computeSidebarExpandedWidth({
      brandTitle: "中远海运智能制造平台",
      navLabels: ["概览", "资产台账"],
      groupLabels: [],
      userName: "演示用户",
      roleLabel: "成员",
    });
    expect(longBrandWidth).toBeGreaterThan(SIDEBAR_MIN_WIDTH);
    expect(longBrandWidth).toBeLessThanOrEqual(SIDEBAR_MAX_WIDTH);
  });

  it("超长文案严格钳制在 224px 上限内，交由省略号与即时 Tooltip 承载", () => {
    const width = computeSidebarExpandedWidth({
      brandTitle: "超长企业应用品牌名称用于测试侧边栏最大宽度边界限制",
      navLabels: ["这是一个超过二十五个汉字的超长导航菜单项用于验证钳制逻辑与溢出提示"],
      groupLabels: ["超长二级分组标题名称验证截断保护行为"],
      userName: "超长登录人显示名称测试",
      roleLabel: "超长角色称谓描述测试",
    });
    expect(width).toBe(SIDEBAR_MAX_WIDTH);
    expect(width).toBe(224);
  });

  it("支持自定义文本宽度测量器以配合浏览器字体精确度量", () => {
    const width = computeSidebarExpandedWidth(
      {
        brandTitle: "App",
        navLabels: ["超宽导航条目"],
        groupLabels: [],
        userName: "A",
        roleLabel: "B",
      },
      (text) => (text === "超宽导航条目" ? 156 : 24),
    );
    expect(width).toBe(210);
  });

  it("支持可折叠分组按钮的图标与箭头额外宽度预留并钳制上限", () => {
    const width = computeSidebarExpandedWidth(
      {
        brandTitle: "App",
        navLabels: ["概览"],
        groupLabels: [],
        collapsibleGroupLabels: ["系统治理与权限中心"],
        userName: "A",
        roleLabel: "B",
      },
      (text) => (text === "系统治理与权限中心" ? 128 : 24),
    );
    expect(width).toBe(200);

    const clamped = computeSidebarExpandedWidth({
      brandTitle: "App",
      navLabels: ["概览"],
      groupLabels: [],
      collapsibleGroupLabels: ["这是一个非常非常长的可折叠二级导航分组名称用于测试宽度上限钳制"],
      userName: "A",
      roleLabel: "B",
    });
    expect(clamped).toBe(SIDEBAR_MAX_WIDTH);
  });
});
