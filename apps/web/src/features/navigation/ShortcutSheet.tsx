import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ShortcutGroup, ShortcutSpec } from "./shortcuts";

const GROUP_ORDER: readonly ShortcutGroup[] = ["导航", "操作", "通用"];

export function ShortcutSheet({
  open,
  onOpenChange,
  rows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: readonly ShortcutSpec[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <Sheet rows={rows} />}
    </Dialog>
  );
}

function Sheet({ rows }: { rows: readonly ShortcutSpec[] }) {
  // Captured before autofocus moves focus into the dialog; restored on close.
  const [returnTo] = useState(() => document.activeElement);
  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: rows.filter((row) => row.group === group),
  })).filter((g) => g.items.length > 0);

  return (
    <DialogContent
      size="sm"
      placement="top"
      scrollable={false}
      aria-describedby={undefined}
      className="shortcut-sheet flex h-[min(520px,72dvh)] flex-col gap-3 p-5"
      onCloseAutoFocus={(e) => {
        if (returnTo instanceof HTMLElement && returnTo.isConnected && !returnTo.closest("[inert]")) {
          e.preventDefault();
          returnTo.focus();
        }
      }}
    >
      <DialogTitle className="shrink-0 pr-10">快捷键</DialogTitle>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {groups.map(({ group, items }) => (
          <section key={group} aria-label={group} className="flex flex-col gap-1">
            <h3 className="m-0 text-xs font-medium text-muted-foreground">{group}</h3>
            <ul className="m-0 flex list-none flex-col p-0">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex min-h-9 items-center justify-between gap-3 text-sm text-foreground"
                >
                  <span className="min-w-0">{item.label}</span>
                  <span className="flex flex-none items-center gap-1">
                    <span className="sr-only">{item.keys.join(" ")}</span>
                    {item.keys.map((key, index) => (
                      <kbd key={`${key}-${index}`} className="kbd" aria-hidden="true">
                        {key}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </DialogContent>
  );
}
