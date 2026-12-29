import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { createSync, canon, utf8ToB64, b64ToUtf8, SyncError } from '../sync.js';
import { fakeGithub } from './fakegithub.js';

const D = '2027-03-10';
const norm = (d) => canon(L.toRemote(L.normalize(d)));
let nid = 0;
const gen = () => 'id' + ++nid;

// ---------- subtask deletion + Keep ----------
test('removing a subtask leaves a tombstone: invisible, not counted, and it frees the slot', () => {
  let d = L.addSub(L.defaults(), D, 'work', 'one', false, gen, 10);
  const id = d.subs[D].work[0].id;
  d = L.removeSub(d, D, 'work', id, false, 20);
  assert.equal(d.subs[D].work.length, 1); // still there, as a tombstone
  assert.equal(d.subs[D].work[0].del, 'u');
  assert.deepEqual(L.createEngine(d, D).subs(D, 'work'), []);
  assert.equal(L.createEngine(d, D).subProgress(D, d.tasks.find((t) => t.id === 'work')).count, 0);
});

test('a Keep line you removed yourself does not come back; one Keep itself dropped can return', () => {
  let d = L.mergeSubs(L.defaults(), D, 'work', ['alpha', 'beta'], false, gen, 10);
  const alpha = L.liveSubs(d.subs[D].work).find((x) => x.text === 'alpha');
  d = L.removeSub(d, D, 'work', alpha.id, false, 20); // you removed it here
  d = L.mergeSubs(d, D, 'work', ['alpha', 'beta'], false, gen, 30); // Keep still lists it
  assert.deepEqual(L.liveSubs(d.subs[D].work).map((x) => x.text), ['beta']);
  // Keep drops beta, then lists it again later
  d = L.mergeSubs(d, D, 'work', [], false, gen, 40);
  assert.equal(L.liveSubs(d.subs[D].work).length, 0);
  d = L.mergeSubs(d, D, 'work', ['beta'], false, gen, 50);
  assert.deepEqual(L.liveSubs(d.subs[D].work).map((x) => x.text), ['beta']);
});

// ---------- merging two devices ----------
test('ticks merge per task: the later change wins, and nothing else is touched', () => {
  const base = L.defaults();
  const phone = L.toggleTask(base, D, 'sleep', false, 100);
  const laptop = L.toggleTask(base, D, 'reading', false, 110);
  const m = L.mergeData(phone, laptop);
  assert.deepEqual([...m.log[D]].sort(), ['reading', 'sleep']);
  // later the phone un-ticks sleep: that newer change beats the laptop's older copy where sleep was still ticked
  const phone2 = L.toggleTask(m, D, 'sleep', false, 200);
  const merged = L.mergeData(L.mergeData(base, m), phone2);
  assert.deepEqual(merged.log[D], ['reading']);
  assert.deepEqual(L.mergeData(m, phone2).log[D], ['reading']);
  assert.deepEqual(L.mergeData(phone2, m).log[D], ['reading']);
});

test('old data without timestamps: a tick on either side is kept', () => {
  const a = { ...L.defaults(), log: { [D]: ['sleep'] } };
  const b = { ...L.defaults(), log: { [D]: ['gk'] } };
  assert.deepEqual([...L.mergeData(a, b).log[D]].sort(), ['gk', 'sleep']);
});

test('laptop adds Keep subtasks while the phone ticks another one: both survive', () => {
  let base = L.mergeSubs(L.defaults(), D, 'work', ['alpha', 'beta'], false, gen, 10);
  const laptop = L.mergeSubs(base, D, 'work', ['alpha', 'beta', 'gamma'], false, gen, 100);
  const alpha = L.liveSubs(base.subs[D].work).find((x) => x.text === 'alpha');
  const phone = L.toggleSub(base, D, 'work', alpha.id, false, 105);
  for (const m of [L.mergeData(laptop, phone), L.mergeData(phone, laptop)]) {
    const live = L.liveSubs(m.subs[D].work);
    assert.deepEqual(live.map((x) => x.text).sort(), ['alpha', 'beta', 'gamma']);
    assert.equal(live.find((x) => x.text === 'alpha').done, true);
  }
});

test('a deletion on one device reaches the other; a newer tick beats an older deletion', () => {
  let base = L.addSub(L.defaults(), D, 'work', 'task', false, gen, 10);
  const id = base.subs[D].work[0].id;
  const del = L.removeSub(base, D, 'work', id, false, 50);
  assert.equal(L.liveSubs(L.mergeData(base, del).subs[D].work).length, 0);
  assert.equal(L.liveSubs(L.mergeData(del, base).subs[D].work).length, 0);
  // device B ticked it AFTER device A deleted it: the newer change (the tick) wins and the item is back
  const tick = { ...base, subs: { [D]: { work: [{ ...base.subs[D].work[0], done: true, ts: 80 }] } } };
  assert.equal(L.liveSubs(L.mergeData(del, tick).subs[D].work).length, 1);
});

test('the same Keep line added independently on two devices collapses to one', () => {
  const a = L.mergeSubs(L.defaults(), D, 'work', ['same line'], false, () => 'zzz', 10);
  const b = L.mergeSubs(L.defaults(), D, 'work', ['same line'], false, () => 'aaa', 11);
  const m = L.mergeData(a, b);
  assert.equal(L.liveSubs(m.subs[D].work).length, 1);
  assert.deepEqual(canon(L.mergeData(a, b)), canon(L.mergeData(b, a)));
  // if one of them was already ticked, that one is kept
  const bDone = L.toggleSub(b, D, 'work', 'aaa', false, 12);
  assert.equal(L.liveSubs(L.mergeData(a, bDone).subs[D].work)[0].done, true);
});

