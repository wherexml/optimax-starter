import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: string;
  /** 左置视图/模式切换器（紧贴页面标题右侧，禁止放进右侧 actions）。 */
  switcher?: ReactNode;
  /** 左置高频主操作或对象统计（紧邻标题/切换器右侧）。 */
  controls?: ReactNode;
  /** 右侧低频或窗口级操作（如刷新、导出、主新建按钮）。 */
  actions?: ReactNode;
}

export function PageHeader({ title, switcher, controls, actions }: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className="page-header flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="m-0 text-lg font-semibold leading-7 text-foreground">{title}</h1>
        {switcher ? <div className="flex items-center">{switcher}</div> : null}
        {controls ? <div className="flex flex-wrap items-center gap-2">{controls}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
