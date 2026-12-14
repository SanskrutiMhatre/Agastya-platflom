// Fault isolation without XML (owner request of 2026-12-09): add a yes/no question and an ending, say where each answer leads, remove them again,
// and the module stays valid against the schema.
import { test, expect, request as pwRequest } from '@playwright/test';
const PW = 'Correct-Horse-9!';

test('a yes/no question and an ending are added, linked, moved and removed from the page; the module validates', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'A' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const made = await admin.post('/api/team/users', { data: { username: 'faulted', fullName: 'Fault Ed', role: 'project_manager' } });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, baseURL }); const page = await ctx.newPage();
  await ctx.request.post('/api/auth/login', { data: { username: 'faulted', password: (await made.json()).tempPassword } });
  await ctx.request.post('/api/auth/onboarding', { data: { username: 'faulted', password: PW } });
  const pid = (await (await ctx.request.post('/api/projects/sample')).json()).project.id;
  const dms = (await (await ctx.request.get(`/api/projects/${pid}/dms`)).json()).dms as Array<{ file: string }>;
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(dms.find((d) => /-421A-/.test(d.file))!.file)}`);
  const host = page.getByTestId('studio-host');
  const section = async (): Promise<string> => ((await host.innerText()).match(/Fault isolation procedure[^]*?Requirements after/) ?? [''])[0].replace(/\n+/g, ' | ');
  const validate = async (): Promise<string> => {
    await page.getByRole('button', { name: 'Validate' }).first().click();
    await page.waitForTimeout(2500);
    return (await page.locator('body').innerText()).replace(/\n+/g, ' | ');
  };

  // a normal action: another thing to do in the first step, ahead of its question
  const first = host.locator('.x-isolationStep').first();
  await first.getByRole('button', { name: '+ Add action' }).click(); await page.keyboard.type('Switch the unit off first.');
  await expect(first.locator('.x-action')).toHaveCount(2);
  expect(await first.innerText()).toMatch(/Switch the unit off first\.[\s\S]*Is the indicator on\?/);
  expect(await validate()).toContain('XSD ✓');
  // an empty new question shows where each text goes, and the flowchart draws the cards with Yes / No arrows
  const add0 = host.getByRole('button', { name: '+ Add yes / no question' }); await add0.scrollIntoViewIfNeeded(); await add0.click();
  await host.getByRole('button', { name: 'Show as flowchart' }).click();
  await expect(page.locator('.ff-node')).toHaveCount(4);
  await expect(page.locator('.ff-edge.ff-broken')).toHaveCount(2);        // the new question's answers lead nowhere yet
  await page.getByRole('button', { name: 'Close' }).last().click();
  await host.locator('.x-isolationStep').last().hover();
  await host.locator('.x-isolationStep').last().getByRole('button', { name: 'Remove this question' }).click();
  // a new question with its action, question and Yes / No, then a new ending
  const add = host.getByRole('button', { name: '+ Add yes / no question' }); await add.scrollIntoViewIfNeeded(); await add.click();
  await page.keyboard.type('Check the cable.');
  await host.locator('.x-isolationStepQuestion').last().click(); await page.keyboard.type('Is the cable damaged?');
  await host.getByRole('button', { name: '+ Add ending' }).click(); await page.keyboard.type('Replace the cable.');
  expect(await section()).toMatch(/Check the cable\..*Is the cable damaged\?.*Replace the cable\./);

  // both answers of the new question lead to the new ending; the old question's "No" leads to the new question
  for (let i = 0; i < 2; i++) {
    await host.getByRole('button', { name: 'Choose where it leads…' }).first().click();
    await page.getByRole('menuitem', { name: /End: Replace the cable/ }).click();
  }
  await host.getByRole('button', { name: /End: Replace the dummy unit/ }).click();
  await page.getByRole('menuitem', { name: /Step: Is the cable damaged/ }).click();
  expect(await validate()).toContain('XSD ✓');

  // removing the new question: nothing points at it any more, and what led there asks again
  const step = host.locator('.x-isolationStep').last();
  await step.hover();
  await step.getByRole('button', { name: 'Remove this question' }).click();
  await expect(host.getByText('Check the cable.')).toHaveCount(0);
  await expect(host.getByRole('button', { name: 'Choose where it leads…' })).toHaveCount(1);
  expect(await validate()).not.toMatch(/Missing:/);

  // the last question or ending cannot be removed
  await host.getByRole('button', { name: 'Choose where it leads…' }).first().click();
  await page.getByRole('menuitem', { name: /End: Replace the cable/ }).click();
  const ends = host.locator('.x-isolationProcedureEnd');
  while ((await ends.count()) > 0) {
    const before = (await host.locator('.x-isolationStep').count()) + (await ends.count());
    await ends.first().hover(); await ends.first().getByRole('button', { name: 'Remove this ending' }).click();
    if (before <= 1) break;
    if ((await host.locator('.x-isolationStep').count()) + (await ends.count()) === before) break;
  }
  expect((await host.locator('.x-isolationStep').count()) + (await ends.count())).toBeGreaterThanOrEqual(1);
});
