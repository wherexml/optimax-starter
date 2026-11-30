import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@ui-sdk/react/command";
import { Hash, Search } from "lucide-react";
import {
  type ComponentType,
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getQuickNavEntries, type QuickNavEntry } from "@/config/app-config";
import type { Account } from "@/console-client";
import {
  type EntitySearchResult,
  hasEntitySearchProviders,
  searchConsoleEntities,
} from "./entity-search";

/**
 * Side-effect-free global action assembled by the shell. QuickNav never imports theme, sidebar or
 * assistant modules directly, so stripping optional modules leaves no dangling references.
 */
export interface QuickNavAction {
  id: string;
  label: string;
  keywords: string[];
  icon: ComponentType<{ size?: number; "aria-hidden"?: boolean | "true" | "false" }>;
  /** Runs after the palette has closed and focus has returned to the opener. */
  run: () => void;
}

const GROUP_LABEL_CLASS = "px-2.5 py-1 text-xs font-medium text-muted-foreground";

function matches(query: string, texts: readonly string[]): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return texts.some((text) => text.toLowerCase().includes(q));
}

export function QuickNav({
  open,
  onOpenChange,
  account,
  actions = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: Account | null | undefined;
  actions?: readonly QuickNavAction[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <Palette account={account} actions={actions} close={() => onOpenChange(false)} />
      )}
    </Dialog>
  );
}

