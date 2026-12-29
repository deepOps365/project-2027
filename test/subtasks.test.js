import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const D = '2027-03-10';
let n = 0;
const gen = () => 'id' + ++n;

test('removing a subtask leaves a tombstone: invisible, not counted, and it frees the slot', () => {
  let d = L.addSub(L.defaults(), D, 'work', 'one', false, gen, 10);
  const id = d.subs[D].work[0].id;
  d = L.removeSub(d, D, 'work', id, false, 20);
  assert.equal(d.subs[D].work.length, 1);
  assert.equal(d.subs[D].work[0].del, 'u');
  assert.deepEqual(L.createEngine(d, D).subs(D, 'work'), []);
  assert.equal(L.createEngine(d, D).subProgress(D, d.tasks.find((t) => t.id === 'work')).count, 0);
});

test('a Keep line you removed yourself does not come back; one Keep itself dropped can return', () => {
  let d = L.mergeSubs(L.defaults(), D, 'work', ['alpha', 'beta'], false, gen, 10);
  const alpha = L.liveSubs(d.subs[D].work).find((x) => x.text === 'alpha');
  d = L.removeSub(d, D, 'work', alpha.id, false, 20);
  d = L.mergeSubs(d, D, 'work', ['alpha', 'beta'], false, gen, 30);
  assert.deepEqual(L.liveSubs(d.subs[D].work).map((x) => x.text), ['beta']);
  d = L.mergeSubs(d, D, 'work', [], false, gen, 40);
  assert.equal(L.liveSubs(d.subs[D].work).length, 0);
  d = L.mergeSubs(d, D, 'work', ['beta'], false, gen, 50);
  assert.deepEqual(L.liveSubs(d.subs[D].work).map((x) => x.text), ['beta']);
});

test('beta data stays separate from the real calendar and survives toggling the mode', () => {
  let d = L.toggleTask(L.defaults(), D, 'sleep', true);
  d = { ...d, practice: false };
  assert.deepEqual(d.log, {});
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(d))).beta.log[D], ['sleep']);
});

test('normalize keeps a boolean practice flag and drops anything else', () => {
  assert.equal(L.normalize({ v: 2, practice: true }).practice, true);
  assert.equal(L.normalize({ v: 2, practice: false }).practice, false);
  assert.equal('practice' in L.normalize({ v: 2, practice: 'yes' }), false);
  assert.equal('practice' in L.normalize({ v: 2 }), false);
});

test('any task can get subtasks and give them up again, Work included', () => {
  const d = L.defaults();
  const on = L.setSubtasks(d, 'sleep', true);
  assert.deepEqual(on.tasks.find((t) => t.id === 'sleep').sub, { min: 3, keep: false });
  assert.equal(d.tasks.find((t) => t.id === 'sleep').sub, undefined);
  assert.deepEqual(L.setSubtasks(on, 'sleep', true).tasks, on.tasks); // already on: unchanged
  assert.equal(L.setSubtasks(on, 'sleep', false).tasks.find((t) => t.id === 'sleep').sub, undefined);
  assert.equal(L.setSubtasks(d, 'work', false).tasks.find((t) => t.id === 'work').sub, undefined); // Work too
  // the new subtasks work like Work's: enough done ticks the task by itself
  let e = L.addSub(on, D, 'sleep', 'lights out', false, gen, 1);
  e = L.addSub(e, D, 'sleep', 'phone away', false, gen, 2);
  assert.equal(L.createEngine(e, D).doneIds(D).has('sleep'), false);
  for (const s of L.liveSubs(e.subs[D].sleep)) e = L.toggleSub(e, D, 'sleep', s.id, false, 3);
  assert.equal(L.createEngine(e, D).doneIds(D).has('sleep'), true); // 2 subtasks, both done (fewer than the minimum: all needed)
  // and only one task ever receives Keep notes
  assert.equal(on.tasks.filter((t) => t.sub && t.sub.keep).length, 1);
});

test('Keep has one target, Work (while it has subtasks), even if an older save lost or misplaced the flag', () => {
  const base = L.defaults();
  const targets = (d) => d.tasks.filter((x) => x.sub && x.sub.keep).map((x) => x.id);
  // flag lost
  const lost = JSON.parse(JSON.stringify(base)); lost.tasks.find((x) => x.id === 'work').sub.keep = false;
  assert.deepEqual(targets(L.normalize(lost)), ['work']);
  // flag moved to another task that also has subtasks (what the old settings page could do)
  const moved = JSON.parse(JSON.stringify(base));
  moved.tasks.find((x) => x.id === 'gk').sub = { min: 3, keep: true };
  moved.tasks.find((x) => x.id === 'work').sub.keep = false;
  const m = L.normalize(moved);
  assert.deepEqual(targets(m), ['work']);
  assert.deepEqual(m.tasks.find((x) => x.id === 'gk').sub, { min: 3, keep: false }); // keeps its subtasks, just not the Keep target
  // Work with subtasks turned off: they stay off, and nothing else becomes the Keep target
  const none = JSON.parse(JSON.stringify(base)); delete none.tasks.find((x) => x.id === 'work').sub;
  none.tasks.find((x) => x.id === 'gk').sub = { min: 3, keep: true };
  const nn = L.normalize(none);
  assert.equal(nn.tasks.find((x) => x.id === 'work').sub, undefined);
  assert.deepEqual(targets(nn), []);
  // turning Work's subtasks back on makes it the Keep target again
  assert.deepEqual(targets(L.setSubtasks(nn, 'work', true)), ['work']); // right away, without needing a reload
  assert.deepEqual(targets(L.normalize(L.setSubtasks(nn, 'work', true))), ['work']);
  // a custom minimum is kept
  const custom = JSON.parse(JSON.stringify(base)); custom.tasks.find((x) => x.id === 'work').sub = { min: 5, keep: false };
  assert.deepEqual(L.normalize(custom).tasks.find((x) => x.id === 'work').sub, { min: 5, keep: true });
});
