// Runs only inside the disposable Operational Readiness job, while Jest owns the SQL fixtures.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

let stage = 'launch';
let activePage;
let renderError = '';
const apiStatus = new Map();

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  const frontend = process.env.CMP_BROWSER_FRONTEND;
  const { chromium } = createRequire(join(frontend, 'e2e/package.json'))('@playwright/test');
  const session = JSON.parse(readFileSync(0, 'utf8'));
  const output = join(process.env.RUNNER_TEMP, 'comparison');
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch();
  try {
    for (const [width, height] of [[1366, 768], [1440, 900], [820, 1180], [390, 844]]) {
      const touch = width < 1200;
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, locale: 'vi-VN' });
      activePage = page;
      page.on('pageerror', error => {
        const property = error.message.match(/reading '([A-Za-z0-9_]+)'/)?.[1];
        renderError = error.name + (property ? ' reading ' + property : '');
      });
      page.setDefaultTimeout(12000);
      await page.addInitScript(value => {
        if (location.origin === 'http://127.0.0.1:5173') sessionStorage.setItem('ctic_cmp_session', JSON.stringify(value));
      }, session);
      stage = 'open workspace ' + width;
      page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (['/me/global-search', '/certification-applications', '/auth/me', '/audit-plans', '/experts/recommendations', '/experts'].includes(path)) {
          apiStatus.set(path, response.status());
        }
      });
      await page.goto('http://127.0.0.1:5173/resources/experts');
      const [plans] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === '/audit-plans' && r.request().method() === 'GET'),
        page.getByRole('button', { name: /Đối chiếu chuyên gia/ }).click(),
      ]);
      stage = 'check plan list ' + width;
      const options = await plans.json();
      for (const code of ['P4C-PLAN-A', 'P4C-PLAN-B']) {
        assert.ok(options.some(option => option.plan_code === code));
      }
      const dialog = page.getByRole('dialog').filter({ has: page.locator('.recommendation-filter-grid') });
      const field = dialog.locator('.recommendation-filter-grid input[role="combobox"][aria-label="Kế hoạch đối chiếu chuyên gia"]');
      stage = 'locate plan field ' + width;
      await field.waitFor();
      stage = 'focus plan ' + width;
      await field.click();
      stage = 'search plan ' + width;
      await field.fill('P4C-PLAN-A');
      stage = 'match plan option ' + width;
      await dialog.locator('.ant-select-item-option').filter({ hasText: 'P4C-PLAN-A' }).waitFor();
      stage = 'submit plan ' + width;
      const [result] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === '/experts/recommendations' && r.request().method() === 'GET'),
        field.press('Enter'),
      ]);
      stage = 'validate API ' + width;
      assert.equal(result.status(), 200);
      const data = await result.json();
      assert.equal(data.plan.plan_code, 'P4C-PLAN-A');
      const expert = data.recommendations.find(row => row.expert.employee_code === 'P4C-EXPERT');
      assert.ok(expert);
      if (!data.required_scopes.length) {
        assert.equal(expert.eligible, false);
        assert.equal(expert.score_components.missing_coverage_contribution, 0);
        assert.ok(['NOT_CONFIGURED', 'NEEDS_APPROVAL'].includes(data.scope_status));
        assert.doesNotMatch(await dialog.innerText(), /0\/0|Có thể phân công/);
      }
      stage = 'read candidate ' + width;
      const row = dialog.locator(touch ? '.cmp-responsive-card' : 'tr[data-row-key]').filter({ hasText: 'Phase 4C Lead Auditor' });
      await row.getByText(/ISO 9001:2015 · Trưởng đoàn/).waitFor();
      await row.getByText(expert.eligible ? 'Có thể phân công' : 'Không thể phân công', { exact: true }).waitFor();
      if (!data.required_scopes.length || (data.scope_status && data.scope_status !== 'APPROVED')) {
        await dialog.locator('.comparison-scope-gate').waitFor();
        await row.getByText('Phạm vi chưa được duyệt', { exact: true }).waitFor();
        assert.equal(await dialog.getByRole('button', { name: 'Mở phân công', exact: true }).isEnabled(), true);
      }
      stage = 'close plan dropdown ' + width;
      await dialog.locator('.ant-select-dropdown:visible').first().waitFor({ state: 'hidden' });
      assert.equal(await field.getAttribute('aria-expanded'), 'false');
      const geometry = await dialog.evaluate(async element => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { content: element.scrollWidth, available: element.clientWidth };
      });
      stage = 'check comparison layout ' + width + ' ' + JSON.stringify(geometry);
      assert.ok(geometry.content <= geometry.available);
      stage = 'capture ' + width;
      await dialog.screenshot({ path: join(output, 'admin-vi-' + width + '.png'), animations: 'disabled' });
      stage = 'reopen ' + width;
      if (touch) await field.tap();
      else await field.click();
      await dialog.locator('.ant-select-item-option').filter({ hasText: 'P4C-PLAN-B' }).waitFor();
      await field.press('Escape');
      await row.waitFor();
      stage = 'open application search ' + width;
      await page.goto('http://127.0.0.1:5173/applications');
      await page.locator('.global-search-trigger').click();
      await page.locator('.global-search-category-select').selectOption('application');
      const [search] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === '/me/global-search' && r.request().method() === 'GET'),
        page.getByRole('textbox', { name: 'Từ khóa tìm kiếm' }).fill('P4C-APP-A'),
      ]);
      stage = 'verify authorized application ' + width;
      assert.equal(search.status(), 200);
      const records = await search.json();
      assert.equal(records.pagination.total, 1);
      assert.equal(records.items[0].title, 'P4C-APP-A');
      await page.locator('.global-search-result-row').getByRole('button').click();
      stage = 'verify application detail ' + width;
      const form = page.locator('.record-workspace');
      await form.getByRole('heading', { name: 'P4C-APP-A', exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const bounds = await form.locator('footer button').last().boundingBox();
      assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height && bounds.x + bounds.width <= width);
      assert.equal(await form.locator('input:disabled').count(), 0);
      assert.equal(apiStatus.get('/certification-applications'), 200);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      const siteAlert = form.locator('.record-site-discrepancy:visible');
      await siteAlert.waitFor();
      await form.locator('.record-grid > div').filter({hasText:'Số địa điểm trên hồ sơ'}).locator('dd').getByText('1',{exact:true}).waitFor();
      await form.locator('.record-grid > div').filter({hasText:'Số bản ghi địa điểm'}).locator('dd').getByText('0',{exact:true}).waitFor();
      await page.screenshot({ path: join(output, 'admin-vi-application-' + width + '.png'), animations: 'disabled' });
      stage = 'verify active application sites tab ' + width;
      await form.getByRole('tab',{name:'Địa điểm (0)',exact:true}).click();
      const sitesPanel = form.getByRole('tabpanel',{name:'Địa điểm (0)',exact:true});
      await sitesPanel.locator('.record-site-discrepancy').waitFor();
      await sitesPanel.getByText('Chưa có dữ liệu',{exact:true}).waitFor();
      await page.screenshot({ path: join(output, 'admin-vi-application-sites-' + width + '.png'), animations: 'disabled' });
      await page.close();
    }
  } catch (error) {
    if (activePage && !activePage.isClosed()) {
      const details = await activePage.evaluate(() => ({
        dialogs: document.querySelectorAll('[role="dialog"]').length,
        fields: document.querySelectorAll('.recommendation-filter-grid input').length,
        disabled: document.querySelectorAll('.recommendation-filter-grid input:disabled').length,
        options: document.querySelectorAll('.ant-select-item-option').length,
        login: Boolean(document.querySelector('input[type="password"]')),
      }));
      stage += ' ' + renderError + ' ' + JSON.stringify(details);
    }
    throw error;
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error('Browser check failed at ' + stage + ' ' + error.name + ' ' + JSON.stringify([...apiStatus]));
  process.exitCode = 1;
});