function Palette({
  account,
  actions,
  close,
}: {
  account: Account | null | undefined;
  actions: readonly QuickNavAction[];
  close: () => void;
}) {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // 首次渲染时记录打开前的焦点（自动聚焦之前），关闭后归还。
  const [returnTo] = useState(() => document.activeElement);
  const pendingAction = useRef<QuickNavAction | null>(null);
  const [query, setQuery] = useState("");
  // Entity rows are tagged with the query that produced them; rows for an older query are never
  // rendered or executed, so a fast edit followed by Enter cannot open a stale entity.
  const [entityResult, setEntityResult] = useState<{
    query: string;
    rows: EntitySearchResult[];
  }>({ query: "", rows: [] });

  const navEntries = useMemo(() => getQuickNavEntries(account), [account]);
  const hasEntities = hasEntitySearchProviders();
  const trimmedQuery = query.trim();
  const entities =
    hasEntities && trimmedQuery && entityResult.query === trimmedQuery ? entityResult.rows : [];
  const loadingEntities =
    hasEntities && Boolean(trimmedQuery) && entityResult.query !== trimmedQuery;

  useEffect(() => {
    if (!hasEntities || !trimmedQuery) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchConsoleEntities(trimmedQuery, controller.signal)
        .then((rows) => {
          if (!controller.signal.aborted) setEntityResult({ query: trimmedQuery, rows });
        })
        .catch(() => {
          if (!controller.signal.aborted) setEntityResult({ query: trimmedQuery, rows: [] });
        });
    }, 140);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [hasEntities, trimmedQuery]);

  function goNav(entry: QuickNavEntry) {
    close();
    if (entry.to !== path) {
      if (entry.defaultSearch) {
        void navigate({ to: entry.to, search: entry.defaultSearch as never });
      } else {
        void navigate({ to: entry.to });
      }
    }
  }

  function goEntity(entity: EntitySearchResult) {
    close();
    if (entity.search) {
      void navigate({ to: entity.to as never, search: entity.search as never });
    } else {
      void navigate({ to: entity.to as never });
    }
  }

  function runAction(action: QuickNavAction) {
    pendingAction.current = action;
    close();
  }

  const visibleNav = navEntries.filter((entry) =>
    matches(trimmedQuery, [entry.label, ...entry.aliases]),
  );
  const visibleActions = actions.filter((action) =>
    matches(trimmedQuery, [action.label, ...action.keywords]),
  );
  const showEntityGroup = hasEntities && Boolean(trimmedQuery) && entities.length > 0;

  const sections: { key: string; label: string; items: ReactNode }[] = [];
  if (visibleNav.length) {
    sections.push({
      key: "nav",
      label: "控制台页面",
      items: visibleNav.map((entry) => {
        const Icon = entry.icon;
        const keys = entry.shortcut?.trim().split(/\s+/).map((k) => k.toUpperCase());
        const current = entry.to === path;
        return (
          <CommandItem
            key={entry.to}
            value={`nav:${entry.to}`}
            label={entry.label}
            keywords={entry.aliases}
            className="quick-nav-item"
          >
            <Icon size={16} aria-hidden="true" />
            <span>{entry.label}</span>
            {(current || Boolean(keys?.length)) && (
              <span className="quick-nav-meta">
                {current && <small>当前</small>}
                {keys?.map((key, index) => (
                  <kbd key={`${key}-${index}`} className="kbd" aria-hidden="true">
                    {key}
                  </kbd>
                ))}
              </span>
            )}
          </CommandItem>
        );
      }),
    });
  }
  if (showEntityGroup) {
    sections.push({
      key: "entity",
      label: "业务实体",
      items: entities.map((entity) => (
        <CommandItem
          key={entity.id}
          value={`entity:${entity.id}`}
          label={`${entity.code} ${entity.title}`}
          keywords={[entity.code, entity.title, entity.subtitle ?? "", entityResult.query]}
          className="quick-nav-item"
        >
          <Hash size={15} aria-hidden="true" />
          <span className="flex min-w-0 items-center gap-2">
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary">
              {entity.code}
            </code>
            <span className="truncate">{entity.title}</span>
          </span>
          {entity.subtitle ? <small>{entity.subtitle}</small> : null}
        </CommandItem>
      )),
    });
  }
  if (visibleActions.length) {
    sections.push({
      key: "action",
      label: "操作",
      items: visibleActions.map((action) => {
        const Icon = action.icon;
        return (
          <CommandItem
            key={action.id}
            value={action.id}
            label={action.label}
            keywords={action.keywords}
            className="quick-nav-item"
          >
            <Icon size={16} aria-hidden="true" />
            <span>{action.label}</span>
          </CommandItem>
        );
      }),
    });
  }

  return (
    <DialogContent
      size="sm"
      placement="top"
      scrollable={false}
      aria-describedby={undefined}
      className="quick-nav h-[min(520px,72dvh)] gap-2 p-3"
      closeClassName="right-3 top-3 size-11"
      onCloseAutoFocus={(e) => {
        if (returnTo instanceof HTMLElement && returnTo.isConnected) {
          e.preventDefault();
          returnTo.focus();
        }
        const action = pendingAction.current;
        pendingAction.current = null;
        action?.run();
      }}
    >
      <DialogTitle className="sr-only">快速导航</DialogTitle>
      <Command
        loop
        autoHighlight
        filter="contains"
        query={query}
        onQueryChange={(next) => setQuery(next)}
        onAction={(actionValue) => {
          if (actionValue.startsWith("nav:")) {
            const to = actionValue.slice(4);
            const entry = navEntries.find((item) => item.to === to);
            if (entry) goNav(entry);
            return;
          }
          if (actionValue.startsWith("entity:")) {
            const id = actionValue.slice(7);
            const entity = entities.find((item) => item.id === id);
            if (entity) goEntity(entity);
            return;
          }
          if (actionValue.startsWith("action:")) {
            const action = actions.find((item) => item.id === actionValue);
            if (action) runAction(action);
          }
        }}
        className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden"
      >
        <label className="quick-nav-input">
          <Search size={16} aria-hidden="true" />
          <CommandInput
            autoFocus
            aria-label="搜索页面"
            placeholder={hasEntities ? "搜索页面或业务实体编码" : "搜索页面"}
          />
        </label>
        <CommandList aria-label="页面列表" className="quick-nav-list">
          {/* Rendered only when nothing matches, so a non-empty list keeps no padded placeholder
              and never triggers the centered empty layout. */}
          {sections.length === 0 && (
            <CommandEmpty className="quick-nav-empty">
              {loadingEntities ? "正在检索业务实体…" : "未找到匹配页面"}
            </CommandEmpty>
          )}
          {sections.map((section, index) => (
            <Fragment key={section.key}>
              {index > 0 && <CommandSeparator className="my-1 h-[0.5px] bg-[var(--hairline)]" />}
              <CommandGroup>
                <CommandGroupLabel className={GROUP_LABEL_CLASS}>{section.label}</CommandGroupLabel>
                {section.items}
              </CommandGroup>
            </Fragment>
          ))}
        </CommandList>
      </Command>
    </DialogContent>
  );
}
