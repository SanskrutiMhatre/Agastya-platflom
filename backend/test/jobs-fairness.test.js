'use strict';
// Fair turns in the job queue: one person's bulk or repeated work must not hold everyone else's up. Also: ending a job ends the programs it
// started (outside Windows the worker's process group; Windows has the job object, wp14-job-limits).
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');

process.env.AGASTYA_JOB_TEST_KINDS = '1';
process.env.AGASTYA_VALIDATION_SLOTS = '2';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (pred, ms = 30000, what = 'condition') => { const end = Date.now() + ms; while (Date.now() < end) { const v = await pred(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`timed out waiting for ${what}`); };

let h; let jobs;
test.before(async () => { h = await boot(); jobs = require('../dist/services/jobs'); });
test.after(async () => { await h?.close(); });

const sleepJob = (projectId, actor, ms, extra = {}) => jobs.submit({ kind: 'test.sleep', projectId, params: { ms }, actor: { id: actor, username: actor }, ...extra });
const stateOf = (projectId, id) => jobs.getJob(projectId, id).state;

test('bulk work leaves a slot free, so another person starts at once', { timeout: 60000 }, async () => {
  const bulk = ['b1', 'b2', 'b3'].map((p) => ({ p, ...sleepJob(p, 'admin', 1500, { background: true }) }));
  const mine = sleepJob('author-project', 'author', 100);
  await until(() => stateOf('author-project', mine.id) !== 'queued', 20000, 'the author to start');
  assert.equal(bulk.filter((j) => stateOf(j.p, j.id) === 'running').length, 1, 'one slot of two for bulk work');
  await Promise.all([mine.done, ...bulk.map((j) => j.done)]);
});

test('whoever has the fewest jobs running goes next, ahead of an older queue of one person', { timeout: 60000 }, async () => {
  const order = [];
  const track = (p, j) => j.done.then(() => order.push(p));
  const all = ['a1', 'a2', 'a3', 'a4'].map((p) => track(p, sleepJob(p, 'anna', 500)));
  all.push(track('ben', sleepJob('ben-project', 'ben', 500)));
  await Promise.all(all);
  // in plain queue order ben, asked last, would start after a4; with fair turns he starts no later than a3 does
  assert.ok(order.indexOf('ben') < order.indexOf('a4'), `ben did not wait for all of anna's work: ${order.join(', ')}`);
});

test('jobs of one project still run in the order asked for', { timeout: 60000 }, async () => {
  const order = [];
  const first = sleepJob('same', 'anna', 300, { background: true });
  const second = sleepJob('same', 'ben', 10);
  await Promise.all([first.done.then(() => order.push(1)), second.done.then(() => order.push(2))]);
  assert.deepEqual(order, [1, 2]);
});

// runs on Windows too (2026-12-09: it was skipped there as "covered by the job object", passed 3/3 when run, and the gate's skip policy has no entry for it)
test('cancelling a job ends the programs it started', { timeout: 60000 }, async () => {
  const spawned = await jobs.run({ kind: 'test.spawn', projectId: 'tree' });
  assert.ok(alive(spawned.childPid), 'the child runs');
  // the same worker takes the next validation-lane job of this pool; cancel it and the whole group goes
  const s = jobs.submit({ kind: 'test.sleep', projectId: 'tree', params: { ms: 600000 } });
  await until(() => jobs.jobsStatus().pool.workers.some((w) => w.busy && w.pid === spawned.workerPid), 20000, 'the same worker to be busy');
  assert.equal(jobs.cancel(s.id, 'tree', 'test'), true);
  await assert.rejects(s.done, (e) => e.code === 'JOB_CANCELLED');
  await until(() => !alive(spawned.childPid) && !alive(spawned.workerPid), 15000, 'the worker and its child to end');
});
