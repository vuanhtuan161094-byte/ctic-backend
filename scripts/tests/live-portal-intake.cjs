// Only called by Jest with a disposable tenant. Keep credentials out of command lines and logs.
const { createRequire } = require('node:module');
const { readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

let step = 'start';
async function run() {
  if (process.env.GITHUB_ACTIONS !== 'true') throw new Error();
  const { chromium, expect } = createRequire(join(process.env.CMP_BROWSER_FRONTEND, 'e2e/package.json'))('@playwright/test');
  const { session, code } = JSON.parse(readFileSync(0, 'utf8'));
  const output = join(process.env.RUNNER_TEMP, 'comparison');
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
    page.setDefaultTimeout(10000);
    await page.addInitScript(value => {
      if (location.origin === 'http://127.0.0.1:5173') sessionStorage.setItem('ctic_cmp_session', JSON.stringify(value));
    }, session);
    step = 'open';
    await page.goto('http://127.0.0.1:5173/portal/applications');
    const filter = page.locator('.r1-record-tools input.ant-input');
    await filter.fill(code);
    const button = name => page.getByRole('button', { name });
    step = 'declare';
    await button('Sửa').click();
    await page.locator('#declaration_accepted').check();
    step = 'save';
    const saved = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().includes('/me/applications/'));
    await button('Lưu bản nháp').click();
    expect((await saved).status()).toBe(200);
    step = 'submit';
    await filter.fill(code);
    await button('Gửi đơn').click();
    const submitted = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/submit'));
    await page.locator('.ant-modal-confirm .ant-btn-primary').click();
    expect((await submitted).status()).toBe(201);
    step = 'verify';
    await page.reload();
    await filter.fill(code);
    await button('Xem chi tiết').click();
    const detail = page.locator('.r1-case:visible');
    await expect(detail).toContainText('SYN · Warehouse');
    await expect(detail).toContainText(code);
    await expect(button('Sửa')).toHaveCount(0);
    await expect(button('Gửi đơn')).toHaveCount(0);
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: join(output, 'portal-' + width + '.png'), animations: 'disabled' });
    }
  } finally { await browser.close(); }
}
run().catch(() => { console.error('Browser check failed at portal ' + step); process.exitCode = 1; });