test('checklist and rules follow whoever edited them last; beta data and the beta switch stay local', () => {
  const a = { ...L.touchCfg(L.setTaskMeta(L.defaults(), 'sleep', { icon: '😴' }), 100), practice: true };
  a.beta = { log: { [D]: ['sleep'] }, subs: {} };
  const b = L.touchCfg(L.setTaskMeta(L.defaults(), 'sleep', { icon: '🛌' }), 200);
  const m = L.mergeData(a, b);
  assert.equal(m.tasks.find((t) => t.id === 'sleep').icon, '🛌');
  assert.equal(m.practice, true);
  assert.deepEqual(m.beta.log[D], ['sleep']);
  assert.equal(L.mergeData(b, a).tasks.find((t) => t.id === 'sleep').icon, '🛌');
  assert.equal('beta' in L.toRemote(a), false);
  assert.equal('practice' in L.toRemote(a), false);
});

test('merging is idempotent and order-independent (devices converge)', () => {
  let a = L.toggleTask(L.defaults(), D, 'sleep', false, 100);
  a = L.mergeSubs(a, D, 'work', ['x', 'y'], false, () => 'a' + ++nid, 101);
  let b = L.toggleTask(L.defaults(), D, 'health', false, 105);
  b = L.mergeSubs(b, D, 'work', ['y', 'z'], false, () => 'b' + ++nid, 106);
  const ab = L.mergeData(a, b), ba = L.mergeData(b, a);
  assert.deepEqual(norm(ab), norm(ba));
  assert.deepEqual(norm(L.mergeData(ab, a)), norm(ab));
  assert.deepEqual(norm(L.mergeData(ab, ab)), norm(ab));
  assert.deepEqual(L.liveSubs(ab.subs[D].work).map((x) => x.text).sort(), ['x', 'y', 'z']);
});

// ---------- the GitHub client ----------
const cfg = (g) => ({ token: 'tok', repo: 'me/data' });

test('base64 helpers round-trip unicode', () => {
  const s = JSON.stringify({ a: '🛡️ आज का काम – naïve' });
  assert.equal(b64ToUtf8(utf8ToB64(s)), s);
});

test('first sync creates data.json; a second device pulls it; unchanged syncs write nothing', async () => {
  const g = fakeGithub();
  const S = createSync({ fetchFn: g.fetchFn });
  const phone = L.toggleTask(L.defaults(), D, 'sleep', false, 100);
  const r1 = await S.syncData(cfg(), phone);
  assert.equal(r1.pushed, true);
  assert.deepEqual(g.read('data.json').log[D], ['sleep']);
  const laptop = await S.syncData(cfg(), L.defaults());
  assert.deepEqual(laptop.merged.log[D], ['sleep']);
  assert.equal(laptop.pushed, false);
  const puts = () => g.log.filter((l) => l.startsWith('PUT')).length;
  const before = puts();
  await S.syncData(cfg(), r1.merged);
  await S.syncData(cfg(), laptop.merged);
  assert.equal(puts(), before); // no commit spam when nothing changed
});

test('two devices that edit at the same moment still both land (retries on conflict)', async () => {
  const g = fakeGithub();
  const S = createSync({ fetchFn: g.fetchFn });
  await S.syncData(cfg(), L.toggleTask(L.defaults(), D, 'sleep', false, 100));
  // another device writes between our GET and PUT
  let raced = false;
  const racy = async (url, init = {}) => {
    if (!raced && (init.method || 'GET') === 'PUT') {
      raced = true;
      g.write('data.json', L.toRemote(L.toggleTask(L.normalize(g.read('data.json')), D, 'gk', false, 150)));
    }
    return g.fetchFn(url, init);
  };
  const S2 = createSync({ fetchFn: racy });
  const mine = L.toggleTask(L.defaults(), D, 'health', false, 160);
  const r = await S2.syncData(cfg(), mine);
  assert.deepEqual([...g.read('data.json').log[D]].sort(), ['gk', 'health', 'sleep']);
  assert.deepEqual([...r.merged.log[D]].sort(), ['gk', 'health', 'sleep']);
});

test('errors are told apart: wrong token, missing repo, offline', async () => {
  const g = fakeGithub();
  const S = createSync({ fetchFn: g.fetchFn });
  await assert.rejects(S.syncData({ token: 'nope', repo: 'me/data' }, L.defaults()), (e) => e instanceof SyncError && e.kind === 'auth');
  await assert.rejects(S.syncData({ token: 'tok', repo: 'me/missing' }, L.defaults()), (e) => e.kind === 'notfound');
  const off = createSync({ fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(off.syncData(cfg(), L.defaults()), (e) => e.kind === 'offline');
});

test('check(): reports whether the repo is private and writable', async () => {
  const S = createSync({ fetchFn: fakeGithub({ isPrivate: true }).fetchFn });
  assert.deepEqual(await S.check(cfg()), { isPrivate: true, canPush: true, name: 'me/data' });
  const P = createSync({ fetchFn: fakeGithub({ isPrivate: false }).fetchFn });
  assert.equal((await P.check(cfg())).isPrivate, false);
});

test('pullKeep: reads what the extension wrote and ignores junk', async () => {
  const g = fakeGithub();
  g.write('keep.json', { v: 1, notes: { '2027-03-10': { text: '10 Mar\n1. a', at: 5 }, bad: { text: 'x' }, '2027-03-11': { text: 7 } } });
  const S = createSync({ fetchFn: g.fetchFn });
  assert.deepEqual(await S.pullKeep(cfg()), { '2027-03-10': { text: '10 Mar\n1. a', at: 5 } });
  const empty = createSync({ fetchFn: fakeGithub().fetchFn });
  assert.deepEqual(await empty.pullKeep(cfg()), {});
});
