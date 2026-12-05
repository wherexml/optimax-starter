import { ContentRefresh } from "@optimax-starter/ui/components/content-refresh";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Play, Plus, RotateCw, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FilterBar, type FilterField } from "@/components/filters/FilterBar";
import { DataTable } from "@/components/table/DataTable";
import { TableExportMenu } from "@/components/table/TableExportMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CanvasShell } from "@/components/ui/canvas-shell";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { FieldCharCount, FieldHint, FieldLabelRow, FieldLayout } from "@/components/ui/field";
import { ClearableInput, CopyableInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/multi-select";
import { NumberInput } from "@/components/ui/number-input";
import { PageHeader } from "@/components/ui/page-header";
import { PasswordInput } from "@/components/ui/password-input";
import { Progress, SegmentedProgress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SwitchField } from "@/components/ui/switch";
import { TagInput } from "@/components/ui/tag-input";
import { toast } from "@/components/ui/toast";
import { type Asset, request } from "@/console-client";
import { useContentRefresh } from "@/features/refresh/WorkspaceRefresh";
import type { Filters } from "@/hooks/usePersistedFilters";
import { downloadCsv } from "@/lib/csv";
import {
  CONNECTOR_MODES,
  ComplexFormDialog,
  type ConnectorMode,
  type ConnectorPolicyRecord,
  type ConnectorPolicyValues,
  validateScopeTag,
} from "./ComplexFormDialog";

const route = getRouteApi("/demo/forms");

const DEFAULT_DOMAINS = ["采购", "履约", "财务", "运营", "基础设施", "安全治理"];
const DEFAULT_OWNERS: ComboboxOption[] = [
  { value: "平台组", label: "平台组", hint: "网关、基础设施与容器集群" },
  { value: "安全运营组", label: "安全运营组", hint: "外部攻击面、证书与策略核验" },
  { value: "供应链研发", label: "供应链研发", hint: "采购、供应商协同与履约系统" },
  { value: "数据工程组", label: "数据工程组", hint: "湖仓同步、报表与指标服务" },
  { value: "企业IT组", label: "企业IT组", hint: "身份目录、终端与办公网络" },
];

const INITIAL_POLICIES: ConnectorPolicyRecord[] = [
  {
    id: 1,
    name: "核心云网关资产同步",
    owner: "平台组",
    domains: ["基础设施", "运营"],
    mode: "api",
    defaultStage: "待复核",
    endpointHost: "gateway-sync.internal.optimax.hk/v1/assets",
    secret: "omx_live_9K3pW7vR2xN8qL4m",
    intervalMinutes: 30,
    concurrency: 6,
    allowlist: ["*.optimax.hk", "10.20.0.0/16"],
    notes: "每 30 分钟增量拉取生产网关路由与外部域名映射。",
    autoReview: true,
    auditStrict: true,
    updatedAt: "2026-11-16 10:00",
  },
  {
    id: 2,
    name: "采购与供应商门户 Webhook",
    owner: "供应链研发",
    domains: ["采购", "履约"],
    mode: "webhook",
    defaultStage: "已登记",
    endpointHost: "scm-events.internal.optimax.hk/hooks/cmdb",
    secret: "omx_hook_5H8tY2nB6cM9pQ3z",
    intervalMinutes: 15,
    concurrency: 4,
    allowlist: ["scm.optimax.hk", "vendor.optimax.hk"],
    notes: "发布流水线变更后实时推送服务端点。",
    autoReview: false,
    auditStrict: true,
    updatedAt: "2026-11-16 11:30",
  },
];

const MODE_LABELS: Record<ConnectorMode, string> = {
  api: "API 轮询",
  webhook: "Webhook 推送",
  agent: "Agent 上报",
};

export function FormsDemoPage() {
  const runRefresh = useContentRefresh();
  const { dialog } = route.useSearch();
  const navigate = route.useNavigate();

  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const editTriggerRef = useRef<HTMLElement | null>(null);

  const [policies, setPolicies] = useState<ConnectorPolicyRecord[]>(INITIAL_POLICIES);
  const [policyFilters, setPolicyFilters] = useState<Filters>({});
  const [editingTarget, setEditingTarget] = useState<ConnectorPolicyRecord | undefined>(undefined);

  const assetsQuery = useQuery({
    meta: { contentRefresh: true },
    queryKey: ["forms-demo-assets"],
    queryFn: () => request<Asset[]>("/assets"),
  });

  const domainOptions = useMemo<MultiSelectOption[]>(() => {
    const set = new Set(DEFAULT_DOMAINS);
    for (const item of assetsQuery.data ?? []) {
      if (item.domain?.trim()) set.add(item.domain.trim());
    }
    return [...set].map((value) => ({ value, label: value }));
  }, [assetsQuery.data]);

  const ownerOptions = useMemo<ComboboxOption[]>(() => {
    const map = new Map(DEFAULT_OWNERS.map((o) => [o.value, o]));
    for (const item of assetsQuery.data ?? []) {
      const owner = item.owner?.trim();
      if (owner && !map.has(owner)) {
        map.set(owner, { value: owner, label: owner, hint: "来自当前资产台账" });
      }
    }
    return [...map.values()];
  }, [assetsQuery.data]);

  const openCreate = () => {
    setEditingTarget(undefined);
    void navigate({ search: { dialog: "create" }, replace: true });
  };

  const openEdit = (row: ConnectorPolicyRecord, opener: HTMLElement | null) => {
    editTriggerRef.current = opener;
    setEditingTarget(row);
    void navigate({ search: { dialog: "edit" }, replace: true });
  };

  const closeDialog = () => {
    void navigate({ search: {}, replace: true });
  };

  const activeEditRecord = dialog === "edit" ? (editingTarget ?? policies[0]) : undefined;

  const columns = useMemo<ColumnDef<ConnectorPolicyRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "策略名称",
        meta: { className: "min-w-[168px] whitespace-nowrap" },
        cell: (c) => <span className="font-medium">{String(c.getValue())}</span>,
      },
      {
        accessorKey: "mode",
        header: "接入方式",
        meta: { className: "whitespace-nowrap" },
        cell: (c) => <Badge variant="brand">{MODE_LABELS[c.getValue() as ConnectorMode]}</Badge>,
      },
      {
        accessorKey: "owner",
        header: "责任团队",
        meta: { className: "whitespace-nowrap" },
      },
      {
        accessorKey: "domains",
        header: "覆盖业务域",
        meta: { className: "whitespace-nowrap" },
        cell: (c) => (c.getValue() as string[]).join("、"),
      },
      {
        accessorKey: "concurrency",
        header: "并发 / 周期",
        meta: { className: "whitespace-nowrap" },
        cell: (c) => {
          const row = c.row.original;
          return (
            <span className="tabular-nums text-muted-foreground">
              {row.concurrency} 路
              {row.mode === "api" ? ` / ${row.intervalMinutes} 分钟` : " / 实时"}
            </span>
          );
        },
      },
      {
        id: "action",
        header: "操作",
        cell: (c) => {
          const row = c.row.original;
          return (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`编辑策略 ${row.name}`}
              onClick={(e) => openEdit(row, e.currentTarget)}
            >
              <Pencil className="size-3.5" />
              编辑
            </Button>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [policies],
  );

  const policyFields = useMemo<FilterField[]>(
    () => [
      {
        key: "name",
        label: "策略名称",
        type: "text",
        ariaLabel: "搜索策略名称",
        placeholder: "搜索策略名称",
      },
      {
        key: "mode",
        label: "接入方式",
        type: "select",
        options: CONNECTOR_MODES.map((m) => ({ value: m.value, label: m.label })),
      },
      {
        key: "owner",
        label: "责任团队",
        type: "select",
        options: ownerOptions.map((o) => ({ value: o.value, label: o.label })),
      },
      {
        key: "domains",
        label: "覆盖业务域",
        type: "select",
        options: domainOptions.map((d) => ({ value: d.value, label: d.label })),
      },
    ],
    [domainOptions, ownerOptions],
  );

  const filteredPolicies = useMemo(() => {
    const nameNeedle =
      typeof policyFilters.name === "string" ? policyFilters.name.trim().toLowerCase() : "";
    const modeFilter = typeof policyFilters.mode === "string" ? policyFilters.mode : "";
    const ownerFilter = typeof policyFilters.owner === "string" ? policyFilters.owner : "";
    const domainFilter = typeof policyFilters.domains === "string" ? policyFilters.domains : "";
    return policies.filter((item) => {
      if (nameNeedle && !item.name.toLowerCase().includes(nameNeedle)) return false;
      if (modeFilter && item.mode !== modeFilter) return false;
      if (ownerFilter && item.owner !== ownerFilter) return false;
      if (domainFilter && !item.domains.includes(domainFilter)) return false;
      return true;
    });
  }, [policies, policyFilters]);

  return (
    <>
      <PageHeader
        title="表单弹窗"
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(e) => openEdit(policies[0]!, e.currentTarget)}
            >
              预填编辑弹窗
            </Button>
            <Button ref={createTriggerRef} type="button" size="sm" onClick={openCreate}>
              <Plus size={15} />
              新建接入策略
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-5">
        <DataTable
          data={filteredPolicies}
          columns={columns}
          isLoading={assetsQuery.isLoading}
          error={assetsQuery.error?.message}
          toolbar={
            <FilterBar fields={policyFields} values={policyFilters} onApply={setPolicyFilters} />
          }
          toolbarEnd={
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="刷新"
                aria-label="刷新表单示例"
                disabled={assetsQuery.isFetching}
                onClick={() => void runRefresh(() => assetsQuery.refetch())}
              >
                <RotateCw
                  size={15}
                  className={assetsQuery.isFetching ? "animate-spin" : undefined}
                />
              </Button>
              <TableExportMenu
                disabled={!filteredPolicies.length}
                items={[
                  {
                    label: "导出策略列表 CSV",
                    disabled: !filteredPolicies.length,
                    onSelect: () => {
                      // Non-secret fields only: never export credential secrets.
                      const count = downloadCsv("接入策略列表.csv", filteredPolicies, [
                        { header: "策略名称", value: (r) => r.name },
                        { header: "接入方式", value: (r) => MODE_LABELS[r.mode] },
                        { header: "责任团队", value: (r) => r.owner },
                        { header: "覆盖业务域", value: (r) => r.domains.join("、") },
                        { header: "并发路数", value: (r) => r.concurrency },
                        {
                          header: "同步周期(分钟)",
                          value: (r) => (r.mode === "api" ? r.intervalMinutes : 0),
                        },
                        { header: "最近更新", value: (r) => r.updatedAt },
                      ]);
                      toast.success(`已导出 ${count} 条接入策略`);
                    },
                  },
                ]}
              />
            </>
          }
        />

        <StandaloneControlsShowcase domainOptions={domainOptions} ownerOptions={ownerOptions} />

        <ProgressAndCanvasShowcase />

        <GlobalNotificationShowcase />

        <SkeletonRefreshShowcase />
      </div>

      {(dialog === "create" || (dialog === "edit" && activeEditRecord)) && (
        <ComplexFormDialog
          record={activeEditRecord}
          existingNames={policies.map((p) => p.name)}
          domainOptions={domainOptions}
          ownerOptions={ownerOptions}
          trigger={dialog === "edit" ? editTriggerRef.current : createTriggerRef.current}
          onSave={(values: ConnectorPolicyValues) => {
            const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
            if (dialog === "edit" && activeEditRecord) {
              setPolicies((prev) =>
                prev.map((item) =>
                  item.id === activeEditRecord.id ? { ...item, ...values, updatedAt: stamp } : item,
                ),
              );
              toast.success(`已保存策略 ${values.name}`);
            } else {
              setPolicies((prev) => [
                {
                  id: Date.now(),
                  ...values,
                  updatedAt: stamp,
                },
                ...prev,
              ]);
              toast.success(`已创建策略 ${values.name}`);
            }
            closeDialog();
          }}
          close={closeDialog}
        />
      )}
    </>
  );
}

