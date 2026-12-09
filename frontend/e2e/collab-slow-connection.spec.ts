// 2026-12-08: when the live-editing connection is slow to come up (a busy machine, a restarted server, a poor network), a click on a data module
// must still be answered at once and the module must open within the live join's limit (15 s), the classic way if the live document is not
// there in time. Found in a full browser-suite run: the WebSocket handshake took 24.9 s in Edge, the click showed nothing and the module had not
// opened after 30 s (the join's timer started only after reading the page's kept changes).

import { test, expect } from '@playwright/test';
import { adminApi, newPerson } from './support/session';

test('a click on a data module says "Opening" at once, and the module opens although the live connection is still coming up', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await adminApi(baseURL);
  const author = await newPerson(admin, browser, baseURL, 'slowws', 'Slow Socket');
  const pid = (await (await author.api.post('/api/projects/sample', { data: {} })).json()).project.id as string;
  const file = (await (await author.api.get(`/api/projects/${pid}/dms`)).json()).dms[0].file as string;
  const ctx = await browser.newContext({ storageState: await author.api.storageState(), baseURL });
  try {
    // every handshake is held for 40 s (longer than the join may wait), then passed through to the real server
    await ctx.routeWebSocket(/\/ws(\?|$)/, async (ws) => { await new Promise((r) => setTimeout(r, 40_000)); ws.connectToServer(); });
    const page = await ctx.newPage();
    await page.goto(`/projects/${pid}/editor`);
    await expect(page.getByTestId('studio-host')).toBeVisible({ timeout: 60_000 });
    const row = page.getByTestId('dm-list').locator(`[data-file="${file}"]`);
    const t0 = Date.now();
    await row.click();
    await expect(row.getByTestId('dm-row-opening')).toBeVisible({ timeout: 2_000 });
    await expect(row).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.design-page:visible')).toBeVisible({ timeout: 20_000 });
    expect(Date.now() - t0, 'opened within the join limit and a little').toBeLessThan(20_000);
    await expect(row.getByTestId('dm-row-opening')).toBeHidden();
    await expect(row).not.toHaveAttribute('aria-busy', 'true');
  } finally { await ctx.close(); await admin.dispose(); }
});
