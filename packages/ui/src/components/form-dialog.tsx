import * as React from "react";
import { Loader2 } from "lucide-react";

import { Button, type ButtonProps } from "@optimax-starter/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@optimax-starter/ui/components/dialog";
import { cn } from "@optimax-starter/ui/lib/utils";

export interface UnsavedChangesBannerProps {
  message?: string;
  keepText?: string;
  discardText?: string;
  onKeepEditing: () => void;
  onDiscard: () => void;
  className?: string;
}

export function UnsavedChangesBanner({
  message = "有未保存的改动，确定放弃吗？",
  keepText = "继续编辑",
  discardText = "放弃更改",
  onKeepEditing,
  onDiscard,
  className,
}: UnsavedChangesBannerProps) {
  const alertId = React.useId();
  return (
    <div
      role="group"
      aria-labelledby={alertId}
      data-slot="unsaved-banner"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border-[0.5px] border-[color:var(--warning-foreground)]/25 bg-[var(--warning)] px-3.5 py-2.5 text-sm text-[var(--warning-foreground)]",
        className,
      )}
    >
      <p id={alertId} role="alert" className="m-0 text-sm font-medium leading-5">
        {message}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          autoFocus
          onClick={onKeepEditing}
          className="h-8 bg-card text-foreground"
        >
          {keepText}
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={onDiscard} className="h-8">
          {discardText}
        </Button>
      </div>
    </div>
  );
}

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  onSubmit?: () => void;
  onCancel?: () => void;
  submitText?: string;
  submitVariant?: ButtonProps["variant"];
  submitAgentConfirm?: string;
  cancelText?: string;
  submitDisabled?: boolean;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  loading?: boolean;
  formId?: string;
  footerStart?: React.ReactNode;
  unsaved?: UnsavedChangesBannerProps | null;
  bodyClassName?: string;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSubmit,
  onCancel,
  submitText = "确认",
  submitVariant = "default",
  submitAgentConfirm,
  cancelText = "取消",
  submitDisabled = false,
  size = "md",
  loading = false,
  formId,
  footerStart,
  unsaved,
  bodyClassName,
  onCloseAutoFocus,
}: FormDialogProps) {
  const hasBody = children !== null && children !== undefined && children !== false;
  const [bodyEl, setBodyEl] = React.useState<HTMLDivElement | null>(null);
  const [scrollCue, setScrollCue] = React.useState({ top: false, bottom: false });

  const syncScrollCue = React.useCallback((el?: HTMLDivElement | null) => {
    const target = el ?? bodyEl;
    if (!target) return;
    const top = target.scrollTop > 4;
    const bottom = target.scrollTop + target.clientHeight < target.scrollHeight - 4;
    setScrollCue((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, [bodyEl]);

  React.useEffect(() => {
    if (!open || !hasBody || !bodyEl) return;
    syncScrollCue(bodyEl);
    const ro = new ResizeObserver(() => syncScrollCue(bodyEl));
    ro.observe(bodyEl);
    if (bodyEl.firstElementChild) ro.observe(bodyEl.firstElementChild);
    return () => ro.disconnect();
  }, [open, hasBody, bodyEl, syncScrollCue]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size={size}
        scrollable={false}
        data-form-dialog="true"
        data-sheet="mobile"
        closeClassName="right-4 top-3.5 size-8"
        className="flex flex-col gap-0 overflow-hidden p-0 max-sm:left-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:max-h-[90dvh] max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-[16px] max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
        onCloseAutoFocus={onCloseAutoFocus}
        {...(!description ? { "aria-describedby": undefined } : {})}
      >
        <DialogHeader
          className={cn(
            "shrink-0 px-6 py-4 pr-14 max-sm:px-5",
            hasBody ? "border-b-[0.5px] border-border/80" : "pb-5",
          )}
        >
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        {hasBody && (
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              aria-hidden="true"
              data-slot="form-dialog-scroll-top"
              data-visible={scrollCue.top ? "true" : "false"}
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 z-10 h-3 bg-gradient-to-b from-foreground/[0.06] to-transparent transition-opacity duration-150",
                scrollCue.top ? "opacity-100" : "opacity-0",
              )}
            />
            <div
              ref={setBodyEl}
              onScroll={(e) => syncScrollCue(e.currentTarget)}
              data-slot="form-dialog-body"
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 max-sm:px-5",
                bodyClassName,
              )}
            >
              {children}
            </div>
            <div
              aria-hidden="true"
              data-slot="form-dialog-scroll-bottom"
              data-visible={scrollCue.bottom ? "true" : "false"}
              className={cn(
                "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-8 bg-gradient-to-t from-card via-card/85 to-transparent shadow-[inset_0_-12px_14px_-12px_rgb(33_32_28/0.16)] transition-opacity duration-150 dark:shadow-[inset_0_-12px_14px_-12px_rgb(0_0_0/0.55)]",
                scrollCue.bottom ? "opacity-100" : "opacity-0",
              )}
            />
          </div>
        )}

        <div
          data-slot="form-dialog-footer"
          className="shrink-0 border-t-[0.5px] border-border/80 bg-[var(--surface-subtle)]/80 px-6 py-3.5 max-sm:px-5 max-sm:pb-[calc(0.875rem+env(safe-area-inset-bottom))]"
        >
          {unsaved && <UnsavedChangesBanner {...unsaved} className="mb-3" />}
          <DialogFooter className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {footerStart ? (
              <div className="min-w-0 text-xs leading-[18px] text-muted-foreground">
                {footerStart}
              </div>
            ) : null}
            <div className="flex w-full shrink-0 items-center justify-end gap-2.5 sm:ml-auto sm:w-auto">
              <Button
                type="button"
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={onCancel || (() => onOpenChange(false))}
                disabled={loading}
              >
                {cancelText}
              </Button>
              {(onSubmit || formId) && (
                <Button
                  type={formId ? "submit" : "button"}
                  variant={submitVariant}
                  form={formId}
                  data-agent-confirm={submitAgentConfirm}
                  className="flex-1 sm:flex-none"
                  onClick={onSubmit}
                  disabled={submitDisabled || loading}
                >
                  {loading && <Loader2 className="size-4 animate-spin" />}
                  {submitText}
                </Button>
              )}
            </div>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
