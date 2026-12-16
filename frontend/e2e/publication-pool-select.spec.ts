// Publication page, owner's report of 2026-12-15:
//   1. the unassigned DMCs could not be selected together (a tick added that one module at once) and a drag carried one module only;
//   2. the findings of a refused build could not be scrolled to (in the Studio's Generate pane they filled a column that does not scroll);
//   3. "Generate anyway" was offered only for a refusal that showed no list.
// Now: ticks select (Shift+click: a range; "Select all shown"), "Add to <chapter>" places the selection in list order, dragging a selected
// module carries the selection; every refusal lists its findings in their own scroll area, with "Generate anyway" when a draft may be built past them.
//
// Self-contained: the dm21 fixture (21 modules). The refusal project's modules carry an attribute the schema does not allow on <para>: a schema
// finding, which a draft may be built past.

import { test, expect, type Page, type APIRequestContext, type Locator } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminApi, newPerson, type Person } from './support/session';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, 'fixtures', 'dm21');
const ICN = 'ICN-S1KSTUDIO-A-291000-A-00001-00001-A-001-01.svg';

test.describe.configure({ mode: 'serial' });

let me: Person; let page: Page; let api: APIRequestContext;

/** A project with the 21 dm21 modules, `edit` applied to each, and the publication made of `chapters` (titles; modules placed in the first `placed`). */
async function project(name: string, chapters: string[], opts: { edit?: (xml: string, file: string) => string; placed?: number } = {}): Promise<string> {
  const id = (await (await api.post('/api/projects', { data: { name, pipeline: 's1000dtofo' } })).json()).project.id as string;
  const base = `/api/projects/${id}`;
  expect((await api.post(`${base}/media`, { multipart: { file: { name: ICN, mimeType: 'image/svg+xml', buffer: fs.readFileSync(path.join(FIX, ICN)) }, dir: 'csdb' } })).status()).toBe(200);
  const dir = path.join(FIX, '5-0');
  for (const f of fs.readdirSync(dir).filter((n) => /\.xml$/i.test(n))) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    expect((await api.post(`${base}/dms`, { data: { file: f, xml: opts.edit ? opts.edit(xml, f) : xml } })).status()).toBe(201);
  }
  const pmc = await (await api.get(`${base}/pmc`)).json();
  const dms = ((await (await api.get(`${base}/dms`)).json()).dms as Array<Record<string, unknown>>).filter((d) => !String(d.file).includes('-022A-'));
  const entry = (d: Record<string, unknown>) => ({ type: 'dm', dmCode: d.dmCodeAttrs, issueInfo: d.issueInfoAttrs, language: d.languageAttrs, techName: d.techName, infoName: d.infoName });
  const entries = chapters.map((title, i) => ({ type: 'folder', title, children: i === 0 ? dms.slice(0, opts.placed ?? 0).map(entry) : [] }));
  expect((await api.put(`${base}/pmc`, { data: { meta: pmc.meta, entries, baseHash: pmc.hash } })).status()).toBe(200);
  return id;
}

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await adminApi(baseURL);
  me = await newPerson(admin, browser, baseURL, 'pool', 'Pat Pooler');
  page = me.page; api = me.api;
  await page.setViewportSize({ width: 1865, height: 858 });            // the owner's screen
  await admin.dispose();
});
test.afterAll(async () => { await me.page.context().close(); });

const chapter = (title: string): Locator => page.getByRole('region', { name: `Chapter ${title}` });
// every dm21 module has the same title ("Example system"); the info name tells them apart
const titles = (l: Locator) => l.locator('.pub-sub').allInnerTexts();

test('ticks select unassigned modules (Shift+click a range, select all shown); Add puts the selection into the selected chapter in list order', async () => {
  const id = await project('Pool select', ['One', 'Two']);
  await page.goto(`/projects/${id}/publication`);
  const pool = page.getByTestId('pool-item');
  await expect(pool.first()).toBeVisible();
  const total = await pool.count();
  const names = await titles(pool);

  await chapter('One').locator('header').click();                        // the chapter the selection goes to
  await pool.nth(0).getByTestId('pool-pick').click();
  await expect(pool, 'a tick selects; it does not add').toHaveCount(total);
  await pool.nth(2).getByTestId('pool-pick').click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('pool-picked-count')).toHaveText('3 selected');
  for (const i of [0, 1, 2]) await expect(pool.nth(i).getByTestId('pool-pick')).toBeChecked();
  await expect(page.getByTestId('pool-add-picked')).toHaveText('Add to “One”');
  await page.getByTestId('pool-add-picked').click();
  expect(await titles(chapter('One').getByTestId('pub-module'))).toEqual(names.slice(0, 3));
  await expect(pool).toHaveCount(total - 3);
  await expect(page.getByTestId('pool-picked-count'), 'the selection is cleared once placed').toHaveCount(0);

  // select all shown, then clear
  await page.getByTestId('pool-select-all').check();
  await expect(page.getByTestId('pool-picked-count')).toHaveText(`${total - 3} selected`);
  await page.getByTestId('pool-clear').click();
  await expect(page.getByTestId('pool-picked-count')).toHaveCount(0);
  await expect(page.getByTestId('pool-select-all')).not.toBeChecked();
  await page.getByRole('button', { name: 'Discard' }).click();
});

