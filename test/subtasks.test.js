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
