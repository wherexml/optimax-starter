import { cn } from "@optimax-starter/ui/lib/utils";
import * as React from "react";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(
          "flex h-9 w-full min-w-0 rounded-md border-[0.5px] border-input bg-card px-3 py-1.5 text-sm leading-5 text-foreground [box-shadow:var(--control-shadow)] transition-[border-color,background-color,box-shadow] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground/65 hover:border-[var(--control-hover-border)] focus-visible:border-primary focus-visible:outline-none focus-visible:[box-shadow:var(--control-focus-shadow)] forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] read-only:border-border read-only:bg-[var(--surface-subtle)] read-only:text-muted-foreground read-only:[box-shadow:none] read-only:hover:border-border disabled:cursor-not-allowed disabled:bg-muted/60 disabled:text-muted-foreground disabled:opacity-75 disabled:[box-shadow:none] disabled:hover:border-input aria-[invalid=true]:border-destructive aria-[invalid=true]:[box-shadow:var(--control-invalid-border)] aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:[box-shadow:var(--control-invalid-shadow)]",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