function StandaloneControlsShowcase({
  domainOptions,
  ownerOptions,
}: {
  domainOptions: MultiSelectOption[];
  ownerOptions: ComboboxOption[];
}) {
  const [keyword, setKeyword] = useState("gateway.optimax.hk");
  const [secret, setSecret] = useState("omx_demo_SecretKey2026!");
  const [owner, setOwner] = useState("平台组");
  const [domains, setDomains] = useState<string[]>(["采购", "基础设施"]);
  const [rate, setRate] = useState<number | "">(120);
  const [mode, setMode] = useState<ConnectorMode>("api");
  const [tags, setTags] = useState<string[]>(["*.optimax.hk", "10.0.0.0/8"]);
  const [tagErr, setTagErr] = useState("");
  const [strictTls, setStrictTls] = useState(true);

  return (
    <section className="panel" aria-label="标准化输入控件一览">
      <div className="panel-head">
        <h2>共享输入控件速查（@optimax-starter/ui）</h2>
      </div>
      <div className="cq-grid-3 gap-4">
        <FieldLayout>
          <FieldLabelRow>
            <Label htmlFor="showcase-clearable" required>
              前后缀与一键清空
            </Label>
            <FieldCharCount current={keyword.length} max={64} />
          </FieldLabelRow>
          <ClearableInput
            id="showcase-clearable"
            prefixText="https://"
            value={keyword}
            maxLength={64}
            onChange={(e) => setKeyword(e.target.value)}
            onClear={() => setKeyword("")}
          />
        </FieldLayout>

        <FieldLayout>
          <Label htmlFor="showcase-password" required>
            密码框（显隐与随机生成）
          </Label>
          <PasswordInput
            id="showcase-password"
            toggleLabel="示例密钥"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            onGenerate={setSecret}
          />
        </FieldLayout>

        <FieldLayout>
          <Label htmlFor="showcase-copy">只读与一键复制</Label>
          <CopyableInput
            id="showcase-copy"
            value="https://console.optimax.hk/console/hooks"
            copyLabel="复制示例地址"
          />
        </FieldLayout>

        <FieldLayout>
          <Label htmlFor="showcase-combobox" required>
            可搜索单选组合框
          </Label>
          <Combobox
            id="showcase-combobox"
            label="可搜索单选组合框"
            value={owner}
            onValueChange={setOwner}
            options={ownerOptions}
            allowClear
          />
        </FieldLayout>

        <FieldLayout>
          <Label htmlFor="showcase-multiselect" required>
            复选多选下拉
          </Label>
          <MultiSelect
            id="showcase-multiselect"
            label="复选多选下拉"
            options={domainOptions}
            value={domains}
            onValueChange={setDomains}
            searchable
          />
        </FieldLayout>

        <FieldLayout>
          <Label htmlFor="showcase-number" required>
            数值步进与单位
          </Label>
          <NumberInput
            id="showcase-number"
            label="请求速率上限"
            value={rate}
            onValueChange={setRate}
            min={10}
            max={1000}
            step={10}
            unit="次/分"
          />
        </FieldLayout>

        <div className="cq-span-full cq-grid-2 gap-4">
          <FieldLayout>
            <Label>分段单选</Label>
            <SegmentedControl
              label="示例接入模式"
              value={mode}
              onValueChange={setMode}
              options={CONNECTOR_MODES}
            />
          </FieldLayout>

          <FieldLayout>
            <FieldLabelRow>
              <Label htmlFor="showcase-tags">多值胶囊标签输入</Label>
              <FieldCharCount current={tags.length} max={8} />
            </FieldLabelRow>
            <TagInput
              id="showcase-tags"
              value={tags}
              onValueChange={setTags}
              maxTags={8}
              validateTag={validateScopeTag}
              onRejectTag={setTagErr}
            />
            {tagErr ? (
              <p role="alert" className="m-0 text-xs font-medium leading-[18px] text-destructive">
                {tagErr}
              </p>
            ) : (
              <FieldHint>输入后按 Enter 或逗号生成标签，Backspace 删除末项</FieldHint>
            )}
          </FieldLayout>
        </div>

        <div className="cq-span-full">
          <SwitchField
            label="启用双向证书核验"
            description="关闭时仅校验签名令牌；开启后同时验证客户端证书链"
            checked={strictTls}
            onCheckedChange={setStrictTls}
          />
        </div>
      </div>
    </section>
  );
}