test('dragging a selected module carries every selected module, in list order; an unselected one goes alone', async () => {
  const pool = page.getByTestId('pool-item');
  await expect(pool.first()).toBeVisible();
  const total = await pool.count();
  const names = await titles(pool);
  await pool.nth(1).getByTestId('pool-pick').click();
  await pool.nth(4).getByTestId('pool-pick').click();
  await pool.nth(6).getByTestId('pool-pick').click();
  await expect(page.getByTestId('pool-picked-count')).toHaveText('3 selected');
  await pool.nth(4).dragTo(chapter('Two').locator('header'), { targetPosition: { x: 120, y: 6 } });
  expect(await titles(chapter('Two').getByTestId('pub-module'))).toEqual([names[1], names[4], names[6]]);
  await expect(pool).toHaveCount(total - 3);
  await expect(page.getByTestId('pool-picked-count')).toHaveCount(0);
  // an unselected module dragged on its own
  const lone = (await titles(pool.first()))[0];
  await pool.first().dragTo(chapter('One').locator('header'), { targetPosition: { x: 120, y: 6 } });
  expect(await titles(chapter('One').getByTestId('pub-module'))).toEqual([lone]);
  await expect(pool).toHaveCount(total - 4);
  await page.getByTestId('save-publication').click();
  await expect(page.locator('.v2-toast', { hasText: /Saved/ }).first()).toBeVisible();
  await page.reload();
  await expect(chapter('Two').getByTestId('pub-module')).toHaveCount(3);
  expect(await titles(chapter('Two').getByTestId('pub-module'))).toEqual([names[1], names[4], names[6]]);
});

/** The refusal's findings sit in their own area, and that area scrolls to the last one. */
async function findingsScroll(where: Locator): Promise<void> {
  const region = where.getByRole('region', { name: 'What stopped the build' });
  await expect(region).toBeVisible();
  await region.getByTestId('refusal-findings-all').click();             // every finding listed: more than the area holds
  const size = await region.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(size.sh, 'the list is longer than its area').toBeGreaterThan(size.ch);
  await region.hover();
  const atEnd = () => region.evaluate((el) => Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 1);
  // the mouse wheel, as a person scrolls: a wheel turn moves a limited distance, so turn it until the end (at most 30 turns)
  for (let i = 0; i < 30 && !(await atEnd()); i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(80); }
  expect(await atEnd(), 'the wheel scrolls the list to its last finding').toBe(true);
  expect(await region.evaluate((el) => el.scrollTop), 'the list itself scrolled').toBeGreaterThan(0);
}

test('a refused build lists its findings in a scroll area and offers Generate anyway; the draft is then built (Publication page)', async () => {
  const bad = (xml: string, f: string) => (f.includes('-022A-') ? xml : xml.replace(/<para>/g, '<para zzNotAllowed="1">'));
  const id = await project('Refused draft', ['All'], { edit: bad, placed: 20 });
  await page.goto(`/projects/${id}/publication`);
  await page.getByTestId('build-publication').click();
  const refusal = page.getByTestId('publish-refusal');
  await expect(refusal).toBeVisible({ timeout: 120_000 });
  await expect(refusal.getByTestId('refusal-message')).toContainText('not valid against the S1000D schema');
  await findingsScroll(refusal);
  await expect(refusal.getByTestId('waiver-offer'), 'no BREX is missing: no waiver').toHaveCount(0);
  await refusal.getByTestId('generate-anyway').click();
  await expect(page.locator('.v2-toast', { hasText: /Publication built/ })).toBeVisible({ timeout: 180_000 });
  await expect(refusal).toHaveCount(0);
  expect((await api.get(`/api/projects/${id}/publish/pdf`)).status()).toBe(200);

  // the Studio's Generate pane: the same refusal, in its own scroll area, with Generate anyway
  await page.goto(`/projects/${id}/editor`);
  await expect(page.getByTestId('studio-host')).toBeVisible();
  await page.getByTestId('generate-btn').click();
  const inPane = page.getByTestId('pdf-refusal');
  await expect(inPane.getByTestId('publish-refusal')).toBeVisible({ timeout: 120_000 });
  // 2026-12-16: the choice comes before the list, so a long list in this narrow pane never pushes it out of sight
  const btn = await inPane.getByTestId('generate-anyway').boundingBox();
  const list = await inPane.getByRole('region', { name: 'What stopped the build' }).boundingBox();
  expect(btn && list && btn.y < list.y, 'Generate anyway sits above the findings').toBe(true);
  await findingsScroll(inPane);
  await inPane.getByTestId('generate-anyway').click();
  await expect(page.locator('.v2-log', { hasText: /Built in/ })).toBeVisible({ timeout: 180_000 });
  await expect(inPane).toHaveCount(0);
});
