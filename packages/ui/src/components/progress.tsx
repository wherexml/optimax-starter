import { DATA_TONE_STYLES } from "@optimax-starter/ui/lib/data-tone";
import { cn } from "@optimax-starter/ui/lib/utils";
import type { ReactNode } from "react";

/** 严格限制在品牌蓝、琥珀告警、红色失败与中性灰，禁止绿色或紫色主题色。 */
export type ProgressTone = "brand" | "warning" | "danger" | "neutral";
export type ProgressSize = "sm" | "md" | "lg";

const TRACK_SIZE_CLASSES: Record<ProgressSize, string> = {
  sm: "h-1",
  md: "h-1.5",
  lg: "h-2",
};

function resolveToneColor(tone: ProgressTone): string {
  return DATA_TONE_STYLES[tone].solid;
}

function clampPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export interface ProgressProps {
  /** 当前进度值（默认 0-100）；indeterminate 为 true 时忽略。 */
  value?: number;
  /** 进度最大值，默认 100。 */
  max?: number;
  /** 不确定进度态（排队中、连接探测等无明确百分比场景）。 */
  indeterminate?: boolean;
  /** 轨道高度：sm 4px / md 6px / lg 8px。 */
  size?: ProgressSize;
  /** 语义色调：仅支持 brand / warning / danger / neutral。 */
  tone?: ProgressTone;
  /** 顶部左侧标题或状态说明（stacked 布局）。 */
  label?: ReactNode;
  /** 顶部右侧补充信息（stacked 布局，传入时优先于默认百分比）。 */
  meta?: ReactNode;
  /** 是否显示百分比数值（stacked 在顶部右侧，inline 在轨道右侧）。 */
  showValue?: boolean;
  /** 布局模式：stacked 上下结构（默认），inline 紧凑单行（表格与顶栏）。 */
  layout?: "stacked" | "inline";
  /** 辅助技术可读标签。 */
  ariaLabel?: string;
  className?: string;
  trackClassName?: string;
}

/** 标准进度条原语，统一异步任务、导入导出与画布试运行的视觉和语义口径。 */
export function Progress({
  value = 0,
  max = 100,
  indeterminate = false,
  size = "md",
  tone = "brand",
  label,
  meta,
  showValue = false,
  layout = "stacked",
  ariaLabel,
  className,
  trackClassName,
}: ProgressProps) {
  const pct = clampPercent(value, max);
  const roundedPct = Math.round(pct);
  const fillColor = resolveToneColor(tone);

  const track = (
    <div
      data-slot="progress-track"
      role="progressbar"
      aria-label={ariaLabel ?? (typeof label === "string" ? label : "进度")}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={indeterminate ? undefined : Math.round(Math.max(0, Math.min(max, value)))}
      className={cn(
        "relative block w-full overflow-hidden rounded-full bg-muted",
        TRACK_SIZE_CLASSES[size],
        layout === "inline" && "min-w-14 flex-1",
        trackClassName,
      )}
    >
      {indeterminate ? (
        <span
          data-slot="progress-indicator"
          className="absolute inset-y-0 block w-[36%] rounded-full animate-[optimax-progress-indeterminate_1.35s_cubic-bezier(0.22,1,0.36,1)_infinite] motion-reduce:left-0 motion-reduce:w-1/3 motion-reduce:animate-none"
          style={{ backgroundColor: fillColor }}
        />
      ) : (
        <span
          data-slot="progress-indicator"
          className="block h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%`, backgroundColor: fillColor }}
        />
      )}
    </div>
  );

  if (layout === "inline") {
    return (
      <div
        data-slot="progress"
        data-layout="inline"
        className={cn("flex min-w-24 items-center gap-2", className)}
      >
        {label ? (
          <span className="shrink-0 text-xs font-medium text-foreground">{label}</span>
        ) : null}
        {track}
        {meta !== undefined ? (
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{meta}</span>
        ) : showValue ? (
          <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
            {indeterminate ? "—" : `${roundedPct}%`}
          </span>
        ) : null}
      </div>
    );
  }

  const rightSlot =
    meta !== undefined ? (
      <span
        className={cn(
          "shrink-0 text-xs tabular-nums",
          tone === "danger" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {meta}
      </span>
    ) : showValue ? (
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {indeterminate ? "—" : `${roundedPct}%`}
      </span>
    ) : null;

  return (
    <div
      data-slot="progress"
      data-layout="stacked"
      className={cn("flex flex-col gap-1.5", className)}
    >
      {label || rightSlot ? (
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-medium text-foreground">{label}</span>
          {rightSlot}
        </div>
      ) : null}
      {track}
    </div>
  );
}

export interface ProgressSegment {
  key: string;
  label?: string;
  value: number;
  tone?: ProgressTone;
}

export interface SegmentedProgressProps {
  segments: readonly ProgressSegment[];
  /** 分母总量；未传时取各分段值之和（不小于 100 时可显式传 100）。 */
  total?: number;
  size?: ProgressSize;
  label?: ReactNode;
  meta?: ReactNode;
  showLegend?: boolean;
  ariaLabel?: string;
  className?: string;
}

/** 多段堆叠进度条，用于批量导入/同步的成功、跳过与失败分项展示。 */
export function SegmentedProgress({
  segments,
  total,
  size = "lg",
  label,
  meta,
  showLegend = false,
  ariaLabel,
  className,
}: SegmentedProgressProps) {
  const sum = segments.reduce((acc, seg) => acc + Math.max(0, Number(seg.value) || 0), 0);
  const denom = total !== undefined && total > 0 ? total : Math.max(sum, 1);

  return (
    <div data-slot="segmented-progress" className={cn("flex flex-col gap-1.5", className)}>
      {label || meta ? (
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-medium text-foreground">{label}</span>
          {meta ? (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{meta}</span>
          ) : null}
        </div>
      ) : null}
      <div
        role="img"
        aria-label={ariaLabel ?? (typeof label === "string" ? label : "分段进度")}
        className={cn(
          "flex w-full gap-0.5 overflow-hidden rounded-full bg-muted",
          TRACK_SIZE_CLASSES[size],
        )}
      >
        {segments.map((seg, idx) => {
          const val = Math.max(0, Number(seg.value) || 0);
          const pct = Math.min(100, (val / denom) * 100);
          if (pct <= 0) return null;
          const color = resolveToneColor(seg.tone ?? "brand");
          return (
            <span
              key={seg.key}
              className={cn(
                "block h-full transition-[width] duration-200 ease-out motion-reduce:transition-none",
                idx === 0 && "rounded-l-full",
                idx === segments.length - 1 && "rounded-r-full",
              )}
              style={{ width: `${pct}%`, backgroundColor: color }}
            />
          );
        })}
      </div>
      {showLegend ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {segments.map((seg) => (
            <span key={seg.key} className="inline-flex items-center gap-1.5 tabular-nums">
              <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: resolveToneColor(seg.tone ?? "brand") }}
              />
              <span>{seg.label ?? seg.key}</span>
              <span className="font-medium text-foreground">
                {seg.value.toLocaleString("zh-CN")}
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
