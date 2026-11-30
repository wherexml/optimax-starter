import type { ToolUIPart } from "ai";
import { describe, expect, it } from "vitest";
import {
  createToolUIRegistry,
  isPreliminaryToolPart,
  type ToolCardSpec,
  toolPartName,
  toolPartPhase,
} from "./react";

function toolPart(overrides: Omit<Partial<ToolUIPart>, "type"> & { type: string }): ToolUIPart {
  return {
    toolCallId: "call-1",
    input: {},
    ...overrides,
  } as ToolUIPart;
}

describe("toolPartName", () => {
  it("strips the tool- UI prefix", () => {
    expect(toolPartName(toolPart({ type: "tool-search_assets", state: "input-available" }))).toBe(
      "search_assets",
    );
  });

  it("leaves non tool parts untouched", () => {
    expect(toolPartName(toolPart({ type: "reasoning" }))).toBe("reasoning");
  });
});

describe("isPreliminaryToolPart", () => {
  it("is true only for streaming preliminary output", () => {
    expect(
      isPreliminaryToolPart(
        toolPart({ type: "tool-x", state: "output-available", preliminary: true } as never),
      ),
    ).toBe(true);
  });

  it("is false for final output and other states", () => {
    expect(
      isPreliminaryToolPart(toolPart({ type: "tool-x", state: "output-available" } as never)),
    ).toBe(false);
    expect(isPreliminaryToolPart(toolPart({ type: "tool-x", state: "input-available" }))).toBe(
      false,
    );
  });
});

describe("toolPartPhase", () => {
  it("treats preliminary output as running, not done", () => {
    expect(
      toolPartPhase(
        toolPart({ type: "tool-x", state: "output-available", preliminary: true } as never),
      ),
    ).toBe("running");
  });

  it("maps terminal states", () => {
    expect(toolPartPhase(toolPart({ type: "tool-x", state: "output-available" } as never))).toBe(
      "done",
    );
    expect(
      toolPartPhase(
        toolPart({ type: "tool-x", state: "output-error", errorText: "boom" } as never),
      ),
    ).toBe("error");
    expect(toolPartPhase(toolPart({ type: "tool-x", state: "output-denied" } as never))).toBe(
      "denied",
    );
    expect(
      toolPartPhase(
        toolPart({
          type: "tool-x",
          state: "approval-responded",
          approval: { id: "a1", approved: false },
        } as never),
      ),
    ).toBe("denied");
  });

  it("defaults to running for in-flight states", () => {
    expect(toolPartPhase(toolPart({ type: "tool-x", state: "input-streaming" }))).toBe("running");
    expect(toolPartPhase(toolPart({ type: "tool-x", state: "approval-requested" } as never))).toBe(
      "running",
    );
  });
});

describe("createToolUIRegistry", () => {
  it("registers, looks up and lists tool specs", () => {
    const registry = createToolUIRegistry<string>();
    registry
      .register("search_assets", { label: "检索资产台账", icon: "search" })
      .register("update_asset_stage", {
        label: "更新资产阶段",
        icon: "pencil",
        kind: "approval",
      });

    expect(registry.get("search_assets")?.label).toBe("检索资产台账");
    expect(registry.label("search_assets")).toBe("检索资产台账");
    expect(registry.names()).toEqual(["search_assets", "update_asset_stage"]);
    expect(registry.isApproval("update_asset_stage")).toBe(true);
    expect(registry.isApproval("search_assets")).toBe(false);
  });

  it("seeds from an initial record and falls back for unknown tools", () => {
    const initial: Record<string, ToolCardSpec<string>> = {
      get_console_overview: { label: "查看控制台概览", icon: "overview" },
    };
    const registry = createToolUIRegistry(initial);

    expect(registry.get("get_console_overview")?.icon).toBe("overview");
    expect(registry.label("missing_tool")).toBe("执行操作");
    expect(registry.isApproval("missing_tool")).toBe(false);
    expect(registry.get("missing_tool")).toBeUndefined();
  });

  it("exposes a progressText hook for streaming summaries", () => {
    const registry = createToolUIRegistry<string>();
    registry.register<{ done: number; total: number }>("search_assets", {
      label: "检索资产台账",
      icon: "search",
      progressText: (output) => `已读取 ${output.done}/${output.total}`,
    });
    expect(registry.get("search_assets")?.progressText?.({ done: 3, total: 9 } as never)).toBe(
      "已读取 3/9",
    );
  });
});