const CANVAS_DEMO_SCENES = {
  pipeline: {
    label: "数据管道",
    nodes: [
      { id: "n1", kind: "输入", name: "采购订单表", x: 36, y: 74 },
      { id: "n2", kind: "转换", name: "字段清洗映射", x: 268, y: 74 },
      { id: "n3", kind: "输出", name: "资产主表", x: 500, y: 74 },
    ],
  },
  topology: {
    label: "资产拓扑",
    nodes: [
      { id: "t1", kind: "上游", name: "网关入口", x: 36, y: 74 },
      { id: "t2", kind: "核心", name: "税务发票中台", x: 268, y: 74 },
      { id: "t3", kind: "下游", name: "指标血缘仓", x: 500, y: 74 },
    ],
  },
} as const;

type CanvasDemoScene = keyof typeof CANVAS_DEMO_SCENES;

function ProgressAndCanvasShowcase() {
  const [pct, setPct] = useState(68);
  const [scene, setScene] = useState<CanvasDemoScene>("pipeline");
  const [runningStep, setRunningStep] = useState<number | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearInterval(timerRef.current), []);

  const activeNodes = CANVAS_DEMO_SCENES[scene].nodes;
  const isRunning = runningStep !== null;
  const runPct =
    runningStep === null ? 0 : Math.round(((runningStep + 1) / activeNodes.length) * 100);

  const toggleRun = () => {
    if (isRunning) {
      window.clearInterval(timerRef.current);
      setRunningStep(null);
      return;
    }
    let step = 0;
    setRunningStep(0);
    timerRef.current = window.setInterval(() => {
      step += 1;
      if (step >= activeNodes.length) {
        window.clearInterval(timerRef.current);
        setRunningStep(null);
        return;
      }
      setRunningStep(step);
    }, 700);
  };

  return (
    <div className="cq-grid-2 gap-4">
      <section className="panel flex flex-col gap-3" aria-label="进度条组件速查">
        <div className="panel-head mb-0">
          <div className="panel-head-left">
            <h2>Progress 进度条速查</h2>
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                aria-label="预览进度百分比"
                onChange={(e) => setPct(Number(e.target.value))}
                className="w-24 accent-primary"
              />
              <span className="w-8 font-medium text-foreground tabular-nums">{pct}%</span>
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border-[0.5px] border-border bg-[var(--surface-subtle)] p-3.5">
          <Progress label="品牌默认（md 6px）" value={pct} showValue />
          <Progress label="限流重试（warning）" value={54} tone="warning" meta="剩余重试 2 次" />
          <Progress label="执行失败（danger）" value={34} tone="danger" meta="第 34,210 行中断" />
          <Progress label="不确定态（排队等待）" indeterminate meta="分配 Worker 中" />
          <SegmentedProgress
            label="多段堆叠（批量导入）"
            meta="成功 78% 跳过 12% 失败 4%"
            total={10000}
            showLegend
            segments={[
              { key: "ok", label: "已导入", value: 7800, tone: "brand" },
              { key: "skip", label: "重名跳过", value: 1200, tone: "warning" },
              { key: "fail", label: "校验失败", value: 400, tone: "danger" },
            ]}
          />
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-label="CanvasShell 全屏容器速查">
        <CanvasShell
          ariaLabel="CanvasShell 交互速查"
          viewportClassName="h-[248px]"
          enableShortcut={false}
          switcher={
            <SegmentedControl
              label="画布示例场景"
              size="sm"
              value={scene}
              onValueChange={(next) => {
                window.clearInterval(timerRef.current);
                setRunningStep(null);
                setScene(next);
              }}
              options={[
                { value: "pipeline", label: "数据管道" },
                { value: "topology", label: "资产拓扑" },
              ]}
              className="w-auto min-w-[144px]"
            />
          }
          primaryActions={
            <Button type="button" size="xs" onClick={toggleRun}>
              {isRunning ? <Square className="size-3 fill-current" /> : <Play className="size-3" />}
              {isRunning ? "停止" : "试运行"}
            </Button>
          }
          status={
            isRunning ? (
              <Progress
                layout="inline"
                size="sm"
                value={runPct}
                showValue
                className="w-32"
                ariaLabel="试运行进度"
              />
            ) : (
              <span>3 节点 2 连线</span>
            )
          }
        >
          <svg
            viewBox="0 0 700 220"
            className="block h-full w-full"
            aria-label={CANVAS_DEMO_SCENES[scene].label}
          >
            <defs>
              <pattern id="forms-demo-dots" width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="1" fill="var(--border)" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#forms-demo-dots)" />
            <path
              d="M 200 108 C 234 108, 234 108, 268 108"
              fill="none"
              stroke={runningStep !== null && runningStep >= 1 ? "var(--primary)" : "var(--border)"}
              strokeWidth="1.75"
            />
            <path
              d="M 432 108 C 466 108, 466 108, 500 108"
              fill="none"
              stroke={runningStep !== null && runningStep >= 2 ? "var(--primary)" : "var(--border)"}
              strokeWidth="1.75"
            />
            {activeNodes.map((node, idx) => {
              const active = runningStep === idx;
              return (
                <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                  <rect
                    width="164"
                    height="68"
                    rx="8"
                    fill="var(--card)"
                    stroke={active ? "var(--primary)" : "var(--border)"}
                    strokeWidth={active ? "1.5" : "0.75"}
                  />
                  <text x="14" y="26" fontSize="12" fill="var(--muted-foreground)">
                    {node.kind}
                  </text>
                  <text x="14" y="48" fontSize="13" fontWeight="600" fill="var(--foreground)">
                    {node.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </CanvasShell>
      </section>
    </div>
  );
}

function GlobalNotificationShowcase() {
  return (
    <section className="panel" aria-label="全局通知速查">
      <div className="panel-head">
        <h2>全局通知速查（右下角堆栈）</h2>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            toast.success("策略配置已同步", {
              description: "已下发至 6 个边缘采集节点",
            })
          }
        >
          成功通知
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            toast.info("后台巡检队列空闲", {
              description: "下次全量资产核验将在 15 分钟后启动",
            })
          }
        >
          提示信息
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            toast.warning("证书即将到期", {
              description: "gateway.optimax.hk 剩余有效期不足 7 天",
            })
          }
        >
          风险警告
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            toast.error("连接目标网关超时", {
              description: "请检查安全组放行策略后重试",
            })
          }
        >
          异常告警
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const task = new Promise<string>((resolve) =>
              window.setTimeout(() => resolve("巡检快照已生成"), 480),
            );
            void toast.promise(task, {
              loading: "正在拉取网关资产快照…",
              success: (msg) => ({
                title: msg,
                description: "共核验 12 条台账记录",
              }),
              error: "拉取资产快照失败",
            });
          }}
        >
          异步进度
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            toast("已归档接入策略", {
              description: "归档期间暂停周期轮询",
              action: {
                label: "撤销",
                onAction: () => {
                  toast.success("已恢复接入策略");
                },
              },
            })
          }
        >
          带撤销操作
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            toast.info("已发现新子域 edge-01.optimax.hk");
            toast.warning("供应商门户响应耗时偏高", {
              description: "最近 5 分钟 P95 达到 860ms",
            });
            toast.success("增量资产核验已完成", {
              description: "本批次同步 12 条记录，0 条冲突",
            });
          }}
        >
          连发堆叠
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => toast.dismiss()}>
          清空通知
        </Button>
      </div>
    </section>
  );
}

