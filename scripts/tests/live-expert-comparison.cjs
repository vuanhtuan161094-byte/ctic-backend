// Runs only inside the disposable Operational Readiness job, while Jest owns the SQL fixtures.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  const frontend = process.env.CMP_BROWSER_FRONTEND;
  const { chromium } = createRequire(join(frontend, 'e2e/package.json'))('@playwright/test');
  const session = JSON.parse(readFileSync(0, 'utf8'));
  const output = join(process.env.RUNNER_TEMP, 'comparison');
  mkdirSync(output, { mode: 0o700 });
  const browser = await chromium.launch();
  try {
    for (const [width, height] of [[1366, 768], [1440, 900], [820, 1180], [390, 844]]) {
      const touch = width < 1200;
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, locale: 'vi-VN' });
      page.setDefaultTimeout(12000);
      await page.addInitScript(value => {
        if (location.origin === 'http://127.0.0.1:5173') sessionStorage.setItem('ctic_cmp_session', JSON.stringify(value));
      }, session);
      await page.goto('http://127.0.0.1:5173/resources/experts');
      await page.getByRole('button', { name: /Đối chiếu chuyên gia/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Đối chiếu chuyên gia theo kế hoạch' });
      const field = dialog.getByRole('combobox', { name: 'Kế hoạch đối chiếu chuyên gia' });
      await field.click();
      const response = page.waitForResponse(r => new URL(r.url()).pathname === '/experts/recommendations' && r.request().method() === 'GET');
      await page.getByRole('option', { name: /P4C-PLAN-A/ }).click();
      const result = await response;
      assert.equal(result.status(), 200);
      const data = await result.json();
      assert.equal(data.plan.plan_code, 'P4C-PLAN-A');
      const expert = data.recommendations.find(row => row.expert.employee_code === 'P4C-EXPERT');
      assert.ok(expert);
      const row = dialog.locator(touch ? '.cmp-responsive-card' : 'tr[data-row-key]').filter({ hasText: 'Phase 4C Lead Auditor' });
      await row.getByText(expert.eligible ? 'Có thể phân công' : 'Không thể phân công', { exact: true }).waitFor();
      assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth));
      await dialog.screenshot({ path: join(output, 'admin-vi-' + width + '.png'), animations: 'disabled' });
      if (touch) await field.tap();
      else await field.click();
      await page.getByRole('option', { name: /P4C-PLAN-B/ }).waitFor();
      await field.press('Escape');
      await row.waitFor();
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
