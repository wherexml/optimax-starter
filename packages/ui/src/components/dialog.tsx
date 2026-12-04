import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@optimax-starter/ui/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "dialog-overlay fixed inset-0 z-50 bg-[rgb(24_24_22/0.38)] backdrop-blur-[2px]",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

// placement="center" (default) centers via translate only; CSS animates opacity + standalone scale
// so position never shifts. placement="top" pins the top edge at a fixed viewport offset for
// search, command palette and picker dialogs, so content height changes never turn into vertical jumps.
const dialogContentVariants = cva(
  "dialog-content fixed left-1/2 z-50 grid w-[calc(100vw-24px)] sm:w-[calc(100vw-48px)] -translate-x-1/2 gap-4 rounded-[12px] border-[0.5px] border-border bg-card p-6 text-card-foreground shadow-[0_24px_48px_-12px_rgb(24_24_22/0.18),0_4px_12px_-2px_rgb(24_24_22/0.06)] dark:shadow-[0_24px_48px_-12px_rgb(0_0_0/0.55),0_0_0_0.5px_rgb(255_255_255/0.06)]",
  {
    variants: {
      size: {
        sm: "max-w-[440px] max-h-[85dvh]",
        md: "max-w-[480px] max-h-[88dvh]",
        lg: "max-w-[540px] max-h-[90dvh]",
        xl: "max-w-2xl max-h-[90dvh]",
        full: "max-w-5xl max-h-[92dvh]",
      },
      scrollable: {
        true: "overflow-y-auto",
        false: "",
      },
      placement: {
        center: "top-1/2 -translate-y-1/2",
        top: "top-[min(10dvh,88px)] translate-y-0 max-h-[calc(100dvh-min(10dvh,88px)-24px)]",
      },
    },
    defaultVariants: {
      size: "md",
      scrollable: true,
      placement: "center",
    },
  },
);

export interface DialogContentProps
  extends
    React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    VariantProps<typeof dialogContentVariants> {
  closeClassName?: string;
}

const isToastRegionTarget = (target: EventTarget | null) =>
  target instanceof Element &&
  Boolean(target.closest('[data-slot="toast-region"]'));

// Reads document.activeElement on initial mount inside Portal (before autofocus moves focus)
// so pointer openers set the scale origin while keyboard openers keep center origin.
const MotionContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(
  (
    {
      className,
      closeClassName,
      children,
      size,
      scrollable,
      placement,
      onPointerDownOutside,
      onFocusOutside,
      onInteractOutside,
      onEscapeKeyDown,
      ...props
    },
    ref,
  ) => {
  const [opener] = React.useState<Element | null>(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );
  const box = React.useRef<HTMLDivElement | null>(null);
  const setRefs = React.useCallback(
    (node: HTMLDivElement | null) => {
      box.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  React.useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    // Top-anchored dialogs scale around the top-edge midpoint so the top edge stays put from frame 1,
    // and switching from center to top overrides any opener-based origin left on the same instance.
    if (placement === "top") {
      node.style.setProperty("--dialog-origin", "50% 0%");
      return;
    }
    // Center: clear any top-edge origin left by a previous top placement before applying the opener offset.
    node.style.removeProperty("--dialog-origin");
    if (
      !(opener instanceof HTMLElement) ||
      opener === document.body ||
      !opener.isConnected ||
      opener.matches(":focus-visible")
    )
      return;
    const from = opener.getBoundingClientRect();
    if (!from.width && !from.height) return;
    const to = node.getBoundingClientRect();
    const clamp = (v: number, half: number) =>
      Math.round(Math.max(-half, Math.min(half, v)));
    const dx = clamp(from.left + from.width / 2 - (to.left + to.width / 2), to.width / 2);
    const dy = clamp(from.top + from.height / 2 - (to.top + to.height / 2), to.height / 2);
    node.style.setProperty(
      "--dialog-origin",
      `calc(50% + ${dx}px) calc(50% + ${dy}px)`,
    );
  }, [opener, placement]);
    React.useEffect(() => {
      const node = box.current;
      if (!node) return;
      const allowToastFocus = (ev: FocusEvent) => {
        if (isToastRegionTarget(ev.relatedTarget)) {
          ev.stopPropagation();
        }
      };
      node.addEventListener("focusout", allowToastFocus);
      return () => node.removeEventListener("focusout", allowToastFocus);
    }, []);
    return (
      <DialogPrimitive.Content
        ref={setRefs}
        data-slot="dialog-content"
        data-placement={placement ?? "center"}
        className={cn(dialogContentVariants({ size, scrollable, placement }), className)}
        onPointerDownOutside={(e) => {
          if (isToastRegionTarget(e.detail.originalEvent.target) || isToastRegionTarget(e.target)) {
            e.preventDefault();
            return;
          }
          onPointerDownOutside?.(e);
        }}
        onFocusOutside={(e) => {
          if (isToastRegionTarget(e.detail.originalEvent.target) || isToastRegionTarget(e.target)) {
            e.preventDefault();
            return;
          }
          onFocusOutside?.(e);
        }}
        onInteractOutside={(e) => {
          if (isToastRegionTarget(e.detail.originalEvent.target) || isToastRegionTarget(e.target)) {
            e.preventDefault();
            return;
          }
          onInteractOutside?.(e);
        }}
        onEscapeKeyDown={(e) => {
          const active = document.activeElement;
          if (isToastRegionTarget(active) || isToastRegionTarget(e.target)) {
            e.preventDefault();
            const toastEl =
              (active instanceof HTMLElement
                ? active.closest('[data-slot="toast"]')
                : null) ??
              (e.target instanceof HTMLElement
                ? e.target.closest('[data-slot="toast"]')
                : null);
            toastEl
              ?.querySelector<HTMLButtonElement>('[data-slot="toast-close"]')
              ?.click();
            return;
          }
          onEscapeKeyDown?.(e);
        }}
        {...props}
      >
      {children}
      <DialogPrimitive.Close
        className={cn(
          "absolute right-4 top-3.5 grid size-8 place-items-center rounded-md text-muted-foreground/80 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none",
          closeClassName,
        )}
      >
        <X className="size-4" />
        <span className="sr-only">关闭</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  );
});
MotionContent.displayName = "DialogMotionContent";

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>((props, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <MotionContent ref={ref} {...props} />
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="dialog-header"
    className={cn("flex flex-col gap-1 text-left", className)}
    {...props}
  />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="dialog-footer"
    className={cn(
      "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    data-slot="dialog-title"
    className={cn(
      "m-0 text-[18px] font-semibold leading-7 tracking-normal text-foreground",
      className,
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    data-slot="dialog-description"
    className={cn("m-0 text-sm leading-5 text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
