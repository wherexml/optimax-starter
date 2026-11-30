import { mkdir, writeFile } from 'node:fs/promises';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Global DataTable density: column settings switch, persistence across reloads and pages, virtual
// scrolling at 100 rows, keyboard operation and the touch fallback. Read-only; the stored density
// is restored at the end.
export async function verifyTableDensity(task, {
  evidenceDir,
  pageLabel = 'p1',
  baseUrl = 'http://127.0.0.1:38140',
}) {
  const page = task.page(pageLabel);
  const result = { status: 'RUNNING', checks: [], pages: [] };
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
  const metrics = () =>
    page.evaluate(() => {
      const root = document.querySelector('[data-density]');
      const head = root?.querySelector('thead th');
      const row = root?.querySelector('tbody tr[data-row-id]');
      return {
        density: root?.dataset.density,
        head: head ? head.getBoundingClientRect().height : 0,
        row: row ? row.getBoundingClientRect().height : 0,
      };
    });
  // Hairline borders add up to 0.5px, so heights are compared within 1px.
  const near = (actual, expected) => Math.abs(actual - expected) <= 1;
  const openSettings = async () => {
    await page.click('button:has-text("列设置")');
    await page.waitForSelector('[data-slot="popover-content"]');
  };
  const closeSettings = async () => {
    await page.keyboard.press('Escape');
    await sleep(150);
  };
  const storageEntries = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.endsWith('.table-density.v1')).map((k) => [k, localStorage.getItem(k)]),
  );

  try {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${baseUrl}/assets`);
    await page.waitForSelector('tbody tr[data-row-id]');

    // 11. Switch to compact.
    await openSettings();
    check('Column settings show 行高 above 列顺序', await page.evaluate(() => {
      const pop = document.querySelector('[data-slot="popover-content"]');
      const heads = [...pop.querySelectorAll('h4')].map((h) => h.textContent);
      return heads[0] === '行高' && heads[1] === '列顺序';
    }));
    await page.click('[data-segment-value="compact"]');
    await closeSettings();
    let m = await metrics();
    check('Compact: data row 36px and header 36px', m.density === 'compact' && near(m.row, 36) && near(m.head, 36));
    await shot('assets-compact');
    await page.reload();
    await page.waitForSelector('tbody tr[data-row-id]');
    m = await metrics();
    check('Compact persists after reload', m.density === 'compact' && near(m.row, 36));

    // 12. Same density on other pages.
    for (const url of ['/audit', '/accounts', '/system?tab=jobs']) {
      await page.goto(`${baseUrl}${url}`);
      await page.waitForSelector('[data-density]');
      check(`${url} uses compact density`, (await metrics()).density === 'compact');
    }

    // 13. 100 rows triggers virtual scrolling; the page must really hold >= 80 rows, the body must
    // be sized as rows * 36px (spacers included) and the bottom row visible without blank bands.
    await page.goto(`${baseUrl}/assets?size=100`);
    await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-row-id]').length > 0);
    const pageRows = await page.evaluate(async () => {
      const res = await fetch('/console/assets/page?page=1&size=100', { credentials: 'same-origin' });
      const json = await res.json().catch(() => null);
      return Array.isArray(json?.items) ? json.items.length : 0;
    });
    result.virtualRows = pageRows;
    check('Fixture: /assets?size=100 really returns at least 80 rows', pageRows >= 80);
    const scroll = await page.evaluate(async (expectedRows) => {
      const box = document.querySelector('[data-slot="datatable-scroll"]');
      const body = box.querySelector('tbody');
      const rendered = box.querySelectorAll('tbody tr[data-row-id]').length;
      const bodyHeight = body.getBoundingClientRect().height;
      box.scrollTop = box.scrollHeight;
      await new Promise((r) => setTimeout(r, 300));
      const rows = [...box.querySelectorAll('tbody tr[data-row-id]')];
      const last = rows.at(-1).getBoundingClientRect();
      const frame = box.getBoundingClientRect();
      const heights = rows.map((r) => r.getBoundingClientRect().height);
      return {
        expectedRows,
        rendered,
        virtualized: rendered < expectedRows,
        bodyHeight,
        expectedBodyHeight: expectedRows * 36,
        lastVisible: last.bottom <= frame.bottom + 1 && last.top >= frame.top - 1,
        uniform: heights.length > 0 && heights.every((h) => Math.abs(h - 36) <= 1),
        maxHeight: Math.max(...heights),
        atEnd: Math.abs(box.scrollTop + box.clientHeight - box.scrollHeight) <= 1,
      };
    }, pageRows);
    result.virtualScroll = scroll;
    check('100 rows: virtual scrolling is active (fewer rows rendered than loaded)', scroll.virtualized);
    // Each hairline adds at most 0.5px per row; anything larger means rows and spacers disagree.
    check(
      '100 rows: tbody height equals rows * 36px',
      Math.abs(scroll.bodyHeight - scroll.expectedBodyHeight) <= scroll.expectedRows * 0.5 + 2,
    );
    check('100 rows: scrolled to the bottom, uniform 36px rows and last row visible', scroll.lastVisible && scroll.uniform && scroll.atEnd);
    await shot('assets-compact-100');

    // 13b. Audit rows (two-line actor/target cells and row actions) are also exactly 36px.
    await page.goto(`${baseUrl}/audit?size=100`);
    await page.waitForSelector('tbody tr[data-row-id]');
    const auditRows = await page.evaluate(() =>
      [...document.querySelectorAll('tbody tr[data-row-id]')].map((r) => r.getBoundingClientRect().height),
    );
    result.auditRowHeights = { count: auditRows.length, max: Math.max(...auditRows) };
    check('/audit compact rows are all 36px', auditRows.length > 0 && auditRows.every((h) => Math.abs(h - 36) <= 1));
    await shot('audit-compact');
    await page.goto(`${baseUrl}/assets`);
    await page.waitForSelector('tbody tr[data-row-id]');

    // 16. Keyboard switching with a visible focus ring.
    await openSettings();
    await page.focus('[data-segment-value="compact"]');
    await page.keyboard.press('ArrowLeft');
    await sleep(150);
    const kb = await page.evaluate(() => {
      const el = document.activeElement;
      const style = getComputedStyle(el);
      return { value: el?.dataset.segmentValue, outline: style.outlineStyle !== 'none' && style.outlineWidth !== '0px' };
    });
    if (kb.value === 'default') await page.keyboard.press('Enter');
    await closeSettings();

    // 14. Back to default.
    m = await metrics();
    check('Arrow keys move between 默认 and 紧凑 with a visible focus ring', kb.value === 'default' && kb.outline);
    check('Default: data row 44px', m.density === 'default' && near(m.row, 44));
    await shot('assets-default');

    // 15. Coarse pointer forces default and hides the switch.
    await page.evaluate(() => {
      const k = Object.keys(localStorage).find((key) => key.endsWith('.table-density.v1'));
      if (k) localStorage.setItem(k, 'compact');
    });
    await page.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.goto(`${baseUrl}/assets`);
    await page.waitForSelector('tbody tr[data-row-id]');
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    result.coarsePointer = coarse;
    if (coarse) {
      m = await metrics();
      await openSettings();
      const hasSwitch = await page.evaluate(() =>
        [...document.querySelectorAll('[data-slot="popover-content"] h4')].some((h) => h.textContent === '行高'),
      );
      await closeSettings();
      check('Touch: no 行高 switch and 44px rows', !hasSwitch && m.density === 'default' && m.row >= 43);
      await shot('assets-touch');
    } else {
      result.checks.push({ name: 'Touch fallback (pointer: coarse not emulated)', status: 'BLOCKED' });
    }
    // BLOCKED or NOT_RUN checks never count as PASS.
    result.status = result.checks.some((c) => c.status === 'FAIL')
      ? 'FAIL'
      : result.checks.every((c) => c.status === 'PASS')
        ? 'PASS'
        : 'BLOCKED';
  } catch (error) {
    result.status = 'FAIL';
    result.error = String(error);
  } finally {
    await page.cdp('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await page.evaluate((entries) => {
      for (const k of Object.keys(localStorage).filter((key) => key.endsWith('.table-density.v1'))) localStorage.removeItem(k);
      for (const [k, v] of entries) if (v !== null) localStorage.setItem(k, v);
    }, storageEntries);
    await page.goto(`${baseUrl}/assets`);
    await writeFile(`${evidenceDir}/results.json`, JSON.stringify(result, null, 2));
  }
  return result;
}
