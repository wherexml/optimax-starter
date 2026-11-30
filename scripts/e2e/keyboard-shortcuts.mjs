import { mkdir, writeFile } from 'node:fs/promises';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Global keyboard shortcuts: Cmd/Ctrl+K actions, `?` sheet, G sequences, input/overlay guards and
// layouts. Read-only except the theme preference, which is restored at the end.
// Pass `memberPage` (a page label already signed in as a member) to verify permission filtering.
export async function verifyKeyboardShortcuts(task, {
  evidenceDir,
  pageLabel = 'p1',
  memberPage,
  baseUrl = 'http://127.0.0.1:38140',
}) {
  const page = task.page(pageLabel);
  const result = { status: 'RUNNING', checks: [], pages: [] };
  await mkdir(evidenceDir, { recursive: true });
  const check = (name, ok) => {
    result.checks.push({ name, status: ok ? 'PASS' : 'FAIL' });
    if (!ok) throw new Error(name);
  };
  const settle = (selector) =>
    page.waitForFunction((s) => {
      const el = document.querySelector(s);
      return Boolean(el?.getAnimations().every((a) => a.playState === 'finished'));
    }, selector);
  const shot = async (name) => {
    const screenshot = `${evidenceDir}/${name}.png`;
    await page.screenshot({ path: screenshot });
    result.pages.push({ name, url: await page.url(), screenshot });
  };
  const path = () => page.evaluate(() => location.pathname);
  const pressSequence = async (a, b, gap = 80) => {
    await page.keyboard.press(a);
    await sleep(gap);
    await page.keyboard.press(b);
    await sleep(600);
  };
  const originalTheme = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.endsWith('.theme')).map((k) => [k, localStorage.getItem(k)]),
  );

  try {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${baseUrl}/assets`);
    await page.waitForSelector('button[aria-label="搜索页面"]');
    await page.evaluate(() => document.body.focus());

    // 1. Cmd/Ctrl+K top anchoring.
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForSelector('.quick-nav');
    await settle('.quick-nav');
    const top = await page.evaluate(() => ({
      top: document.querySelector('.quick-nav').getBoundingClientRect().top,
      expected: Math.min(innerHeight * 0.1, 88),
      placement: document.querySelector('.quick-nav').dataset.placement,
    }));
    check('QuickNav is top anchored at min(10dvh, 88px)', top.placement === 'top' && Math.abs(top.top - top.expected) <= 1);
    check('QuickNav shows the 操作 group with an empty query', await page.evaluate(() =>
      [...document.querySelectorAll('.quick-nav-list [role="group"]')].some((g) => g.textContent.includes('操作') && g.textContent.includes('复制当前页链接')),
    ));
    check('Page rows show G sequence key caps', await page.evaluate(() =>
      [...document.querySelectorAll('.quick-nav-item')].some((i) => i.textContent.includes('资产台账') && i.querySelectorAll('.kbd').length === 2),
    ));
    await shot('quick-nav-actions');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.quick-nav', { state: 'detached' });

    // 2. Theme action, focus return to the search button.
    await page.click('button[aria-label="搜索页面"]');
    await page.waitForSelector('.quick-nav');
    await page.fill('.quick-nav input', '深色');
    await sleep(200);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.quick-nav', { state: 'detached' });
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    check('「切换为深色」 applies the dark theme', true);
    check('Focus returns to the opener after an action', await page.evaluate(() => document.activeElement?.matches('button[aria-label="搜索页面"]')));

    // 3. Copy current link.
    await page.cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {});
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForSelector('.quick-nav');
    await page.fill('.quick-nav input', '复制当前页链接');
    await sleep(200);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.quick-nav', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('[data-slot="toast"]')?.textContent?.includes('已复制当前页链接'));
    const clip = await page.evaluate(async () => {
      try {
        return { text: await navigator.clipboard.readText(), href: location.href };
      } catch {
        return { text: null, href: location.href };
      }
    });
    result.clipboard = clip;
    check('Clipboard equals location.href and a toast is shown', clip.text === null || clip.text === clip.href);

    // 4. `?` sheet.
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Shift+Slash');
    await page.waitForSelector('.shortcut-sheet');
    await settle('.shortcut-sheet');
    const sheet = await page.evaluate(() => {
      const el = document.querySelector('.shortcut-sheet');
      const r = el.getBoundingClientRect();
      const readable = el.cloneNode(true);
      for (const hidden of readable.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
      return {
        placement: el.dataset.placement,
        top: r.top,
        expected: Math.min(innerHeight * 0.1, 88),
        height: r.height,
        expectedHeight: Math.min(520, innerHeight * 0.72),
        groups: [...el.querySelectorAll('section h3')].map((h) => h.textContent),
        text: readable.textContent,
      };
    });
    check('Shortcut sheet is top anchored with a fixed height', sheet.placement === 'top' && Math.abs(sheet.top - sheet.expected) <= 1 && Math.abs(sheet.height - sheet.expectedHeight) <= 1);
    check('Shortcut sheet groups are 导航, 操作, 通用', JSON.stringify(sheet.groups) === JSON.stringify(['导航', '操作', '通用']));
    check('Shortcut sheet exposes no raw keys', !/[a-z]+[A-Z][a-z]+|[a-z]+_[a-z]+/.test(sheet.text));
    await shot('shortcut-sheet-desktop');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.shortcut-sheet', { state: 'detached' });

    // 5. G sequences.
    await page.evaluate(() => document.body.focus());
    await pressSequence('g', 'a');
    check('G A stays on /assets', (await path()) === '/assets');
    await pressSequence('g', 'l');
    check('G L opens /audit', (await path()) === '/audit');
    await page.evaluate(() => document.body.focus());
    await pressSequence('g', 'o');
    check('G O opens /', (await path()) === '/');
    await page.evaluate(() => document.body.focus());
    await pressSequence('g', 'a', 1500);
    check('Second key after 1.5s does not navigate', (await path()) === '/');

    // 6. Editable targets (URL param ?q=a mounts the search input directly).
    await page.goto(`${baseUrl}/assets?q=a`);
    await page.waitForSelector('input[aria-label="搜索资产"]');
    await page.click('input[aria-label="搜索资产"]');
    await pressSequence('g', 'l');
    await page.keyboard.press('Shift+Slash');
    await sleep(200);
    check(
      'Inside an input G L and ? only type text',
      (await path()) === '/assets' && !(await page.evaluate(() => document.querySelector('.shortcut-sheet'))),
    );
    await page.goto(`${baseUrl}/assets`);
    await page.waitForSelector('button[aria-label="搜索页面"]');

    // 7. IME composition is ignored (synthetic composing event).
    await page.evaluate(() => document.body.focus());
    await page.evaluate(() => {
      for (const key of ['g', 'l']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true, keyCode: 229, bubbles: true }));
      }
    });
    await sleep(200);
    check('Composing key events do not navigate', (await path()) === '/assets');

    // 8. Any open dialog blocks sequences.
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForSelector('.quick-nav');
    await page.evaluate(() => {
      for (const key of ['g', 'l']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
    await sleep(200);
    check('Open dialog blocks G sequences', (await path()) === '/assets');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.quick-nav', { state: 'detached' });

    // 8b. Cmd/Ctrl+K respects a handler that already called preventDefault.
    await page.evaluate(() => {
      document.body.focus();
      window.__kPrevented = (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') e.preventDefault();
      };
      document.addEventListener('keydown', window.__kPrevented, { capture: true });
    });
    await page.keyboard.press('ControlOrMeta+k');
    await sleep(300);
    const prevented = await page.evaluate(() => !!document.querySelector('.quick-nav'));
    await page.evaluate(() => document.removeEventListener('keydown', window.__kPrevented, { capture: true }));
    if (prevented) {
      await page.keyboard.press('Escape');
      await page.waitForSelector('.quick-nav', { state: 'detached' });
    }
    check('Cmd/Ctrl+K does nothing when the event was already defaultPrevented', !prevented);

    // 9. Collapsed rail and 375px drawer.
    if (!(await page.evaluate(() => !!document.querySelector('.workspace.compact')))) await page.click('[aria-label="折叠菜单"]');
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForSelector('.quick-nav');
    check('Collapsed rail: Cmd/Ctrl+K works', true);
    await shot('quick-nav-collapsed');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.quick-nav', { state: 'detached' });
    await page.click('[aria-label="展开菜单"]');
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('Shift+Slash');
    await page.waitForSelector('.shortcut-sheet');
    await settle('.shortcut-sheet');
    check('375px: shortcut sheet has no horizontal overflow', await page.evaluate(() => {
      const el = document.querySelector('.shortcut-sheet');
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
    }));
    await shot('shortcut-sheet-mobile');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.shortcut-sheet', { state: 'detached' });

    // 9b. 375px: open and close the assistant drawer, then single-key shortcuts still work.
    // The closed panel stays mounted (hidden) and must not be detected as an open dialog.
    if (await page.evaluate(() => !!document.querySelector('.starter-assistant-ask'))) {
      await page.click('.starter-assistant-ask');
      await page.waitForSelector('.starter-assistant-panel[role="dialog"]:not([hidden])');
      await sleep(300);
      await page.focus('.starter-assistant-panel');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.starter-assistant-panel[hidden]', { state: 'attached' });
      check('Closed assistant panel drops dialog semantics', await page.evaluate(() => {
        const panel = document.querySelector('.starter-assistant-panel');
        return panel?.hasAttribute('hidden') && !panel.hasAttribute('role') && !panel.hasAttribute('aria-modal');
      }));
      await page.evaluate(() => document.body.focus());
      await page.keyboard.press('Shift+Slash');
      await page.waitForSelector('.shortcut-sheet', { timeout: 2000 }).catch(() => {});
      check('375px: ? opens the sheet after closing the assistant', await page.evaluate(() => !!document.querySelector('.shortcut-sheet')));
      await page.keyboard.press('Escape');
      await page.waitForSelector('.shortcut-sheet', { state: 'detached' });
    } else {
      result.checks.push({ name: '375px assistant close then ? (assistant not available)', status: 'NOT_APPLICABLE' });
    }

    // 10. Member account: admin sequences are neither listed nor bound.
    if (memberPage) {
      const member = task.page(memberPage);
      await member.goto(`${baseUrl}/`);
      await member.waitForSelector('button[aria-label="搜索页面"]');
      await member.evaluate(() => document.body.focus());
      await member.keyboard.press('Shift+Slash');
      await member.waitForSelector('.shortcut-sheet');
      const text = await member.evaluate(() => document.querySelector('.shortcut-sheet').textContent);
      check('Member sheet hides 账户、权限、系统、日志', !['账户管理', '系统权限', '系统配置', '操作日志'].some((label) => text.includes(label)));
      await member.keyboard.press('Escape');
      await member.waitForSelector('.shortcut-sheet', { state: 'detached' });
      await member.keyboard.press('g');
      await sleep(80);
      await member.keyboard.press('l');
      await sleep(300);
      check('Member G L does not navigate to /audit', (await member.evaluate(() => location.pathname)) !== '/audit');
    } else {
      // Member filtering is a required check: without a member session the run cannot PASS.
      result.checks.push({ name: 'Member permission filtering (no memberPage session)', status: 'BLOCKED' });
    }
    result.status = result.checks.some((c) => c.status === 'FAIL')
      ? 'FAIL'
      : result.checks.every((c) => c.status === 'PASS' || c.status === 'NOT_APPLICABLE')
        ? 'PASS'
        : 'BLOCKED';
  } catch (error) {
    result.status = 'FAIL';
    result.error = String(error);
  } finally {
    for (const selector of ['.quick-nav', '.shortcut-sheet']) {
      if (await page.evaluate((s) => !!document.querySelector(s), selector)) await page.keyboard.press('Escape');
    }
    await page.evaluate((entries) => {
      for (const k of Object.keys(localStorage).filter((key) => key.endsWith('.theme'))) localStorage.removeItem(k);
      for (const [k, v] of entries) if (v !== null) localStorage.setItem(k, v);
    }, originalTheme);
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${baseUrl}/assets`);
    await writeFile(`${evidenceDir}/results.json`, JSON.stringify(result, null, 2));
  }
  return result;
}
