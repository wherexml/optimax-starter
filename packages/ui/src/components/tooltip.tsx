"use client";

import { cn } from "@optimax-starter/ui/lib/utils";
import {
  TooltipArrow as TooltipArrowPrimitive,
  TooltipContent as TooltipContentPrimitive,
  Tooltip as TooltipPrimitive,
  TooltipTrigger as TooltipTriggerPrimitive,
} from "@ui-sdk/react/tooltip";
import * as React from "react";

const DEFAULT_TOOLTIP_DELAY = 350;
const DEFAULT_TOOLTIP_CLOSE_DELAY = 100;

interface TooltipTimingContextValue {
  delay: number;
  closeDelay: number;
}

const TooltipTimingContext = React.createContext<TooltipTimingContextValue | undefined>(undefined);

function TooltipProvider({
  delay = DEFAULT_TOOLTIP_DELAY,
  closeDelay = DEFAULT_TOOLTIP_CLOSE_DELAY,
  children,
}: {
  delay?: number;
  closeDelay?: number;
  children?: React.ReactNode;
}) {
  const value = React.useMemo(() => ({ delay, closeDelay }), [delay, closeDelay]);
  return <TooltipTimingContext.Provider value={value}>{children}</TooltipTimingContext.Provider>;
}

function Tooltip({ delay, closeDelay, ...props }: React.ComponentProps<typeof TooltipPrimitive>) {
  const inherited = React.useContext(TooltipTimingContext);
  return (
    <TooltipPrimitive
      data-slot="tooltip"
      delay={delay ?? inherited?.delay ?? DEFAULT_TOOLTIP_DELAY}
      closeDelay={closeDelay ?? inherited?.closeDelay ?? DEFAULT_TOOLTIP_CLOSE_DELAY}
      {...props}
    />
  );
}

function TooltipTrigger({ ...props }: React.ComponentProps<typeof TooltipTriggerPrimitive>) {
  return <TooltipTriggerPrimitive data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 6,
  align = "center",
  alignOffset = 0,
  container,
  children,
  ...props
}: React.ComponentProps<typeof TooltipContentPrimitive>) {
  const portalContainer =
    container ?? (typeof document !== "undefined" ? document.body : undefined);
  return (
    <TooltipContentPrimitive
      data-slot="tooltip-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      container={portalContainer}
      className={cn(
        "z-[60] inline-flex w-fit max-w-xs select-none items-center gap-1.5 rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-sm transition-opacity duration-150 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 data-instant:transition-none motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      {(state) => (
        <>
          {typeof children === "function" ? children(state) : children}
          <TooltipArrowPrimitive className="pointer-events-none absolute z-[60] size-2 rotate-45 rounded-[1px] bg-foreground fill-foreground data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1 data-[side=top]:-bottom-1" />
        </>
      )}
    </TooltipContentPrimitive>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
