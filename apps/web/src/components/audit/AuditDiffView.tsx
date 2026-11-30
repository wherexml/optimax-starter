import { ArrowRight } from "lucide-react";
import type { AuditDiffRow } from "./audit-diff-utils";

const MASKED_TEXT = "已变更，未记录取值";
const INLINE_LIMIT = 3;

/**
 * Field-level before/after view for audit records. `table` is used in the audit drawer,
 * `inline` in compact table cells. Text hierarchy only: no red/green fills, cards or radii.
 */
export function AuditDiffView({
  rows,
  variant = "table",
}: {
  rows: readonly AuditDiffRow[];
  variant?: "table" | "inline";
}) {
  if (!rows.length) return null;
  return variant === "inline" ? <InlineDiff rows={rows} /> : <TableDiff rows={rows} />;
}

function ListCell({ row }: { row: AuditDiffRow }) {
  return (
    <div className="flex flex-col gap-0.5">
      {row.added?.length ? (
        <span>
          <span className="text-muted-foreground">新增 </span>
          <span className="font-medium text-foreground">{row.added.join("、")}</span>
        </span>
      ) : null}
      {row.removed?.length ? (
        <span>
          <span className="text-muted-foreground">移除 </span>
          <span className="text-foreground">{row.removed.join("、")}</span>
        </span>
      ) : null}
    </div>
  );
}

function TableDiff({ rows }: { rows: readonly AuditDiffRow[] }) {
  const cell = "border-t-[0.5px] border-[var(--hairline)] py-2 align-top break-words";
  return (
    <table className="w-full border-collapse text-left text-sm" data-slot="audit-diff">
      <colgroup>
        <col className="w-[1%]" />
        <col className="w-1/2" />
        <col className="w-1/2" />
      </colgroup>
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th scope="col" className="min-w-[72px] whitespace-nowrap pb-1.5 pr-3 font-normal">
            字段
          </th>
          <th scope="col" className="pb-1.5 pr-3 font-normal">
            变更前
          </th>
          <th scope="col" className="pb-1.5 font-normal">
            变更后
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th
              scope="row"
              className={`${cell} min-w-[72px] whitespace-nowrap pr-3 font-normal text-muted-foreground`}
            >
              {row.label}
            </th>
            {row.kind === "value" ? (
              <>
                <td className={`${cell} pr-3 text-muted-foreground`}>{row.before}</td>
                <td className={`${cell} font-medium text-foreground`}>{row.after}</td>
              </>
            ) : row.kind === "masked" ? (
              <td colSpan={2} className={`${cell} text-muted-foreground`}>
                {MASKED_TEXT}
              </td>
            ) : (
              <td colSpan={2} className={cell}>
                <ListCell row={row} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function InlineDiff({ rows }: { rows: readonly AuditDiffRow[] }) {
  const shown = rows.slice(0, INLINE_LIMIT);
  const hidden = rows.length - shown.length;
  return (
    <div className="flex flex-col gap-0.5 text-sm" data-slot="audit-diff-inline">
      {shown.map((row) => (
        <div key={row.key} className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <span className="text-muted-foreground">{row.label}</span>
          {row.kind === "value" ? (
            <>
              <span className="break-words text-muted-foreground">{row.before}</span>
              <ArrowRight size={12} aria-hidden="true" className="flex-none text-muted-foreground" />
              <span className="sr-only">变为</span>
              <span className="break-words font-medium text-foreground">{row.after}</span>
            </>
          ) : row.kind === "masked" ? (
            <span className="text-muted-foreground">{MASKED_TEXT}</span>
          ) : (
            <span className="text-foreground">
              {[
                row.added?.length ? `新增 ${row.added.length} 项` : "",
                row.removed?.length ? `移除 ${row.removed.length} 项` : "",
              ]
                .filter(Boolean)
                .join("，")}
            </span>
          )}
        </div>
      ))}
      {hidden > 0 && <span className="text-xs text-muted-foreground">另有 {hidden} 项变更</span>}
    </div>
  );
}
