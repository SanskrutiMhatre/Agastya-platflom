// The two JSG editors in a real browser, against the real server: an author creates a User Handbook and an Illustrated Spare Parts List, edits each, saves, reloads (the work is
// still there), and the server builds the PDF with the JSG engine. Nothing is mocked: the editors, the picture chooser, the save, the schema check and the FOP render are all the real ones.
// Phase 3 / Phase 8: the editor opens the document live (co-editing): every change reaches the server as it is typed ("Saved", never
// "Unsaved"), auto-save is not needed (its box is off and disabled), Save writes the file through the room. The classic save-by-version
// editor is the fallback when the room cannot be joined (C24): one test opens it on a page whose joins are answered DISABLED (support/live.ts).

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classicOnly } from './support/live';

const PW = 'Correct-Horse-9!';
const SHOTS = path.join('test-results', 'jsg-shots');
const ART = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'schemas', 'jsg', 'engine', 'assets', 'firstaid-1.png');
let page: Page; let api: APIRequestContext; let uhb = ''; let ispl = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `jsg${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Jsg Author', role: 'author' } });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  for (const [name, type] of [['E2E JSG UHB', 'uhb'], ['E2E JSG ISPL', 'ispl']] as const) {
    const p = await api.post('/api/projects', { data: { name, format: 'jsg', domain: 'land', manualType: type } });
    expect(p.status()).toBe(201);
    if (type === 'uhb') uhb = (await p.json()).project.id; else ispl = (await p.json()).project.id;
  }
  await admin.dispose();
});
test.afterAll(async () => { await page.context().close(); });

const doc = async (id: string) => (await (await api.get(`/api/projects/${id}/jsg`)).json());
const state = () => page.getByTestId('jsg-state');

test('the New project wizard offers JSG with both types ready', async () => {
  const jsg = (await (await api.get('/api/formats')).json()).formats.find((f: any) => f.id === 'jsg');
  expect(jsg.ready).toBe(true);
  expect(jsg.domains[0].manualTypes.map((t: any) => [t.id, t.ready])).toEqual([['uhb', true], ['ispl', true]]);
});

// ── User Handbook ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('UHB: opens the JSG editor (not the Studio, not the JSS editor) with the stencil outline and numbering', async () => {
  await page.goto(`/projects/${uhb}/editor`);
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.jsg-chapter .jsg-num').first()).toHaveText('CHAPTER 1');
  await expect(page.locator('.jsg-sectionh .jsg-num').first()).toHaveText('SECTION 1');
  await expect(page.locator('.jsg-clause .n').first()).toHaveText('1.1');
  await expect(page.locator('.jsg-chapter')).toHaveCount(5);
  await expect(page.getByTestId('studio-host')).toHaveCount(0);
  await expect(page.getByTestId('jss-paper')).toHaveCount(0);
  await expect(state()).toHaveText(/^Saved/, { timeout: 20_000 });                    // live: the server has every change
  await expect(page.getByTestId('jsg-autosave')).toBeDisabled();                       // live: every change is sent, auto-save is not needed
  await page.screenshot({ path: path.join(SHOTS, 'uhb-1-open.png') });
});

test('UHB: edit a paragraph, a heading, a table and a list; Ctrl+S saves valid JSG XML', async () => {
  await expect(page.locator('.jsg-card h3')).toHaveText(['Cover and ancillary pages']);   // the cover and front pages live in the Ancillary pages dashboard
  const p = page.locator('.jsg-p').first(); await p.click(); await page.keyboard.type('This handbook describes the Modular Bridge.');
  await page.getByRole('tab', { name: 'Insert', exact: true }).click();                      // the toolbar is in tabs: Write, Insert, Table, Arrange, Document
  await page.locator('[data-cmd="heading"]').click();
  await page.locator('[data-cmd="table"]').click();
  await page.locator('[data-cmd="list"]').click(); await page.getByRole('menuitem', { name: /\(a\) \(b\) \(c\) lettered/ }).click();
  await expect(state()).toHaveText(/^(Saved|Syncing)/);                                 // live: sent as it is typed
  await expect(state()).not.toContainText('Unsaved');
  await page.keyboard.press('Control+s');
  await expect(state()).toContainText('Saved', { timeout: 15_000 });
  const d = await doc(uhb);
  expect(d.xml).toContain('This handbook describes the Modular Bridge.');
  expect(d.xml).toMatch(/<table [^>]*title=/); expect(d.xml).toContain('type="alpha"');
  expect(d.report.errors).toBe(0);
});

test('UHB: reload - the saved work is there; the PDF is built by the JSG engine', async () => {
  await page.reload();
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('jsg-sheet')).toContainText('This handbook describes the Modular Bridge.');
  await page.getByTestId('jsg-generate').click();
  await expect(page.getByTestId('jsg-note')).toContainText('Built in', { timeout: 120_000 });
  const pdf = await api.get(`/api/projects/${uhb}/jsg/pdf`);
  expect(pdf.ok()).toBeTruthy(); expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await page.screenshot({ path: path.join(SHOTS, 'uhb-2-built.png') });
});

test('UHB (classic): the fallback editor saves by version: all saved on opening, unsaved after an edit, auto-save on, Ctrl+S saves', async () => {
  const c = await page.context().newPage(); c.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); }); await classicOnly(c);
  try {
    await c.goto(`/projects/${uhb}/editor`); await expect(c.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
    await expect(c.getByTestId('jsg-state')).toContainText('All changes saved', { timeout: 20_000 });
    await expect(c.getByTestId('jsg-autosave')).toBeEnabled(); await expect(c.getByTestId('jsg-autosave')).toBeChecked();
    await c.locator('.jsg-p').first().click(); await c.keyboard.press('End'); await c.keyboard.type(' CLASSICJSG');
    await expect(c.getByTestId('jsg-state')).toContainText('Unsaved');
    await c.keyboard.press('Control+s');
    await expect(c.getByTestId('jsg-state')).toContainText('Saved', { timeout: 15_000 });
    expect((await doc(uhb)).xml).toContain('CLASSICJSG');
  } finally { await c.close(); }
});

test('UHB: a problem is shown, not hidden - a draft that breaks the schema is saved and a PDF is refused', async () => {
  const d = await doc(uhb);
  const res = await api.put(`/api/projects/${uhb}/jsg`, { data: { xml: d.xml.replace('<meta>', '<meta><bogus/>'), baseHash: d.hash } });
  expect(res.ok()).toBeTruthy(); expect((await res.json()).report.errors).toBeGreaterThan(0);
  expect((await api.post(`/api/projects/${uhb}/jsg/build`)).status()).toBe(422);
  await api.put(`/api/projects/${uhb}/jsg`, { data: { xml: d.xml, baseHash: (await (await api.get(`/api/projects/${uhb}/jsg`)).json()).hash } });
});

// ── Illustrated Spare Parts List ─────────────────────────────────────────────────────────────────────────────────────────────

test('ISPL: opens the ISPL editor with the stencil preface, the tables and the first plate', async () => {
  await page.goto(`/projects/${ispl}/editor`);
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('jsg-sheet').getByRole('heading', { name: 'Plates' })).toBeVisible();
  await expect(page.locator('.jsg-card h3')).toHaveText(['Cover and ancillary pages']);     // the cover and the front pages live in the Ancillary pages dashboard
  await expect(page.locator('.jsg-plate')).toHaveCount(1);
  await expect(page.locator('.jsg-plate header input.ref')).toHaveValue('I');
  await expect(page.getByTestId('studio-host')).toHaveCount(0);
  await page.screenshot({ path: path.join(SHOTS, 'ispl-1-open.png') });
});

test('ISPL: add a plate with a picture and parts, paste rows; Ctrl+S saves valid JSG XML', async () => {
  // a sub-plate of the selected plate, with a picture uploaded through the chooser
  await page.locator('.jsg-plate').first().locator('header input.ref').click();
  await page.locator('[data-cmd="subplate"]').click();                              // the ribbon: Plates tab
  const plate = page.locator('.jsg-plate').nth(1);
  await expect(plate.locator('header input.ref')).toHaveValue('I-A');
  await plate.locator('header input.ttl').fill('Bridging System');
  await plate.getByLabel('"for 1 set" column').check();
  await plate.getByRole('button', { name: '+ picture' }).click();
  await page.locator('dialog input[type=file]').setInputFiles(ART);
  await expect(plate.locator('.jsg-view .pic img')).toHaveCount(1, { timeout: 20_000 });
  const tableCmd = async (cmd: string) => { await page.getByRole('tab', { name: 'Table', exact: true }).click(); await page.locator(`[data-cmd="${cmd}"]`).click(); };
  await plate.getByText('No parts yet').click();
  await tableCmd('row+');                                                            // table editing is in the toolbar only
  await plate.locator('.jsg-grid tbody tr, .jsg-grid tr').nth(1).locator('input').nth(4).fill('PONTOON ASSY');
  // WP-35 (GAP-002): the paste box is the application's own dialog, not the browser's prompt
  await tableCmd('paste');
  const paste = page.getByRole('dialog', { name: 'Paste parts' });
  await expect(paste).toContainText('Paste rows copied from a spreadsheet (tab-separated, one part per line).');
  await paste.getByTestId('app-dialog-input').fill('02\tI-A/2\tP\t14/5420-72-058-7194\tDECK ASSY\t25\t28\tAIF4200000000\t\t205,920\t');
  await paste.getByTestId('app-dialog-confirm').click();
  await expect(paste).toHaveCount(0);
  await expect(plate.locator('.jsg-grid tr')).toHaveCount(3);                                // header + 2 parts
  await page.keyboard.press('Control+s');
  await expect(state()).toContainText('Saved', { timeout: 15_000 });
  const d = await doc(ispl);
  expect(d.report.errors).toBe(0);
  expect(d.xml).toMatch(/<plate [^>]*ref="I-A"[^>]*title="Bridging System"[^>]*setColumn="true"/);
  expect(d.xml).toContain('designation="PONTOON ASSY"'); expect(d.xml).toContain('designation="DECK ASSY"');
  expect((d.xml.match(/<graphic /g) || []).length).toBe(1);
});

test('ISPL: the stencil-style page preview beside the grid shows the selected plate and follows every edit', async () => {
  const pv = page.getByTestId('jsg-preview');
  await expect(pv).toBeVisible();
  await expect(pv.locator('.jsg-pv-page').first()).toBeVisible();
  const plate = page.locator('.jsg-plate').nth(1);
  await plate.locator('header input.ttl').click();                                  // select plate I-A
  await expect(pv).toContainText('PLATE – I-A BRIDGING SYSTEM');
  await expect(pv).toContainText('PONTOON ASSY');
  await expect(pv.locator('.jsg-pv-page[data-kind="table"] th')).toHaveCount(11);   // the plate has the "for 1 set" column
  await expect(pv.locator('.jsg-pv-page[data-kind="picture"] img')).toHaveCount(1);
  await plate.locator('.jsg-grid tr').nth(1).locator('input').nth(4).fill('EDITED IN THE GRID');
  await expect(pv).toContainText('EDITED IN THE GRID');                              // the preview follows the grid
  await plate.locator('.jsg-grid tr').nth(1).locator('input').nth(4).fill('PONTOON ASSY');
  await page.locator('.jsg-plate').first().locator('header input.ttl').click();       // select plate I: its divider page and the index of sub-plates
  await expect(pv).toContainText('GENERAL ASSY OF EQUIPMENT NAME');
  await expect(pv.locator('.jsg-pv-page[data-kind="divider"]')).toHaveCount(1);
  await expect(pv.locator('.jsg-pv-page[data-kind="picture"]').first()).toContainText('Bridging System');
  await page.getByTestId('jsg-preview-toggle').click(); await expect(pv).toBeHidden();
  await page.getByTestId('jsg-preview-toggle').click(); await expect(pv).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'ispl-3-preview.png') });
  await page.keyboard.press('Control+s'); await expect(state()).toContainText('Saved', { timeout: 15_000 });
});

test('ISPL: reload - the plate, the picture and the parts are still there; the PDF is built by the JSG engine', async () => {
  await page.reload();
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.jsg-plate')).toHaveCount(2);
  await expect(page.locator('.jsg-plate').nth(1).locator('.jsg-view .pic img')).toHaveCount(1);
  await expect(page.locator('.jsg-plate').nth(1).locator('.jsg-grid tr').nth(2).locator('input').nth(4)).toHaveValue('DECK ASSY');
  await page.getByTestId('jsg-generate').click();
  await expect(page.getByTestId('jsg-note')).toContainText('Built in', { timeout: 120_000 });
  const pdf = await api.get(`/api/projects/${ispl}/jsg/pdf`);
  expect(pdf.ok()).toBeTruthy(); expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await page.screenshot({ path: path.join(SHOTS, 'ispl-2-built.png') });
});

test('JSG sample and ancillary pages: create the sample from the button, tick pages off, edit a page, save; the document follows and the editor finds and undoes', async () => {
  test.setTimeout(120_000);                                                           // the sample is a 47,000-word handbook with 244 figures: opening it takes a while
  const t0 = Date.now(); const lap = (what: string) => console.log(`[sample] ${what}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.goto('/projects');
  await page.getByTestId('samples-menu').click();                                       // WP-35 (UX-014): the samples sit behind one button
  await page.getByTestId('create-jsg-sample').first().click();
  await expect(page).toHaveURL(/\/projects\/[^/]+(\/editor)?$/, { timeout: 60_000 });
  const pid = page.url().split('/projects/')[1].split('/')[0]; const U = `/api/projects/${pid}`;
  // the rail has the page, and the Explore and Publication pages that show the document's codes
  await expect(page.getByRole('link', { name: 'Explore' })).toBeVisible(); await expect(page.getByRole('link', { name: 'Publication' })).toBeVisible();
  lap('sample created');
  await page.getByRole('link', { name: 'Ancillary pages' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${pid}/ancillary`));
  const rows = page.getByTestId('jsg-anc-row'); await expect(rows).toHaveCount(16);
  await expect(page.locator('[data-page="cover"] [data-testid="jsg-anc-print"]')).toBeDisabled();
  await expect(page.locator('[data-page="certificate"] [data-testid="jsg-anc-print"]')).toBeChecked();      // the sample is a filled handbook
  // switch two pages off and edit the warning page
  await page.locator('[data-page="demolition"] [data-testid="jsg-anc-print"]').uncheck();
  await page.locator('[data-page="listOfTables"] [data-testid="jsg-anc-print"]').uncheck();
  await expect(page.getByTestId('jsg-anc-save')).toBeEnabled();
  await page.locator('[data-page="warning"] .v2-anc-name').click();
  const first = page.getByTestId('jsg-anc-lines').getByRole('textbox').first();
  await expect(first).toContainText(/SWITCH OFF/i); await first.fill('E2E warning: keep clear of the launcher.');
  await page.getByTestId('jsg-anc-save').click();
  await expect(page.getByTestId('jsg-anc-save')).toBeDisabled({ timeout: 15_000 });                    // saved: nothing left to save
  const xml = (await (await api.get(`${U}/jsg`)).json()).xml as string;
  expect(xml).toMatch(/<front omit="[^"]*demolition[^"]*">/); expect(xml).toContain('listOfTables'); expect(xml).toContain('E2E warning: keep clear of the launcher.'); expect(xml).toContain('<demolition>');   // switched off, not deleted
  await page.screenshot({ path: path.join(SHOTS, 'jsg-ancillary.png') });
  // a page that is not in the handbook is added by ticking it
  await page.locator('[data-page="associated"] .v2-anc-name').click();
  await expect(page.getByTestId('jsg-anc-rows').getByRole('textbox').first()).toBeVisible();
  await page.locator('[data-page="associated"] [data-testid="jsg-anc-print"]').uncheck(); await page.locator('[data-page="associated"] [data-testid="jsg-anc-print"]').check();
  await expect(page.locator('[data-page="associated"] [data-testid="jsg-anc-print"]')).toBeChecked();

  // the editor: the real handbook opens, Find counts, Undo takes an edit back
  lap('ancillary done');
  await page.goto(`/projects/${pid}/editor`);
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 60_000 });
  lap('editor open');
  await expect(page.getByTestId('jsg-status')).toContainText('words');
  await page.getByRole('button', { name: /^Find and replace/ }).click();
  await page.getByLabel('Find', { exact: true }).fill('Demo Equipment');
  await expect(page.locator('.jsg-find .cnt')).toHaveText(/^1 of \d+$/);
  lap('found');
  await page.keyboard.press('Escape');
  const para = page.locator('.jsg-p').first(); const before = (await para.textContent()) ?? '';
  await para.click(); await page.keyboard.press('End'); await page.keyboard.type(' EXTRA');
  await expect(para).toContainText('EXTRA'); await page.waitForTimeout(900);
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(para).not.toContainText('EXTRA'); expect(((await para.textContent()) ?? '').trim()).toBe(before.trim());
});

test('ISPL sample and ancillary pages: create the sample, tick pages off, edit the preface and the amendments, save; the editor shows plates and appendices without the front pages', async () => {
  test.setTimeout(120_000);
  await page.goto('/projects');
  await page.getByTestId('samples-menu').click();
  await page.getByTestId('create-jsg-ispl-sample').click();
  await expect(page).toHaveURL(/\/projects\/sample-jsg-illustrated/, { timeout: 60_000 });
  const pid = new URL(page.url()).pathname.split('/')[2];
  await page.getByRole('link', { name: 'Ancillary pages' }).click();
  const rows = page.getByTestId('jsg-anc-row');
  await expect(rows).toHaveCount(7);
  await expect(page.locator('[data-page="cover"] [data-testid="jsg-anc-print"]')).toBeDisabled();
  await expect(page.locator('[data-page="certificate"] [data-testid="jsg-anc-print"]')).toBeChecked();
  await page.locator('[data-page="supplied"] [data-testid="jsg-anc-print"]').uncheck();
  await page.locator('[data-page="preface"] .v2-anc-name').click();
  const first = page.getByLabel('Preface paragraph 1');
  await first.fill('1. EDITED PREFACE LINE.');
  await page.locator('[data-page="amendments"] .v2-anc-name').click();
  await page.getByRole('button', { name: 'Add amendment' }).click();
  await page.getByLabel('Authority, row 1').fill('HQ 123');
  await page.getByTestId('jsg-anc-save').click();
  await expect(page.getByTestId('jsg-anc-save')).toBeDisabled({ timeout: 20_000 });
  const d = await (await api.get(`/api/projects/${pid}/jsg`)).json();
  expect(d.xml).toMatch(/<front omit="[^"]*supplied/); expect(d.xml).toContain('EDITED PREFACE LINE'); expect(d.xml).toContain('authority="HQ 123"'); expect(d.report.errors).toBe(0);
  await page.goto(`/projects/${pid}/editor`);
  await expect(page.getByTestId('jsg-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.jsg-card h3')).toHaveText(['Cover and ancillary pages']);
  await expect(page.locator('.jsg-plate').first()).toBeVisible();
  await expect(page.getByTestId('jsg-status')).toContainText('appendices');
  await expect(page.locator('[id^="jsg-ap-"]')).toHaveCount(7);
});

test('UHB: a warning inside a step, a table reference, dragged cells merged, and a section added from its heading', async () => {
  const made = await api.post('/api/projects', { data: { name: `E2E JSG cells ${Date.now() % 100000}`, format: 'jsg', domain: 'land', manualType: 'uhb' } });
  const id = (await made.json()).project.id;
  await page.goto(`/projects/${id}/editor`);
  const sheet = page.getByTestId('jsg-sheet');
  await expect(sheet).toBeVisible();
  const bar = page.locator('.jsg-bar');
  const cmdTab = async (tab: string, cmd: string) => { await bar.getByRole('tab', { name: tab }).click(); await bar.locator(`[data-cmd="${cmd}"]`).click(); };
  const item = (name: string) => page.locator('.jsg-menu button', { hasText: name }).first();

  await sheet.locator('.jsg-p').first().click();
  await cmdTab('Insert', 'table');
  const table = sheet.locator('table.jsg-table').first();
  await table.locator('[data-r="1"][data-c="0"]').hover();
  await page.mouse.down();
  await table.locator('[data-r="2"][data-c="1"]').hover();
  await page.mouse.up();
  await expect(table.locator('.jsg-cellsel')).toHaveCount(4);
  await cmdTab('Table', 'merge');
  await expect(table.locator('[data-r="1"][data-c="0"]')).toHaveAttribute('colspan', '2');

  await sheet.locator('.jsg-p').first().click();
  await cmdTab('Insert', 'list');
  await item('1. 2. 3.').click();
  await sheet.locator('.jsg-li .b [contenteditable]').first().click();
  await page.keyboard.type('Switch off. See ');
  await cmdTab('Insert', 'xref');
  await item('Table 1').click();
  await cmdTab('Insert', 'notice');
  await item('Warning in this step').click();
  await expect(sheet.locator('.jsg-li .jsg-notice')).toHaveCount(1);
  // the toolbar is a ribbon: the tabs, and what the chosen tab offers under them
  const tabAt = (await bar.getByRole('tab', { name: 'Insert' }).boundingBox())!;
  expect((await bar.locator('[data-cmd="notice"]').boundingBox())!.y).toBeGreaterThanOrEqual(tabAt.y + tabAt.height);
  await sheet.locator('.jsg-li .jsg-notice [contenteditable]').click();
  await page.keyboard.type('High voltage');
  // a notice in a step is as wide as any other notice
  await cmdTab('Insert', 'notice');
  await page.locator('.jsg-menu button', { hasText: /^Note(?!.*step)/ }).first().click();
  const wide = await sheet.locator('.jsg-notice').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
  expect(wide.length).toBe(2);
  expect(Math.abs(wide[0][0] - wide[1][0])).toBeLessThanOrEqual(2);
  expect(Math.abs(wide[0][1] - wide[1][1])).toBeLessThanOrEqual(2);
  // a picture in a cell: click it to resize it, and to remove it
  const cell = table.locator('[data-r="0"][data-c="0"] [contenteditable="true"]').first();
  const addPicture = async () => {
    await cell.click();
    await cmdTab('Table', 'tsymbol');
    await page.getByLabel('Upload a symbol picture').setInputFiles(ART);
    await expect(cell.locator('img.doc-symbol')).toHaveCount(1);
  };
  await addPicture();
  await cell.locator('img.doc-symbol').click();
  const picbar = page.getByRole('toolbar', { name: 'Picture' });
  await picbar.getByRole('button', { name: 'Make the picture larger' }).click();
  await expect(cell.locator('img.doc-symbol')).toHaveAttribute('data-height', '6mm');
  await page.screenshot({ path: path.join(SHOTS, 'uhb-picture.png') });
  await picbar.getByRole('button', { name: 'Remove this picture' }).click();
  await expect(cell.locator('img.doc-symbol')).toHaveCount(0);
  await addPicture();
  await cell.locator('img.doc-symbol').click();
  await picbar.getByLabel('Picture height in millimetres').fill('9');
  await picbar.getByLabel('Picture height in millimetres').press('Enter');
  await expect(cell.locator('img.doc-symbol')).toHaveAttribute('data-height', '9mm');
  await sheet.getByRole('button', { name: 'Add a section after this one' }).first().click();
  await expect(sheet.locator('.jsg-sectionh', { hasText: 'New section' })).toHaveCount(1);
  await page.screenshot({ path: path.join(SHOTS, 'uhb-cells.png') });

  // the keyboard: Esc selects the notice, Delete removes it, Ctrl+Z brings it back; Delete on a picture removes it
  const note = sheet.locator('.jsg-notice', { hasNot: page.locator('.jsg-notice-x') });
  await note.locator('[contenteditable]').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await expect(sheet.locator('.jsg-notice')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(sheet.locator('.jsg-notice')).toHaveCount(2);
  await note.locator('[contenteditable]').click();
  await page.keyboard.press('Backspace');                                             // it is empty
  await expect(sheet.locator('.jsg-notice')).toHaveCount(1);
  await cell.locator('img.doc-symbol').click();
  await page.keyboard.press('Delete');
  await expect(cell.locator('img.doc-symbol')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(cell.locator('img.doc-symbol')).toHaveCount(1);

  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await (await api.get(`/api/projects/${id}/jsg`)).json()).xml).toContain('High voltage');
  const saved = await (await api.get(`/api/projects/${id}/jsg`)).json();
  expect(saved.report.errors, JSON.stringify(saved.report.findings)).toBe(0);
  expect(saved.xml).toContain('colspan="2"');
  expect(saved.xml).toMatch(/<symbol [^>]*height="9mm"/);
  expect(saved.xml).toMatch(/<xref to="ref-tab-\d+">Table 1<\/xref>/);
  expect((await api.post(`/api/projects/${id}/jsg/build`)).ok()).toBeTruthy();
});

test('ISPL: the ribbon has undo and redo and the table commands; cells merge; a note keeps its "Note:" when text is pasted', async () => {
  const made = await api.post('/api/projects', { data: { name: `E2E ISPL table ${Date.now() % 100000}`, format: 'jsg', domain: 'land', manualType: 'ispl' } });
  const id = (await made.json()).project.id;
  await page.goto(`/projects/${id}/editor`);
  const sheet = page.getByTestId('jsg-sheet'); await expect(sheet).toBeVisible({ timeout: 30_000 });
  const bar = page.locator('.jsg-bar');
  const cmd = async (tab: string, name: string) => { await bar.getByRole('tab', { name: tab, exact: true }).click(); await bar.locator(`[data-cmd="${name}"]`).click(); };
  await expect(bar.locator('[data-cmd="undo"]')).toBeVisible(); await expect(bar.locator('[data-cmd="redo"]')).toBeVisible();
  await cmd('Insert', 'appendix');
  const table = sheet.locator('table.jsg-table').last();
  await expect(sheet.locator('.jsg-grid button')).toHaveCount(0);                    // no table buttons beside the table
  await table.locator('[data-r="1"][data-c="0"] [contenteditable]').click();
  await cmd('Table', 'row+');
  await expect(table.locator('tr')).toHaveCount(3);
  await table.locator('[data-r="1"][data-c="0"]').hover(); await page.mouse.down();
  await table.locator('[data-r="2"][data-c="1"]').hover(); await page.mouse.up();
  await expect(table.locator('.jsg-cellsel')).toHaveCount(4);
  await cmd('Table', 'merge');
  await expect(table.locator('[data-r="1"][data-c="0"]')).toHaveAttribute('colspan', '2');
  await bar.locator('[data-cmd="undo"]').click();
  await expect(table.locator('[data-r="1"][data-c="0"]')).not.toHaveAttribute('colspan', '2');
  await bar.locator('[data-cmd="redo"]').click();
  await expect(table.locator('[data-r="1"][data-c="0"]')).toHaveAttribute('colspan', '2');

  // the parts list: drag over cells, then apply properties to all of them
  await sheet.locator('.jsg-isplview').first().getByText('No parts yet').click();
  await cmd('Table', 'row+'); await cmd('Table', 'row+');
  const parts = sheet.locator('.jsg-parts').first();
  const partCell = (r: number, c: number) => parts.locator('tr').nth(r + 1).locator('td').nth(c);
  await partCell(0, 0).hover(); await page.mouse.down(); await partCell(1, 1).hover(); await page.mouse.up();
  await expect(parts.locator('td.jsg-cellsel')).toHaveCount(4);
  await cmd('Table', 'tbold');
  await cmd('Table', 'talign'); await page.locator('.jsg-menu button', { hasText: 'Selected cells: Right' }).click();
  await expect(parts.locator('td.jsg-cellsel')).toHaveCount(4);
  await expect(partCell(1, 1).locator('input')).toHaveCSS('font-weight', '700');
  await page.screenshot({ path: path.join(SHOTS, 'ispl-parts-selected.png') });
  // columns of the parts list: add one, name it, fill it
  await partCell(0, 1).locator('input').click();
  await cmd('Table', 'col+');
  await page.keyboard.type('Weight');
  await expect(parts.locator('th').nth(2)).toHaveText('Weight');
  await partCell(0, 2).locator('input').fill('12 kg');
  await page.screenshot({ path: path.join(SHOTS, 'ispl-columns.png') });

  await sheet.locator('.jsg-isplview').first().locator('b').first().click();
  await cmd('Insert', 'note');
  const note = sheet.locator('.jsg-noterow .jsg-rich').first();
  await expect(sheet.locator('.jsg-noterow .lab').first()).toHaveText('Note:');
  await note.click(); await page.keyboard.press('Control+a'); await page.keyboard.insertText('XXXXXXX');
  await expect(sheet.locator('.jsg-noterow').first()).toContainText(/Note:\s*XXXXXXX/);
  await page.screenshot({ path: path.join(SHOTS, 'ispl-ribbon.png') });
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await (await api.get(`/api/projects/${id}/jsg`)).json()).xml).toContain('Note: XXXXXXX');
  const saved = await (await api.get(`/api/projects/${id}/jsg`)).json();
  expect(saved.report.errors, JSON.stringify(saved.report.findings)).toBe(0);
  expect(saved.xml).toContain('colspan="2"');
  expect(saved.xml).toContain('format="item:bold,right;plateRef:bold,right"');
  expect(saved.xml).toContain('<column key="extra1" title="Weight"/>');
  expect(saved.xml).toContain('extra1="12 kg"');
  expect((await api.post(`/api/projects/${id}/jsg/build`)).ok()).toBeTruthy();
});

for (const type of ['uhb', 'ispl'] as const) {
  test(`JSG ${type}: the cover emblem and supplier logo are chosen or dropped; Settings has no JSS publishing tab`, async () => {
    const made = await api.post('/api/projects', { data: { name: `E2E JSG logo ${type} ${Date.now() % 100000}`, format: 'jsg', domain: 'land', manualType: type } });
    const id = (await made.json()).project.id;
    await page.goto(`/projects/${id}`);
    await page.getByRole('link', { name: 'Ancillary pages' }).click();
    const editor = page.getByTestId('jsg-anc-editor');
    await expect(editor).toBeVisible({ timeout: 30_000 });
    for (const view of ['Page', 'Form']) {
      await editor.page().getByRole('group', { name: 'How to edit' }).or(page.getByRole('radiogroup', { name: 'How to edit' })).getByText(view, { exact: true }).click();
      await expect(editor.getByRole('group', { name: 'Supplier logo' })).toBeVisible();
      await expect(editor.getByRole('group', { name: 'Emblem picture' })).toBeVisible();
    }
    await editor.getByLabel('Supplier logo: upload a picture').setInputFiles(ART);
    await expect(editor.getByRole('group', { name: 'Supplier logo' }).locator('img')).toBeVisible({ timeout: 20_000 });
    const data = await page.evaluateHandle(async (b64) => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'emblem-drop.png', { type: 'image/png' })); return dt; }, fs.readFileSync(ART).toString('base64'));
    await editor.getByRole('group', { name: 'Emblem picture' }).dispatchEvent('drop', { dataTransfer: data });
    await expect(editor.getByRole('group', { name: 'Emblem picture' }).locator('img')).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOTS, `${type}-cover-logos.png`) });
    await page.getByTestId('jsg-anc-save').click();
    await expect(page.getByTestId('jsg-anc-save')).toBeDisabled({ timeout: 20_000 });
    const d = await (await api.get(`/api/projects/${id}/jsg`)).json();
    expect(d.xml).toMatch(/<logo>Media\/[^<]+<\/logo>/); expect(d.xml).toMatch(/<emblem>Media\/[^<]*emblem-drop[^<]*<\/emblem>/i);
    expect((await api.post(`/api/projects/${id}/jsg/build`)).ok()).toBeTruthy();
    await page.goto(`/projects/${id}/settings/publishing`);
    await expect(page).toHaveURL(/\/settings\/general$/);
    await expect(page.getByRole('tab', { name: 'General' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Publishing' })).toHaveCount(0);
  });
}

