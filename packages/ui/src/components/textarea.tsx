import * as React from "react";
import { cn } from "@optimax-starter/ui/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        "flex min-h-[92px] w-full min-w-0 resize-y rounded-md border-[0.5px] border-input bg-card px-3 py-2 text-sm leading-[22px] text-foreground [box-shadow:var(--control-shadow)] transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-muted-foreground/65 hover:border-[var(--control-hover-border)] focus-visible:border-primary focus-visible:outline-none focus-visible:[box-shadow:var(--control-focus-shadow)] forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] read-only:border-border read-only:bg-[var(--surface-subtle)] read-only:text-muted-foreground read-only:[box-shadow:none] read-only:hover:border-border disabled:cursor-not-allowed disabled:bg-muted/60 disabled:text-muted-foreground disabled:opacity-75 disabled:[box-shadow:none] disabled:hover:border-input aria-[invalid=true]:border-destructive aria-[invalid=true]:[box-shadow:var(--control-invalid-border)] aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:[box-shadow:var(--control-invalid-shadow)]",
        className,
      )}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
