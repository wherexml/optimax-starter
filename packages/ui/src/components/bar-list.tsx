import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@optimax-starter/ui/components/chart";
import { DATA_TONE_STYLES, type DataTone } from "@optimax-starter/ui/lib/data-tone";
import { cn } from "@optimax-starter/ui/lib/utils";
import { type KeyboardEvent, type ReactNode, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

export interface BarListSegment {
  key: string;
  label: string;
  value: number;
  tone?: DataTone;
}

export interface BarListDetail {
  label: string;
  value: string | number;
  tone?: DataTone;
}

export interface BarListItem {
  key: string;
  label: string;
  value: number;
  valueLabel?: string;
  tone?: DataTone;
  /** 堆叠分段数据（例如 已登记 + 待复核）；存在时自动切换为堆叠柱状图 */
  segments?: readonly BarListSegment[];
  /** 悬浮提示中的补充明细行 */
  details?: readonly BarListDetail[];
  /** 当前条目是否处于选中筛选态 */
  selected?: boolean;
  /** 保留向后兼容字段 */
  badge?: ReactNode;
}

export interface BarListProps {
  items: readonly BarListItem[];
  maxValue?: number;
  /** 柱状图朝向：horizontal 适合紧凑排行与中文长标签，vertical 适合宽卡片多分类对比 */
  orientation?: "horizontal" | "vertical";
  /** 点击条目或堆叠某一段时的回调 */
  onItemClick?: (item: BarListItem, segmentKey?: string) => void;
  /** 无障碍按钮名称构造器（用于屏幕阅读器与键盘交互） */
  getItemAriaLabel?: (item: BarListItem) => string;
  /** 数值名称，用于单序列悬浮提示主行（默认 "数值"） */
  valueLabelText?: string;
  /** 数值单位，用于悬浮提示展示（如 "项"、"次"） */
  valueUnit?: string;
  /** 悬浮提示底部的简短交互引导（仅在可点击时显示） */
  actionHint?: string;
  /** 是否显示网格参考线 */
  showGrid?: boolean;
  /** 是否显示数值刻度轴 */
  showAxis?: boolean;
  /** 堆叠模式下是否展示顶部精简图例 */
  showLegend?: boolean;
  /** 是否直接显示柱尾/柱顶数值 */
  showValueLabels?: boolean;
  /** 柱体粗细（px） */
  barSize?: number;
  /** 固定图表高度（px） */
  height?: number;
  /** 紧凑布局（用于顶部概览等低高度卡片） */
  compact?: boolean;
  /** 向后兼容保留 */
  renderRow?: (item: BarListItem, content: ReactNode) => ReactNode;
  emptyLabel?: string;
  className?: string;
}

interface ChartDatum {
  key: string;
  label: string;
  value: number;
  displayValue: string;
  tone: DataTone;
  selected: boolean;
  item: BarListItem;
  segmentKeys: string[];
  [segmentKey: string]: unknown;
}

interface SegmentMeta {
  key: string;
  label: string;
  tone: DataTone;
}

interface CustomBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: ChartDatum;
}

interface CustomTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
}

interface BarTooltipPayloadEntry {
  payload?: ChartDatum;
}

function getToneBarFill(tone: DataTone = "brand"): string {
  if (tone === "neutral") {
    return "color-mix(in srgb, var(--foreground) 24%, var(--card))";
  }
  return DATA_TONE_STYLES[tone].solid;
}

function estimateTextWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 255 ? 12.2 : 6.8;
  }
  return width;
}

function truncateLabel(text: string, maxPx: number): string {
  if (estimateTextWidth(text) <= maxPx) return text;
  let out = "";
  let acc = 0;
  for (const ch of text) {
    const w = ch.charCodeAt(0) > 255 ? 12.2 : 6.8;
    if (acc + w + 10 > maxPx) break;
    out += ch;
    acc += w;
  }
  return out ? `${out}…` : text;
}

function roundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: readonly [number, number, number, number],
): string {
  const maxR = Math.min(w / 2, h / 2);
  const tl = Math.max(0, Math.min(radii[0], maxR));
  const tr = Math.max(0, Math.min(radii[1], maxR));
  const br = Math.max(0, Math.min(radii[2], maxR));
  const bl = Math.max(0, Math.min(radii[3], maxR));

  return [
    `M ${x + tl},${y}`,
    `H ${x + w - tr}`,
    tr > 0 ? `Q ${x + w},${y} ${x + w},${y + tr}` : "",
    `V ${y + h - br}`,
    br > 0 ? `Q ${x + w},${y + h} ${x + w - br},${y + h}` : "",
    `H ${x + bl}`,
    bl > 0 ? `Q ${x},${y + h} ${x},${y + h - bl}` : "",
    `V ${y + tl}`,
    tl > 0 ? `Q ${x},${y} ${x + tl},${y}` : "",
    "Z",
  ]
    .filter(Boolean)
    .join(" ");
}

function formatNumber(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString("zh-CN") : "0";
}

function BarTooltipCard({
  active,
  payload,
  segmentMetas,
  totalSum,
  valueLabelText = "数值",
  valueUnit,
  actionHint,
}: {
  active?: boolean;
  payload?: readonly BarTooltipPayloadEntry[];
  segmentMetas: readonly SegmentMeta[];
  totalSum: number;
  valueLabelText?: string;
  valueUnit?: string;
  actionHint?: string;
}) {
  if (!active || !payload?.length) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  const { item } = datum;
  const hasSegments = segmentMetas.length > 0 && Boolean(item.segments?.length);
  const unitSuffix = valueUnit ? ` ${valueUnit}` : "";
  const sharePct = totalSum > 0 ? Math.round((item.value / totalSum) * 1000) / 10 : null;

  return (
    <div className="min-w-[152px] rounded-lg border-[0.5px] border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1.5 flex items-center justify-between gap-3 font-medium text-foreground">
        <span>{item.label}</span>
        {item.selected ? (
          <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground">
            已筛选
          </span>
        ) : null}
      </div>

      {hasSegments ? (
        <div className="flex flex-col gap-1">
          {segmentMetas.map((seg) => {
            const segItem = item.segments?.find((s) => s.key === seg.key);
            const segVal = segItem?.value ?? 0;
            const segPct = item.value > 0 ? Math.round((segVal / item.value) * 100) : 0;
            return (
              <div key={seg.key} className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-2 flex-none rounded-[2px]"
                    style={{ backgroundColor: getToneBarFill(seg.tone) }}
                  />
                  <span>{seg.label}</span>
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatNumber(segVal)}
                  {unitSuffix}
                  <span className="ml-1 font-normal text-muted-foreground">({segPct}%)</span>
                </span>
              </div>
            );
          })}
          <div className="mt-1 flex items-center justify-between gap-4 border-t-[0.5px] border-border pt-1">
            <span className="text-muted-foreground">合计</span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatNumber(item.value)}
              {unitSuffix}
              {sharePct !== null && totalSum !== item.value ? (
                <span className="ml-1 font-normal text-muted-foreground">({sharePct}%)</span>
              ) : null}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2 flex-none rounded-[2px]"
                style={{ backgroundColor: getToneBarFill(item.tone ?? "brand") }}
              />
              <span>{valueLabelText}</span>
            </span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatNumber(item.value)}
              {unitSuffix}
              {sharePct !== null && totalSum !== item.value ? (
                <span className="ml-1 font-normal text-muted-foreground">({sharePct}%)</span>
              ) : null}
            </span>
          </div>
          {item.details?.map((detail) => (
            <div key={detail.label} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {detail.tone ? (
                  <span
                    aria-hidden="true"
                    className="size-2 flex-none rounded-[2px]"
                    style={{ backgroundColor: getToneBarFill(detail.tone) }}
                  />
                ) : null}
                <span>{detail.label}</span>
              </span>
              <span className="font-medium text-foreground tabular-nums">
                {typeof detail.value === "number" ? formatNumber(detail.value) : detail.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {actionHint ? (
        <div className="mt-1.5 border-t-[0.5px] border-border pt-1 text-[11px] text-muted-foreground">
          {actionHint}
        </div>
      ) : null}
    </div>
  );
}

/**
 * 基于 shadcn/ui Chart 与 Recharts 的现代柱状图组件，支持水平/竖向展示、多段堆叠、
 * 悬浮明细提示、选中聚焦高亮及点击下钻/筛选。
 */
export function BarList({
  items,
  maxValue,
  orientation = "horizontal",
  onItemClick,
  getItemAriaLabel,
  valueLabelText = "数值",
  valueUnit,
  actionHint,
  showGrid,
  showAxis,
  showLegend = true,
  showValueLabels = true,
  barSize,
  height,
  compact = false,
  emptyLabel = "暂无排行数据",
  className,
}: BarListProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const lastSegmentClickAt = useRef<number>(0);

  const segmentMetas = useMemo<SegmentMeta[]>(() => {
    const map = new Map<string, SegmentMeta>();
    for (const item of items) {
      if (!item.segments?.length) continue;
      for (const seg of item.segments) {
        if (!map.has(seg.key)) {
          map.set(seg.key, {
            key: seg.key,
            label: seg.label,
            tone: seg.tone ?? "brand",
          });
        }
      }
    }
    return [...map.values()];
  }, [items]);

  const isStacked = segmentMetas.length > 0;
  const hasSelection = items.some((item) => item.selected);
  const totalSum = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.value), 0),
    [items],
  );

  const chartData = useMemo<ChartDatum[]>(() => {
    return items.map((item) => {
      const datum: ChartDatum = {
        key: item.key,
        label: item.label,
        value: Math.max(0, item.value),
        displayValue: item.valueLabel ?? formatNumber(item.value),
        tone: item.tone ?? "brand",
        selected: Boolean(item.selected),
        item,
        segmentKeys: [],
      };
      if (isStacked) {
        for (const meta of segmentMetas) {
          const matched = item.segments?.find((s) => s.key === meta.key);
          const segVal = Math.max(0, matched?.value ?? 0);
          datum[`seg_${meta.key}`] = segVal;
          if (segVal > 0) datum.segmentKeys.push(meta.key);
        }
      }
      return datum;
    });
  }, [items, isStacked, segmentMetas]);

  const datumMap = useMemo(() => new Map(chartData.map((d) => [d.key, d])), [chartData]);

  const chartConfig = useMemo<ChartConfig>(() => {
    const cfg: ChartConfig = {};
    if (isStacked) {
      for (const seg of segmentMetas) {
        cfg[`seg_${seg.key}`] = {
          label: seg.label,
          color: getToneBarFill(seg.tone),
        };
      }
    } else {
      cfg.value = {
        label: "数值",
        color: "var(--primary)",
      };
    }
    return cfg;
  }, [isStacked, segmentMetas]);

  if (!items.length) {
    return <p className={cn("m-0 text-xs text-muted-foreground", className)}>{emptyLabel}</p>;
  }

  const ceiling = Math.max(maxValue ?? Math.max(...chartData.map((d) => d.value), 1), 1);
  const verticalDomain: [number, number | "auto"] =
    maxValue !== undefined ? [0, ceiling] : [0, "auto"];
  const isVertical = orientation === "vertical";
  const resolvedShowGrid = showGrid ?? isVertical;
  const resolvedShowAxis = showAxis ?? isVertical;
  const interactive = Boolean(onItemClick);

  const triggerClick = (item: BarListItem, segmentKey?: string) => {
    if (!onItemClick) return;
    if (segmentKey !== undefined) {
      lastSegmentClickAt.current = Date.now();
    } else if (Date.now() - lastSegmentClickAt.current < 120) {
      return;
    }
    onItemClick(item, segmentKey);
  };

  const getOpacity = (datum: ChartDatum): number => {
    if (hoveredKey !== null) {
      return hoveredKey === datum.key ? 1 : 0.42;
    }
    if (hasSelection) {
      return datum.selected ? 1 : 0.34;
    }
    return 1;
  };

  const legendNode =
    isStacked && showLegend ? (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {segmentMetas.map((seg) => (
          <span key={seg.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2 flex-none rounded-[2px]"
              style={{ backgroundColor: getToneBarFill(seg.tone) }}
            />
            <span>{seg.label}</span>
          </span>
        ))}
      </div>
    ) : null;

  const getAccessibleLabel = (item: BarListItem) =>
    getItemAriaLabel ? getItemAriaLabel(item) : `${item.label} ${item.valueLabel ?? item.value}`;

  const handleInteractiveKeyDown = (event: KeyboardEvent<SVGGElement>, item: BarListItem) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      triggerClick(item);
    }
  };

  if (isVertical) {
    const resolvedHeight = height ?? 224;
    const resolvedBarSize = barSize ?? (items.length <= 6 ? 32 : 26);

    const renderVerticalShape = (segmentKey?: string) => {
      return (rawProps: unknown) => {
        const props = rawProps as CustomBarShapeProps;
        const { x = 0, y = 0, width = 0, height: h = 0, fill, payload } = props;
        if (!payload || width <= 0 || h <= 0) return null;

        const isSingleOrTop =
          !segmentKey ||
          payload.segmentKeys.length <= 1 ||
          payload.segmentKeys[payload.segmentKeys.length - 1] === segmentKey;
        const hasSegmentBelow =
          Boolean(segmentKey) && payload.segmentKeys.indexOf(segmentKey ?? "") > 0;

        let drawY = y;
        let drawH = h;
        if (hasSegmentBelow && drawH > 3) {
          drawH -= 1.5;
        }
        if (drawH < 3 && h > 0) {
          drawY = y + h - 3;
          drawH = 3;
        }

        const radius: [number, number, number, number] = isSingleOrTop
          ? [4, 4, 0, 0]
          : [0, 0, 0, 0];
        const barFill = segmentKey
          ? (fill ?? getToneBarFill("brand"))
          : getToneBarFill(payload.tone);
        const opacity = getOpacity(payload);
        const isHighlighted = hoveredKey === payload.key || payload.selected;

        return (
          <g
            className={interactive ? "cursor-pointer" : undefined}
            onMouseEnter={() => setHoveredKey(payload.key)}
            onMouseLeave={() => setHoveredKey((prev) => (prev === payload.key ? null : prev))}
            onClick={() => triggerClick(payload.item, segmentKey)}
          >
            <path
              d={roundedRectPath(x, drawY, width, drawH, radius)}
              fill={barFill}
              fillOpacity={opacity}
              style={{ transition: "fill-opacity 150ms ease-out" }}
            />
            {showValueLabels && isSingleOrTop ? (
              <text
                x={x + width / 2}
                y={drawY - 6}
                textAnchor="middle"
                fontSize={12}
                fontWeight={isHighlighted ? 600 : 500}
                fill={isHighlighted ? "var(--foreground)" : "var(--muted-foreground)"}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {payload.displayValue}
              </text>
            ) : null}
          </g>
        );
      };
    };

    const renderXAxisTick = (rawProps: unknown) => {
      const { x = 0, y = 0, payload } = rawProps as CustomTickProps;
      const key = String(payload?.value ?? "");
      const datum = datumMap.get(key);
      if (!datum) return null;
      const isActive = datum.selected || hoveredKey === datum.key;
      const maxTickPx = items.length > 7 ? 56 : 76;

      const textNode = (
        <text
          x={0}
          y={0}
          dy={14}
          textAnchor="middle"
          fontSize={12}
          fontWeight={isActive ? 600 : 400}
          fill={
            datum.selected
              ? "var(--primary)"
              : isActive
                ? "var(--foreground)"
                : "var(--muted-foreground)"
          }
        >
          {truncateLabel(datum.label, maxTickPx)}
        </text>
      );

      if (!interactive) {
        return (
          <g
            transform={`translate(${x},${y})`}
            onMouseEnter={() => setHoveredKey(datum.key)}
            onMouseLeave={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
          >
            {textNode}
          </g>
        );
      }

      return (
        <g
          transform={`translate(${x},${y})`}
          role="button"
          tabIndex={0}
          aria-label={getAccessibleLabel(datum.item)}
          aria-pressed={datum.item.selected !== undefined ? datum.item.selected : undefined}
          className="cursor-pointer outline-none"
          onFocus={() => setHoveredKey(datum.key)}
          onBlur={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
          onKeyDown={(e) => handleInteractiveKeyDown(e, datum.item)}
          onMouseEnter={() => setHoveredKey(datum.key)}
          onMouseLeave={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
          onClick={() => triggerClick(datum.item)}
        >
          {textNode}
        </g>
      );
    };

    return (
      <div
        data-slot="bar-list"
        data-orientation="vertical"
        className={cn("flex flex-col gap-2", className)}
      >
        {legendNode}
        <ChartContainer
          config={chartConfig}
          className="aspect-auto w-full select-none"
          style={{ height: resolvedHeight }}
        >
          <BarChart
            accessibilityLayer
            data={chartData}
            margin={{
              top: showValueLabels ? 22 : 8,
              right: 8,
              left: resolvedShowAxis ? -14 : 4,
              bottom: 4,
            }}
            onMouseLeave={() => setHoveredKey(null)}
            onClick={(state) => {
              const activeKey = state?.activeLabel ? String(state.activeLabel) : null;
              const matched = activeKey ? datumMap.get(activeKey) : undefined;
              if (matched) triggerClick(matched.item);
            }}
          >
            {resolvedShowGrid ? (
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 3"
                strokeOpacity={0.65}
              />
            ) : null}
            <XAxis
              dataKey="key"
              type="category"
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={renderXAxisTick as never}
            />
            {resolvedShowAxis ? (
              <YAxis
                type="number"
                domain={verticalDomain}
                allowDecimals={false}
                width={38}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              />
            ) : (
              <YAxis type="number" domain={verticalDomain} hide />
            )}
            <ChartTooltip
              cursor={{ fill: "var(--muted)", fillOpacity: 0.4, radius: 6 }}
              content={(props) => (
                <BarTooltipCard
                  active={props.active}
                  payload={props.payload as readonly BarTooltipPayloadEntry[] | undefined}
                  segmentMetas={segmentMetas}
                  totalSum={totalSum}
                  valueLabelText={valueLabelText}
                  valueUnit={valueUnit}
                  actionHint={interactive ? actionHint : undefined}
                />
              )}
            />
            {isStacked ? (
              segmentMetas.map((seg) => (
                <Bar
                  key={seg.key}
                  dataKey={`seg_${seg.key}`}
                  name={seg.label}
                  stackId="stack"
                  fill={getToneBarFill(seg.tone)}
                  maxBarSize={resolvedBarSize}
                  isAnimationActive={false}
                  shape={renderVerticalShape(seg.key)}
                />
              ))
            ) : (
              <Bar
                dataKey="value"
                name="数值"
                fill="var(--primary)"
                maxBarSize={resolvedBarSize}
                isAnimationActive={false}
                shape={renderVerticalShape()}
              />
            )}
          </BarChart>
        </ChartContainer>
      </div>
    );
  }

  // Horizontal bar chart (Recharts layout="vertical")
  const maxLabelPx = Math.max(...chartData.map((d) => estimateTextWidth(d.label)), 32);
  const maxAllowedLabelPx = compact ? 96 : 132;
  const yAxisWidth = Math.ceil(Math.min(Math.max(maxLabelPx + 12, 44), maxAllowedLabelPx + 12));

  const maxValuePx = Math.max(...chartData.map((d) => estimateTextWidth(d.displayValue)), 24);
  const valueAxisWidth = showValueLabels
    ? Math.ceil(Math.min(Math.max(maxValuePx + 16, 40), 100))
    : 8;

  const rowHeight = compact ? 28 : 34;
  const resolvedBarSize = barSize ?? (compact ? 12 : 14);
  const resolvedHeight =
    height ??
    Math.max(chartData.length * rowHeight + (resolvedShowAxis ? 24 : 4), compact ? 44 : 56);

  const renderHorizontalShape = (segmentKey?: string) => {
    return (rawProps: unknown) => {
      const props = rawProps as CustomBarShapeProps;
      const { x = 0, y = 0, width = 0, height: h = 0, fill, payload } = props;
      if (!payload || width <= 0 || h <= 0) return null;

      const idx = segmentKey ? payload.segmentKeys.indexOf(segmentKey) : 0;
      const isFirst = !segmentKey || idx <= 0;
      const isLast = !segmentKey || idx === payload.segmentKeys.length - 1;

      let drawX = x;
      let drawW = width;
      if (!isFirst && drawW > 3) {
        drawX += 1.5;
        drawW -= 1.5;
      }
      if (isFirst && isLast && drawW < 4 && width > 0) {
        drawW = 4;
      }

      const r = 4;
      const radius: [number, number, number, number] =
        isFirst && isLast
          ? [r, r, r, r]
          : isFirst
            ? [r, 0, 0, r]
            : isLast
              ? [0, r, r, 0]
              : [0, 0, 0, 0];

      const barFill = segmentKey ? (fill ?? getToneBarFill("brand")) : getToneBarFill(payload.tone);
      const opacity = getOpacity(payload);

      return (
        <g
          className={interactive ? "cursor-pointer" : undefined}
          onMouseEnter={() => setHoveredKey(payload.key)}
          onMouseLeave={() => setHoveredKey((prev) => (prev === payload.key ? null : prev))}
          onClick={() => triggerClick(payload.item, segmentKey)}
        >
          <path
            d={roundedRectPath(drawX, y, drawW, h, radius)}
            fill={barFill}
            fillOpacity={opacity}
            style={{ transition: "fill-opacity 150ms ease-out" }}
          />
        </g>
      );
    };
  };

  const renderLeftTick = (rawProps: unknown) => {
    const { x = 0, y = 0, payload } = rawProps as CustomTickProps;
    const key = String(payload?.value ?? "");
    const datum = datumMap.get(key);
    if (!datum) return null;
    const isActive = datum.selected || hoveredKey === datum.key;

    const labelTextNode = (
      <text
        x={-8}
        y={0}
        dy={4}
        textAnchor="end"
        fontSize={12}
        fontWeight={datum.selected || isActive ? 600 : 500}
        fill={datum.selected ? "var(--primary)" : "var(--foreground)"}
        fillOpacity={
          hoveredKey !== null && hoveredKey !== datum.key
            ? 0.55
            : hasSelection && !datum.selected
              ? 0.6
              : 1
        }
      >
        {truncateLabel(datum.label, yAxisWidth - 12)}
      </text>
    );

    if (!interactive) {
      return (
        <g
          transform={`translate(${x},${y})`}
          onMouseEnter={() => setHoveredKey(datum.key)}
          onMouseLeave={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
        >
          {labelTextNode}
        </g>
      );
    }

    return (
      <g
        transform={`translate(${x},${y})`}
        role="button"
        tabIndex={0}
        aria-label={getAccessibleLabel(datum.item)}
        aria-pressed={datum.item.selected !== undefined ? datum.item.selected : undefined}
        className="cursor-pointer outline-none"
        onFocus={() => setHoveredKey(datum.key)}
        onBlur={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
        onKeyDown={(e) => handleInteractiveKeyDown(e, datum.item)}
        onMouseEnter={() => setHoveredKey(datum.key)}
        onMouseLeave={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
        onClick={() => triggerClick(datum.item)}
      >
        {labelTextNode}
      </g>
    );
  };

  const renderRightTick = (rawProps: unknown) => {
    const { x = 0, y = 0, payload } = rawProps as CustomTickProps;
    const key = String(payload?.value ?? "");
    const datum = datumMap.get(key);
    if (!datum) return null;
    const isActive = datum.selected || hoveredKey === datum.key;

    return (
      <g
        transform={`translate(${x},${y})`}
        className={interactive ? "cursor-pointer" : undefined}
        onMouseEnter={() => setHoveredKey(datum.key)}
        onMouseLeave={() => setHoveredKey((prev) => (prev === datum.key ? null : prev))}
        onClick={() => triggerClick(datum.item)}
      >
        <text
          x={valueAxisWidth - 6}
          y={0}
          dy={4}
          textAnchor="end"
          fontSize={12}
          fontWeight={isActive ? 600 : 500}
          fill={
            datum.selected
              ? "var(--primary)"
              : isActive
                ? "var(--foreground)"
                : "var(--muted-foreground)"
          }
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {datum.displayValue}
        </text>
      </g>
    );
  };

  return (
    <div
      data-slot="bar-list"
      data-orientation="horizontal"
      className={cn("flex flex-col gap-2", className)}
    >
      {legendNode}
      <ChartContainer
        config={chartConfig}
        className="aspect-auto w-full select-none"
        style={{ height: resolvedHeight }}
      >
        <BarChart
          accessibilityLayer
          data={chartData}
          layout="vertical"
          margin={{
            top: 2,
            right: showValueLabels ? 8 : 8,
            left: 2,
            bottom: resolvedShowAxis ? 2 : 2,
          }}
          barCategoryGap={compact ? "28%" : "24%"}
          onMouseLeave={() => setHoveredKey(null)}
          onClick={(state) => {
            const activeKey = state?.activeLabel ? String(state.activeLabel) : null;
            const matched = activeKey ? datumMap.get(activeKey) : undefined;
            if (matched) triggerClick(matched.item);
          }}
        >
          {resolvedShowGrid ? (
            <CartesianGrid
              horizontal={false}
              stroke="var(--border)"
              strokeDasharray="3 3"
              strokeOpacity={0.55}
            />
          ) : null}
          <XAxis
            type="number"
            domain={[0, ceiling]}
            allowDecimals={false}
            hide={!resolvedShowAxis}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            yAxisId="label"
            dataKey="key"
            type="category"
            width={yAxisWidth}
            tickLine={false}
            axisLine={false}
            interval={0}
            tick={renderLeftTick as never}
          />
          {showValueLabels ? (
            <YAxis
              yAxisId="value"
              orientation="right"
              dataKey="key"
              type="category"
              width={valueAxisWidth}
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={renderRightTick as never}
            />
          ) : null}
          <ChartTooltip
            cursor={{ fill: "var(--muted)", fillOpacity: 0.45, radius: 6 }}
            content={(props) => (
              <BarTooltipCard
                active={props.active}
                payload={props.payload as readonly BarTooltipPayloadEntry[] | undefined}
                segmentMetas={segmentMetas}
                totalSum={totalSum}
                valueLabelText={valueLabelText}
                valueUnit={valueUnit}
                actionHint={interactive ? actionHint : undefined}
              />
            )}
          />
          {isStacked ? (
            segmentMetas.map((seg, idx) => (
              <Bar
                key={seg.key}
                yAxisId="label"
                dataKey={`seg_${seg.key}`}
                name={seg.label}
                stackId="stack"
                fill={getToneBarFill(seg.tone)}
                barSize={resolvedBarSize}
                background={
                  idx === 0 ? { fill: "var(--muted)", fillOpacity: 0.55, radius: 4 } : undefined
                }
                isAnimationActive={false}
                shape={renderHorizontalShape(seg.key)}
              />
            ))
          ) : (
            <Bar
              yAxisId="label"
              dataKey="value"
              name="数值"
              fill="var(--primary)"
              barSize={resolvedBarSize}
              background={{ fill: "var(--muted)", fillOpacity: 0.55, radius: 4 }}
              isAnimationActive={false}
              shape={renderHorizontalShape()}
            />
          )}
        </BarChart>
      </ChartContainer>
    </div>
  );
}
