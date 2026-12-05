// Assistant workbench inside the right-hand drawer. Layout adapted from Beautiful Pi Web ChatWindow / AppShell (4a308ed, MIT, see beautiful-pi/LICENSE).

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@optimax-starter/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import { Files, History as HistoryIcon, Maximize2, Minimize2, Plus, X } from "lucide-react";
import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { APP_CONFIG } from "@/config/app-config";
import type { Account } from "@/console-client";
import { hasPermission, useAccount } from "@/features/auth/session";
import { AssistantBrandMark } from "./AssistantBrandMark";
import { type AssistantRequest, useAssistantAvailability } from "./assistant-drawer-store";
import type { AgentCitation, AgentScope, AgentStatusResponse } from "./api";
import { BranchNavigator } from "./beautiful-pi/BranchNavigator";
import { Conversation } from "./Conversation";
import { SessionRail } from "./SessionRail";
import { SourceRail } from "./SourceRail";
import {
  blankSession,
  capSessions,
  exportMarkdown,
  type History,
  historyKey,
  readHistory,
  type Session,
  turnCount,
  writeHistory,
} from "./session";

type PanelProps = {
  request: AssistantRequest;
  wide: boolean;
  onExpand: () => void;
  onClose: () => void;
};

/** Icon button with an instant UI SDK tooltip; no native title to avoid a double hint. */
function TipIcon({
  label,
  side = "bottom",
  children,
  ...rest
}: ComponentProps<"button"> & {
  label: string;
  side?: "top" | "right" | "bottom" | "left";
}) {
  const button = (
    <button type="button" aria-label={label} {...rest}>
      {children}
    </button>
  );
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent side={side} className="whitespace-nowrap rounded-md" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <TipIcon label="关闭智能助理" className="pi-icon" onClick={onClose}>
      <X size={17} />
    </TipIcon>
  );
}

