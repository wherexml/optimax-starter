import type { ToolUIPart } from "ai";

export { useChat } from "@ai-sdk/react";
export {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
export type { ToolUIPart, UIMessage, UIMessagePart } from "ai";

export type ToolPhase = "running" | "done" | "error" | "denied";

/** Tool name without the `tool-` UI part prefix. */
export function toolPartName(part: ToolUIPart): string {
  return part.type.startsWith("tool-") ? part.type.slice(5) : part.type;
}

/** A streaming intermediate progress result, flagged by the SDK as not final. */
export function isPreliminaryToolPart(part: ToolUIPart): boolean {
  return part.state === "output-available" && "preliminary" in part && part.preliminary === true;
}

/** Phase of a tool part; preliminary streaming output still counts as running. */
export function toolPartPhase(part: ToolUIPart): ToolPhase {
  if (isPreliminaryToolPart(part)) return "running";
  if (part.state === "output-available") return "done";
  if (part.state === "output-error") return "error";
  if (
    part.state === "output-denied" ||
    (part.state === "approval-responded" && !part.approval.approved)
  ) {
    return "denied";
  }
  return "running";
}

export type ToolCardProps<TOutput = unknown, TInput = unknown> = {
  name: string;
  part: ToolUIPart;
  phase: ToolPhase;
  preliminary: boolean;
  input: TInput;
  output: TOutput;
};

export type ToolCardSpec<TNode = unknown, TOutput = unknown, TInput = unknown> = {
  label: string;
  icon: TNode;
  kind?: "read" | "navigate" | "approval";
  /** Optional concise live progress string shown in the step header while streaming. */
  progressText?: (output: TOutput) => string | undefined;
  /** Render the step body for streaming preliminary progress or final output. */
  render?: (props: ToolCardProps<TOutput, TInput>) => TNode;
};

export type ToolUIRegistry<TNode = unknown> = {
  get: (name: string) => ToolCardSpec<TNode> | undefined;
  register: <TOutput = unknown, TInput = unknown>(
    name: string,
    spec: ToolCardSpec<TNode, TOutput, TInput>,
  ) => ToolUIRegistry<TNode>;
  label: (name: string) => string;
  isApproval: (name: string) => boolean;
  names: () => string[];
};

/** Declarative tool UI registry modeled after assistant-ui's per-tool registration pattern. */
export function createToolUIRegistry<TNode = unknown>(
  initial: Record<string, ToolCardSpec<TNode>> = {},
): ToolUIRegistry<TNode> {
  const entries = new Map<string, ToolCardSpec<TNode>>(Object.entries(initial));
  const registry: ToolUIRegistry<TNode> = {
    get: (name) => entries.get(name),
    register(name, spec) {
      entries.set(name, spec as ToolCardSpec<TNode>);
      return registry;
    },
    label: (name) => entries.get(name)?.label ?? "执行操作",
    isApproval: (name) => entries.get(name)?.kind === "approval",
    names: () => [...entries.keys()],
  };
  return registry;
}
