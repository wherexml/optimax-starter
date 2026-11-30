import { mkdir, writeFile } from 'node:fs/promises';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RAW_KEY = /[a-z]+[A-Z][a-z]+|[a-z]+_[a-z]+/;

// Structured audit diff (AuditDiffView): asset update, account email (name-only), legacy role and
// permission records, history fallback, drawer section count and raw-key scan.
// Writes real data as the signed-in super admin: one asset is edited and restored, the member
// permission matrix is changed and restored, and one temporary `qa_diff_*` account is created and
// disabled (remove it afterwards like other qa_* fixtures).
export async function verifyAuditDiff(task, {
  evidenceDir,
  pageLabel = 'p1',
  baseUrl = 'http://127.0.0.1:38140',
}) {
  const page = task.page(pageLabel);
  const result = { status: 'RUNNING', checks: [], pages: [], fixtures: {} };
  await mkdir(evidenceDir, { recursive: true });
  const check = (name, ok) => {
    result.checks.push({ name, status: ok ? 'PASS' : 'FAIL' });
    if (!ok) throw new Error(name);
  };
  const shot = async (name) => {
    const screenshot = `${evidenceDir}/${name}.png`;
    await page.screenshot({ path: screenshot });
    result.pages.push({ name, url: await page.url(), screenshot });
  };
  const api = (method, path, body) =>
    page.evaluate(
      async ([m, p, b]) => {
        const res = await fetch(`/console${p}`, {
          method: m,
          credentials: 'same-origin',
          headers: b == null ? {} : { 'Content-Type': 'application/json' },
          body: b == null ? undefined : JSON.stringify(b),
        });
        const text = await res.text();
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {}
        return { status: res.status, json };
      },
      [method, path, body],
    );
  const latestAudit = async (action) => {
    const res = await api('GET', `/audit?action=${action}&size=1`);
    return res.json?.items?.[0];
  };
  const openLatestDrawer = async (action) => {
    await page.goto(`${baseUrl}/audit?action=${action}`);
    await page.waitForSelector('tbody tr:first-child button[aria-label^="查看第"]');
    await page.click('tbody tr:first-child button[aria-label^="查看第"]');
    await page.waitForSelector('[role="dialog"]');
    await sleep(300);
    return page.evaluate((pattern) => {
      const dialog = document.querySelector('[role="dialog"]');
      const clone = dialog.cloneNode(true);
      for (const pre of clone.querySelectorAll('pre')) pre.remove();
      const rows = [...dialog.querySelectorAll('[data-slot="audit-diff"] tbody tr')].map((tr) =>
        [...tr.children].map((c) => c.textContent.trim()),
      );
      return {
        rows,
        hasDiff: Boolean(dialog.querySelector('[data-slot="audit-diff"]')),
        sections: dialog.querySelectorAll('[data-slot="detail-section"]').length,
        text: clone.textContent,
        leak: new RegExp(pattern).test(
          [...clone.querySelectorAll('[data-slot="detail-field"]')]
            .filter((f) => !/操作编码|操作人|目标对象/.test(f.querySelector('dt')?.textContent ?? ''))
            .map((f) => f.textContent)
            .join(' '),
        ),
      };
    }, RAW_KEY.source);
  };
  const closeDrawer = async () => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('[role="dialog"]', { state: 'detached' });
  };

  let asset = null;
  let memberBefore = null;
  let tempAccount = null;
  try {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${baseUrl}/audit`);
    await page.waitForSelector('[data-density]');

    // 22. History record from before this round still renders (oldest page).
    await page.goto(`${baseUrl}/audit?page=50&size=20`);
    await sleep(800);
    if (await page.evaluate(() => !!document.querySelector('tbody tr:first-child button[aria-label^="查看第"]'))) {
      await page.click('tbody tr:first-child button[aria-label^="查看第"]');
      await page.waitForSelector('[role="dialog"]');
      check('Historical record drawer renders 变更对照 or 详情摘要', await page.evaluate(() => {
        const t = document.querySelector('[role="dialog"]').textContent;
        return t.includes('变更对照') || t.includes('详情摘要');
      }));
      await closeDrawer();
    } else {
      result.checks.push({ name: 'Historical record drawer', status: 'NOT_RUN' });
    }

    // 17. Asset update with domain + stage.
    const list = await api('GET', '/assets/page?page=1&size=1');
    asset = list.json?.items?.[0];
    check('Fixture asset found', Boolean(asset));
    result.fixtures.asset = { id: asset.id, domain: asset.domain, stage: asset.stage };
    const nextStage = asset.stage === '已登记' ? '待复核' : '已登记';
    const nextDomain = `${asset.domain}QA`.slice(0, 40);
    const patched = await api('PATCH', `/assets/${asset.id}`, { domain: nextDomain, stage: nextStage });
    check('PATCH asset domain and stage', patched.status === 200);

    // E4. API shape.
    const assetAudit = await latestAudit('asset.update');
    const changes = assetAudit?.detail?.changes ?? [];
    result.api = { assetDetail: assetAudit?.detail };
    check('asset.update detail keeps fields and adds changes', Array.isArray(assetAudit?.detail?.fields) && changes.length === 2);
    check('changes items only carry field/from/to or field/masked', changes.every((c) => {
      const keys = Object.keys(c).sort().join(',');
      return keys === 'field,from,to' || keys === 'field,masked';
    }));

    let drawer = await openLatestDrawer('asset.update');
    const labels = drawer.rows.map((r) => r[0]);
    check('Drawer 变更对照 shows 业务域 and 登记状态', drawer.hasDiff && labels.includes('业务域') && labels.includes('登记状态'));
    const domainRow = drawer.rows.find((r) => r[0] === '业务域');
    check('Before and after values are correct', domainRow?.[1] === asset.domain && domainRow?.[2] === nextDomain);
    check('Drawer exposes no raw keys outside the JSON block', !drawer.leak);
    await shot('audit-drawer-asset');
    await closeDrawer();

    // 24. Table summary column still uses the legacy summary text.
    check('Table 详情 column keeps the summary text', await page.evaluate(() =>
      [...document.querySelectorAll('tbody tr[data-row-id]')][0]?.textContent.includes('字段：'),
    ));

    // 18. Asset detail audit tab inline diff.
    await page.goto(`${baseUrl}/assets/${asset.id}`);
    await page.waitForSelector('[role="tab"]:has-text("变更审计记录")');
    await page.click('[role="tab"]:has-text("变更审计记录")');
    await page.waitForSelector('[data-slot="audit-diff-inline"]');
    check('Asset detail audit tab shows the inline diff', await page.evaluate(() => {
      const t = document.querySelector('[data-slot="audit-diff-inline"]').textContent;
      return t.includes('业务域') && t.includes('登记状态');
    }));
    await shot('asset-detail-inline');

    // 19. Account email is name-only.
    const suffix = Math.random().toString(36).slice(2, 8);
    const created = await api('POST', '/accounts', {
      username: `qa_diff_${suffix}`,
      name: `QA 对照 ${suffix}`,
      password: `Qa-${suffix}-Diff-2026`,
      role: 'member',
    });
    check('Create temporary account', created.status === 201 || created.status === 200);
    tempAccount = created.json;
    result.fixtures.account = { id: tempAccount.id, username: tempAccount.username };
    const email = `qa-diff-${suffix}@example.test`;
    check('PATCH account email', (await api('PATCH', `/accounts/${tempAccount.id}`, { email })).status === 200);
    const accountAudit = await latestAudit('account.update');
    check('account.update changes mask email', JSON.stringify(accountAudit?.detail?.changes) === JSON.stringify([{ field: 'email', masked: true }]));
    drawer = await openLatestDrawer('account.update');
    check('Drawer shows 邮箱 已变更，未记录取值', drawer.rows.some((r) => r[0] === '邮箱' && r[1] === '已变更，未记录取值'));
    check('Drawer and JSON contain no email string', !(await page.evaluate((e) => document.querySelector('[role="dialog"]').textContent.includes(e), email)));
    await shot('audit-drawer-email');
    await closeDrawer();

    // 20. Legacy role record.
    check('PATCH account role', (await api('PATCH', `/accounts/${tempAccount.id}`, { role: 'admin' })).status === 200);
    drawer = await openLatestDrawer('account.role');
    check('Drawer shows 角色 成员 → 管理员', drawer.rows.some((r) => r[0] === '角色' && r[1] === '成员' && r[2] === '管理员'));
    await closeDrawer();

    // 21. Permission matrix list row.
    const matrix = await api('GET', '/system/permissions');
    memberBefore = matrix.json?.roles?.member ?? null;
    check('Read permission matrix', Array.isArray(memberBefore));
    const toggled = memberBefore.includes('audit:read')
      ? memberBefore.filter((c) => c !== 'audit:read')
      : [...memberBefore, 'audit:read'];
    check('PUT member permissions', (await api('PUT', '/system/permissions', { roles: { member: toggled } })).status === 200);
    drawer = await openLatestDrawer('permission.update');
    check('Drawer shows Chinese added or removed permission items', drawer.rows.some((r) => r[0] === '权限项' && /新增|移除/.test(r[1]) && r[1].includes('查看操作日志')));
    check('Drawer section count stays 2', drawer.sections === 2);
    await shot('audit-drawer-permission');
    await closeDrawer();

    result.status = 'PASS';
  } catch (error) {
    result.status = 'FAIL';
    result.error = String(error);
  } finally {
    if (await page.evaluate(() => !!document.querySelector('[role="dialog"]'))) await page.keyboard.press('Escape');
    if (asset) await api('PATCH', `/assets/${asset.id}`, { domain: asset.domain, stage: asset.stage });
    if (memberBefore) await api('PUT', '/system/permissions', { roles: { member: memberBefore } });
    if (tempAccount?.id) await api('PATCH', `/accounts/${tempAccount.id}`, { active: false });
    result.cleanup = 'asset and member permissions restored; qa_diff_* account disabled, delete it with the usual qa_* cleanup';
    await writeFile(`${evidenceDir}/results.json`, JSON.stringify(result, null, 2));
  }
  return result;
}