function ExpandButton({ wide, onExpand }: { wide: boolean; onExpand: () => void }) {
  const label = wide ? "退出全屏" : "全屏展开";
  return (
    <TipIcon
      label={label}
      className="pi-icon pi-expand-panel"
      aria-pressed={wide}
      onClick={onExpand}
    >
      {wide ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
    </TipIcon>
  );
}

function Unavailable({
  status,
  account,
  wide,
  onExpand,
  onClose,
}: {
  status?: AgentStatusResponse;
  account?: Account;
  wide: boolean;
  onExpand: () => void;
  onClose: () => void;
}) {
  const canOpenSettings =
    hasPermission(account, "system:settings:read") ||
    hasPermission(account, "system:settings:manage");
  const circuit = status?.circuitOpen;
  return (
    <div className="pi-workspace" data-panel>
      <section className="pi-chat" aria-label="智能助理">
        <header className="pi-chat-header">
          <div className="pi-title">
            <AssistantBrandMark size={20} className="pi-panel-mark" />
            <h1>智能助理</h1>
          </div>
          <TooltipProvider>
            <div className="pi-header-actions">
              <ExpandButton wide={wide} onExpand={onExpand} />
              <CloseButton onClose={onClose} />
            </div>
          </TooltipProvider>
        </header>
        <div className="pi-unavailable" role="status">
          {!status ? (
            <p>正在读取助理状态…</p>
          ) : circuit ? (
            <>
              <strong>全局 AI 熔断开关已开启，暂不可对话</strong>
              <p>熔断解除后即可继续使用智能助理。</p>
            </>
          ) : (
            <>
              <strong>模型尚未配置</strong>
              {canOpenSettings ? (
                <Link
                  to="/system"
                  search={{ tab: "settings" }}
                  className="pi-button is-primary"
                  onClick={onClose}
                >
                  前往系统配置填写或启用模型
                </Link>
              ) : (
                <p>请联系管理员配置模型。</p>
              )}
            </>
          )}
          <button type="button" className="pi-button" onClick={onClose}>
            关闭
          </button>
        </div>
      </section>
    </div>
  );
}

export default function AssistantPanel(props: PanelProps) {
  const me = useAccount();
  const { status } = useAssistantAvailability();
  if (!me.data || !status?.enabled) {
    return (
      <Unavailable
        status={status}
        account={me.data}
        wide={props.wide}
        onExpand={props.onExpand}
        onClose={props.onClose}
      />
    );
  }
  return <Workbench key={me.data.id} account={me.data} status={status} {...props} />;
}

function Workbench({
  account,
  status,
  request,
  wide,
  onExpand,
  onClose,
}: PanelProps & { account: Account; status: AgentStatusResponse }) {
  const key = historyKey(account.id);
  const [history, setHistory] = useState<History>(() => readHistory(key));
  const [rail, setRail] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [turnSources, setTurnSources] = useState<AgentCitation[]>([]);
  const [shownSources, setShownSources] = useState<AgentCitation[]>();
  const [storageError, setStorageError] = useState("");
  const [busy, setBusy] = useState(false);
  const current =
    history.sessions.find((session) => session.id === history.active) ?? history.sessions[0];

  useEffect(() => {
    setStorageError(writeHistory(key, history));
  }, [history, key]);
  useEffect(() => {
    setShownSources(undefined);
    setTurnSources([]);
  }, [current?.id]);

  const isWideDesktop = () =>
    wide && typeof window !== "undefined" && window.matchMedia("(min-width: 900px)").matches;

  // Full-screen desktop keeps the session rail docked as a persistent left column; exiting
  // full-screen collapses it back to the compact slide-over. Manual toggles in between persist.
  useEffect(() => {
    if (isWideDesktop()) {
      setRail(true);
    } else if (!wide) {
      setRail(false);
    }
  }, [wide]);

  // A new page scope attaches to an empty session or opens a fresh one; history is never rewritten.
  useEffect(() => {
    const scope = request.scope;
    if (!scope || busy) return;
    setHistory((previous) => {
      const active = previous.sessions.find((session) => session.id === previous.active);
      if (active && sameScope(active.scope, scope)) return previous;
      if (active && !turnCount(active) && !active.draft) {
        return {
          ...previous,
          sessions: previous.sessions.map((session) =>
            session.id === active.id ? { ...session, scope } : session,
          ),
        };
      }
      const next = blankSession({ scope });
      return { active: next.id, sessions: capSessions([next, ...previous.sessions]) };
    });
  }, [request.nonce]);

  const branchNodes = useMemo(
    () =>
      history.sessions.map(({ id, title, parentId, forkTurn }) => ({
        id,
        title,
        parentId,
        forkTurn,
      })),
    [history.sessions],
  );

  if (!current) return null;

  function update(id: string, change: (session: Session) => Session) {
    setHistory((previous) => ({
      ...previous,
      sessions: previous.sessions.map((session) => (session.id === id ? change(session) : session)),
    }));
  }
  function select(id: string) {
    setHistory((previous) => ({ ...previous, active: id }));
    // Full-screen keeps the docked rail open after picking a session.
    if (!isWideDesktop()) setRail(false);
  }
  function create(seed?: Partial<Session>) {
    // A fresh conversation is blank; page scope is only carried when explicitly seeded
    // (page "问助理" effect or "从此处新建分支"), never inherited from the current page.
    const session = blankSession(seed);
    setHistory((previous) => ({
      active: session.id,
      sessions: capSessions([session, ...previous.sessions]),
    }));
    if (!isWideDesktop()) setRail(false);
  }
  function remove(id: string) {
    setHistory((previous) => {
      const sessions = previous.sessions
        .filter((session) => session.id !== id)
        .map((session) =>
          session.parentId === id ? { ...session, parentId: undefined } : session,
        );
      const first = sessions[0];
      if (!first) {
        const next = blankSession();
        return { active: next.id, sessions: [next] };
      }
      return { active: previous.active === id ? first.id : previous.active, sessions };
    });
  }
  function rename(id: string, title: string) {
    update(id, (session) => ({ ...session, title: title.slice(0, 60), renamed: true }));
  }

  const railSources = shownSources ?? turnSources;
  const exportCurrent = () => exportMarkdown(current, APP_CONFIG.title);

  return (
    <div
      className="pi-workspace"
      data-panel
      data-rail={rail || undefined}
      data-sources={sourcesOpen || undefined}
    >
      {rail && (
        <>
          <div className="pi-rail-backdrop" aria-hidden="true" onClick={() => setRail(false)} />
          <SessionRail
            sessions={history.sessions}
            activeId={current.id}
            busy={busy}
            onSelect={select}
            onCreate={() => create()}
            onRename={rename}
            onDelete={remove}
            onClose={() => setRail(false)}
            onPin={(id) => update(id, (session) => ({ ...session, pinned: !session.pinned }))}
          />
        </>
      )}
      <section className="pi-chat" aria-label="智能助理">
        <header className="pi-chat-header">
          <TooltipProvider>
            <TipIcon
              label="历史对话"
              className="pi-icon"
              aria-pressed={rail}
              onClick={() => setRail(!rail)}
            >
              <HistoryIcon size={16} />
            </TipIcon>
            <div className="pi-title">
              <AssistantBrandMark size={20} className="pi-panel-mark" />
              <h1 title={status.model ?? undefined}>{current.title}</h1>
              <BranchNavigator sessions={branchNodes} activeId={current.id} onSelect={select} />
            </div>
            <div className="pi-header-actions">
              {!rail && (
                <TipIcon
                  label="新对话"
                  className="pi-icon"
                  disabled={busy}
                  onClick={() => create()}
                >
                  <Plus size={17} />
                </TipIcon>
              )}
              <TipIcon
                label="引用来源"
                className="pi-icon pi-sources-toggle"
                aria-pressed={sourcesOpen}
                onClick={() => setSourcesOpen(!sourcesOpen)}
              >
                <Files size={16} />
                {railSources.length > 0 && <span className="pi-count">{railSources.length}</span>}
              </TipIcon>
              <ExpandButton wide={wide} onExpand={onExpand} />
              <CloseButton onClose={onClose} />
            </div>
          </TooltipProvider>
        </header>
        <Conversation
          key={current.id}
          session={current}
          account={account}
          pageScope={request.scope}
          storageError={storageError}
          onBusy={setBusy}
          onCitations={setTurnSources}
          onNew={() => create()}
          onExport={exportCurrent}
          onShowSources={(list) => {
            setShownSources(list);
            setSourcesOpen(true);
          }}
          save={(change) => update(current.id, change)}
          fork={(seed) => create({ ...seed, parentId: current.parentId ?? current.id })}
        />
      </section>
      {sourcesOpen && (
        <>
          <div
            className="pi-source-backdrop"
            aria-hidden="true"
            onClick={() => setSourcesOpen(false)}
          />
          <SourceRail citations={railSources} onClose={() => setSourcesOpen(false)} />
        </>
      )}
    </div>
  );
}

function sameScope(left?: AgentScope, right?: AgentScope) {
  return (
    left?.kind === right?.kind &&
    left?.route === right?.route &&
    left?.entityId === right?.entityId &&
    JSON.stringify(left?.filters ?? null) === JSON.stringify(right?.filters ?? null)
  );
}