const PREVIEW_METRICS = [
  { label: "接入策略", value: "12 项" },
  { label: "采集节点", value: "24 个" },
  { label: "最近同步", value: "正常" },
  { label: "队列等待", value: "0 项" },
];

const PREVIEW_ROWS = [
  { id: "PL-001", name: "核心云网关资产同步", owner: "平台组", mode: "API 轮询" },
  { id: "PL-002", name: "采购门户 Webhook", owner: "供应链研发", mode: "Webhook 推送" },
  { id: "PL-003", name: "外部证书安全巡检", owner: "安全运营组", mode: "Agent 上报" },
];

function SkeletonRefreshShowcase() {
  const [demoLoading, setDemoLoading] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [demoLayout, setDemoLayout] = useState<"dashboard" | "table">("dashboard");
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const triggerTimedPreview = (layout: "dashboard" | "table") => {
    window.clearTimeout(timerRef.current);
    setDemoLayout(layout);
    setPinned(false);
    setDemoLoading(true);
    timerRef.current = window.setTimeout(() => {
      setDemoLoading(false);
    }, 1400);
  };

  const togglePinned = () => {
    window.clearTimeout(timerRef.current);
    if (pinned) {
      setPinned(false);
      setDemoLoading(false);
      return;
    }
    setPinned(true);
    setDemoLoading(true);
  };

  return (
    <section className="panel" aria-label="骨架屏与内容刷新速查">
      <div className="panel-head">
        <div className="panel-head-left">
          <h2>骨架屏与内容刷新速查</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => triggerTimedPreview("dashboard")}
            >
              预览概览骨架屏
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => triggerTimedPreview("table")}
            >
              预览表格骨架屏
            </Button>
            <Button
              type="button"
              variant={pinned ? "default" : "outline"}
              size="sm"
              onClick={togglePinned}
            >
              {pinned ? "收拢恢复" : "常驻检视"}
            </Button>
          </div>
        </div>
      </div>

      <ContentRefresh
        loading={demoLoading}
        immediate
        layout={demoLayout}
        label="正在刷新示例内容"
        className="om-refresh-compact overflow-hidden rounded-lg border-[0.5px] border-border bg-background p-4"
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PREVIEW_METRICS.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border-[0.5px] border-border bg-card px-3 py-2.5"
              >
                <div className="text-xs text-muted-foreground">{item.label}</div>
                <div className="mt-1 text-base font-semibold text-foreground tabular-nums">
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border-[0.5px] border-border bg-card">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b-[0.5px] border-border bg-[var(--surface-subtle)] text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-medium">
                    编号
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    策略名称
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    责任团队
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    接入方式
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {PREVIEW_ROWS.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground tabular-nums">
                      {row.id}
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">{row.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.owner}</td>
                    <td className="px-3 py-2 text-right">
                      <Badge variant="brand">{row.mode}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </ContentRefresh>
    </section>
  );
}
