"use client";

import { Button } from "@optimax-starter/ui/components/button";
import { cn } from "@optimax-starter/ui/lib/utils";
import { Maximize2, Minimize2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface CanvasShellProps {
  /** 最左侧：视图 / 模式 / 场景切换器（如 SegmentedControl）。 */
  switcher?: ReactNode;
  /** 紧邻切换器右侧：高频主工作流动作（如试运行、追踪方向、聚光灯开关）。 */
  primaryActions?: ReactNode;
  /** 紧邻主动作右侧：实时节点统计或内联 Progress 状态条。 */
  status?: ReactNode;
  /** 右侧窗口级补充动作（仅放低频容器级控制；默认空，只显示全屏按钮）。 */
  rightActions?: ReactNode;
  /** 画布左下角浮层：相机控制（适应画布、缩放、重置位置）。 */
  bottomLeft?: ReactNode;
  /** 画布右下角浮层：可折叠图例等；右侧属性抽屉展开时自动左移避让。 */
  bottomRight?: ReactNode;
  /** 画布右侧内嵌属性抽屉内容。 */
  inspector?: ReactNode;
  /** 右侧属性抽屉是否展开。 */
  inspectorOpen?: boolean;
  /** 受控全屏态。 */
  fullscreen?: boolean;
  /** 非受控初始全屏态。 */
  defaultFullscreen?: boolean;
  /** 全屏态变更回调。 */
  onFullscreenChange?: (fullscreen: boolean) => void;
  /** 是否内置全屏展开按钮，默认 true。 */
  enableFullscreen?: boolean;
  /** 是否支持快捷键（Esc 退出全屏，F 切换全屏），默认 true。 */
  enableShortcut?: boolean;
  /** 画布主内容区（Canvas2D / SVG / ReactFlow / 泳道等）。 */
  children: ReactNode;
  /** 嵌入态视口高度样式类，默认 h-[460px] sm:h-[520px]。 */
  viewportClassName?: string;
  /** 画布外层容器 aria-label。 */
  ariaLabel?: string;
  className?: string;
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

/**
 * 共享画布全屏容器（左重心统一顶栏 + 真正全屏展开）：
 * - 左侧固定承载切换器、高频主动作与实时状态，禁止将切换项推向最右；
 * - 右侧只留窗口级「全屏 / 退出全屏 Esc」，内嵌态与全屏态共用同一顶栏与 React 子树（不重置相机/拖拽状态）。
 */
export function CanvasShell({
  switcher,
  primaryActions,
  status,
  rightActions,
  bottomLeft,
  bottomRight,
  inspector,
  inspectorOpen = false,
  fullscreen,
  defaultFullscreen = false,
  onFullscreenChange,
  enableFullscreen = true,
  enableShortcut = true,
  children,
  viewportClassName,
  ariaLabel = "交互画布",
  className,
}: CanvasShellProps) {
  const shellRef = useRef<HTMLElement>(null);
  const [innerFullscreen, setInnerFullscreen] = useState(defaultFullscreen);
  const isControlled = fullscreen !== undefined;
  const isFullscreen = isControlled ? fullscreen : innerFullscreen;

  const setFullscreen = useCallback(
    (next: boolean) => {
      if (!isControlled) setInnerFullscreen(next);
      onFullscreenChange?.(next);
    },
    [isControlled, onFullscreenChange],
  );

  // Promote the exact same DOM node to browser Top Layer via popover="manual" when fullscreen,
  // escaping ancestor `container-type: inline-size` / `transform` / `overflow` without unmounting children.
  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!isFullscreen || !el || typeof document === "undefined") return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const supportsPopover = typeof el.showPopover === "function";
    if (supportsPopover) {
      el.setAttribute("popover", "manual");
      try {
        if (!el.matches(":popover-open")) {
          el.showPopover();
        }
      } catch {
        // Ignore if environment rejects popover activation; fixed inset-0 fallback still applies.
      }
    }

    return () => {
      document.body.style.overflow = prevOverflow;
      if (supportsPopover) {
        try {
          if (el.matches(":popover-open")) {
            el.hidePopover();
          }
        } catch {
          // Ignore already-closed popover.
        }
        el.removeAttribute("popover");
      }
    };
  }, [isFullscreen]);

  // Keyboard shortcuts: Esc exits fullscreen; F toggles fullscreen when outside text inputs.
  useEffect(() => {
    if (!enableFullscreen || !enableShortcut || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        e.preventDefault();
        setFullscreen(false);
        return;
      }
      if (
        (e.key === "f" || e.key === "F") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !isEditableEventTarget(e.target)
      ) {
        e.preventDefault();
        setFullscreen(!isFullscreen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableFullscreen, enableShortcut, isFullscreen, setFullscreen]);

  const hasLeftToolbar = Boolean(switcher || primaryActions || status);
  const hasRightToolbar = Boolean(rightActions || enableFullscreen);
  const showToolbar = hasLeftToolbar || hasRightToolbar;

  return (
    <section
      ref={shellRef}
      data-slot="canvas-shell"
      data-fullscreen={isFullscreen ? "true" : "false"}
      aria-label={ariaLabel}
      className={cn(
        "flex flex-col overflow-hidden bg-card text-foreground",
        isFullscreen
          ? "fixed inset-0 z-[45] m-0 h-dvh w-screen max-h-none max-w-none rounded-none border-0 p-0"
          : "relative rounded-xl border-[0.5px] border-border",
        className,
      )}
    >
      {showToolbar ? (
        <div
          data-slot="canvas-shell-toolbar"
          className="flex min-h-11 flex-none items-start justify-between gap-2 border-b-[0.5px] border-border bg-card px-3 py-2"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {switcher ? <div className="flex items-center">{switcher}</div> : null}
            {switcher && (primaryActions || status) ? (
              <span aria-hidden="true" className="h-4 w-[0.5px] shrink-0 bg-border" />
            ) : null}
            {primaryActions ? (
              <div className="flex flex-wrap items-center gap-1.5">{primaryActions}</div>
            ) : null}
            {status ? (
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-muted-foreground">
                {status}
              </div>
            ) : null}
          </div>

          {hasRightToolbar ? (
            <div className="flex min-h-8 shrink-0 items-center gap-1.5">
              {rightActions}
              {enableFullscreen ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-pressed={isFullscreen}
                  aria-label={isFullscreen ? "退出全屏" : "全屏展开画布"}
                  title={isFullscreen ? "退出全屏 (Esc)" : "全屏展开画布 (快捷键 F)"}
                  onClick={() => setFullscreen(!isFullscreen)}
                >
                  {isFullscreen ? (
                    <Minimize2 className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="size-3.5" aria-hidden="true" />
                  )}
                  <span>{isFullscreen ? "退出全屏" : "全屏"}</span>
                  {isFullscreen ? (
                    <kbd className="ml-0.5 rounded border-[0.5px] border-border bg-[var(--surface-subtle)] px-1 font-mono text-xs leading-4 text-muted-foreground">
                      Esc
                    </kbd>
                  ) : null}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        data-slot="canvas-shell-viewport"
        data-inspector-open={inspectorOpen ? "true" : "false"}
        className={cn(
          "relative min-h-0 w-full overflow-hidden bg-[var(--surface-subtle)]",
          isFullscreen ? "flex-1" : (viewportClassName ?? "h-[460px] sm:h-[520px]"),
        )}
      >
        {children}

        {bottomLeft ? (
          <div
            data-slot="canvas-shell-bottom-left"
            className="pointer-events-auto absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-1.5"
          >
            {bottomLeft}
          </div>
        ) : null}

        {bottomRight ? (
          <div
            data-slot="canvas-shell-bottom-right"
            className={cn(
              "pointer-events-auto absolute bottom-3 z-10 transition-[right] duration-200 ease-out",
              inspector && inspectorOpen ? "right-[292px]" : "right-3",
            )}
          >
            {bottomRight}
          </div>
        ) : null}

        {inspector ? (
          <aside
            data-slot="canvas-shell-inspector"
            data-open={inspectorOpen ? "true" : "false"}
            aria-label="节点属性"
            className={cn(
              "absolute top-3 right-3 bottom-3 z-20 flex w-[268px] flex-col overflow-hidden rounded-lg border-[0.5px] border-border bg-card/96 shadow-md backdrop-blur-xs transition-[transform,opacity] duration-200 ease-out",
              inspectorOpen
                ? "pointer-events-auto translate-x-0 opacity-100"
                : "pointer-events-none translate-x-[calc(100%+20px)] opacity-0",
            )}
          >
            {inspector}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
