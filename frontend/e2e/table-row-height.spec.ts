// An S1000D table's row height is set by dragging the row's bottom edge in the Studio: it survives save and reload, the module still
// validates, and a double-click on the edge goes back to automatic height.
import { test, expect, request as pwRequest } from '@playwright/test';
const PW = 'Correct-Horse-9!';

test('dragging a row edge sets the row height, which is saved; double-click removes it', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'A' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `rows${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Row Ed', role: 'project_manager' } });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, baseURL });
  const page = await ctx.newPage();
  await ctx.request.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } });
  await ctx.request.post('/api/auth/onboarding', { data: { username: who, password: PW } });
  const pid = (await (await ctx.request.post('/api/projects/sample')).json()).project.id;
  const dms = (await (await ctx.request.get(`/api/projects/${pid}/dms`)).json()).dms as Array<{ file: string }>;

  const rows = page.getByTestId('studio-host').locator('table.x-tgroup tr');
  let found = '';
  for (const d of dms) {
    await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(d.file)}`);
    await page.getByTestId('studio-host').locator('.x').first().waitFor();
    if (await rows.count()) { found = d.file; break; }
  }
  expect(found, 'a sample module with a table').not.toBe('');

  const row = rows.first();
  const handle = row.locator('.x-row-resize').first();
  await row.scrollIntoViewIfNeeded();
  const height = async () => (await row.boundingBox())?.height ?? 0;
  const before = await height();
  const at = (await handle.boundingBox())!;
  await page.mouse.move(at.x + at.width / 3, at.y + at.height / 2);
  await page.mouse.down(); await page.mouse.move(at.x + at.width / 3, at.y + 60, { steps: 5 }); await page.mouse.up();
  await expect.poll(height).toBeGreaterThan(before + 40);

  await page.keyboard.press('Control+s');
  await page.waitForTimeout(2500);
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(found)}`);
  await row.waitFor();
  await expect.poll(height).toBeGreaterThan(before + 40);
  await page.getByRole('button', { name: 'Validate' }).first().click();
  await expect(page.locator('body')).toContainText('XSD ✓');

  await row.scrollIntoViewIfNeeded();
  await row.locator('.x-row-resize').first().dblclick();
  await expect.poll(height).toBeLessThan(before + 5);
  expect(await height()).toBeGreaterThan(0);
});
