import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@optimax-starter/ui/lib/utils";

const alertBannerVariants = cva(
  "flex items-start gap-2.5 rounded-lg border-[0.5px] px-3.5 py-2.5 text-sm leading-5",
  {
    variants: {
      tone: {
        warning:
          "border-[var(--warning-border)] bg-[var(--warning)] text-[var(--warning-foreground)]",
        danger:
          "border-[var(--danger-border)] bg-[var(--danger-subtle)] text-[var(--danger-foreground)]",
        info:
          "border-[color-mix(in_srgb,var(--primary)_30%,transparent)] bg-[var(--accent)] text-[var(--accent-foreground)]",
        success:
          "border-[var(--success-border)] bg-[var(--success)] text-[var(--success-foreground)]",
      },
    },
    defaultVariants: {
      tone: "info",
    },
  },
);

const DEFAULT_ICONS = {
  warning: AlertTriangle,
  danger: AlertCircle,
  info: Info,
  success: CheckCircle2,
} as const;

export type AlertBannerTone = NonNullable<VariantProps<typeof alertBannerVariants>["tone"]>;

export interface AlertBannerProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title">,
    VariantProps<typeof alertBannerVariants> {
  /** Optional bold headline shown above body content. */
  title?: React.ReactNode;
  /** Optional custom 16px leading icon; pass `null` to omit icon. */
  icon?: React.ReactNode;
  /** Optional right-aligned action slot (e.g. a small button or link). */
  action?: React.ReactNode;
}

/**
 * Semantic inline banner for warnings, blocking errors, guidance, and success notices.
 * Built on Radix semantic tokens with 0.5px borders (no left decorative accent bar).
 */
export function AlertBanner({
  tone = "info",
  title,
  icon,
  action,
  className,
  children,
  role,
  ...props
}: AlertBannerProps) {
  const resolvedTone: AlertBannerTone = tone ?? "info";
  const Icon = DEFAULT_ICONS[resolvedTone];
  const resolvedRole =
    role ?? (resolvedTone === "danger" || resolvedTone === "warning" ? "alert" : "status");

  return (
    <div
      data-slot="alert-banner"
      data-tone={resolvedTone}
      role={resolvedRole}
      className={cn(alertBannerVariants({ tone: resolvedTone }), className)}
      {...props}
    >
      {icon !== null ? (
        <span className="mt-0.5 shrink-0 [&_svg]:size-4" aria-hidden="true">
          {icon ?? <Icon className="size-4" />}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        {title ? <div className="font-medium leading-5">{title}</div> : null}
        {children ? (
          <div className={cn("font-normal leading-5", title && "mt-0.5 opacity-90")}>{children}</div>
        ) : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}
