import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const IDS = L.DEFAULT_TASKS.map((t) => t.id); // 8 fixed tasks; 'work' has subtasks
const nonWork = IDS.filter((i) => i !== 'work');
const ticks = (n) => nonWork.slice(0, n); // n manual ticks (never includes work)
function withLog(entries) {
  const d = L.defaults();
  for (const [k, n] of Object.entries(entries)) d.log[k] = ticks(n);
  return d;
}

test('the fixed checklist: 8 tasks, 5 wins a day, Work has subtasks', () => {
  const d = L.defaults();
  assert.equal(d.tasks.length, 8);
  assert.equal(d.rules.dayMin, 5);
  assert.deepEqual(d.tasks.find((t) => t.id === 'work').sub, { min: 3, keep: true });
});

test('weeks are always 7 days; days 29-31 form the bonus Week X', () => {
  for (let m = 0; m < 12; m++) {
    for (let w = 0; w < 4; w++) assert.equal(L.weekDays(m, w).length, 7);
    const extra = L.hasExtra(m) ? L.weekDays(m, L.EXTRA).length : 0;
    assert.equal(extra, L.daysInMonth(2027, m) - 28);
  }
  assert.equal(L.weekDays(0, L.EXTRA).length, 3); // Jan 29-31
  assert.equal(L.hasExtra(1), false); // Feb 2027 has exactly 28 days
  assert.equal(L.weekDays(3, L.EXTRA).length, 2); // Apr 29-30
  assert.equal(L.weekIndex(28), 3);
  assert.equal(L.weekIndex(29), L.EXTRA);
  assert.equal(L.weekLabel(L.EXTRA), 'Week X');
});

test('every one of the 365 days belongs to exactly one week', () => {
  const all = L.weekList().flatMap((w) => L.weekDays(w.m, w.w));
  assert.equal(all.length, 365);
  assert.equal(new Set(all).size, 365);
  assert.equal(L.weekList().length, 48 + 11);
});

test('day is a win at 5 of 8, not at 4', () => {
  const today = '2027-01-05';
  let e = L.createEngine(withLog({ '2027-01-05': 4 }), today);
  assert.equal(e.day('2027-01-05').state, 'open');
  e = L.createEngine(withLog({ '2027-01-05': 5 }), today);
  assert.equal(e.day('2027-01-05').state, 'crossed');
});

test('past day under target is a loss; future day is future', () => {
  const e = L.createEngine(withLog({ '2027-01-03': 2 }), '2027-01-05');
  assert.equal(e.day('2027-01-03').state, 'lost');
  assert.equal(e.day('2027-01-04').state, 'lost');
  assert.equal(e.day('2027-01-06').state, 'future');
});

test('week is won as soon as 4 days are won; lost once 4 is impossible', () => {
  const log = { '2027-01-01': 5, '2027-01-02': 6, '2027-01-03': 7, '2027-01-04': 5 };
  assert.equal(L.createEngine(withLog(log), '2027-01-04').week(0, 0).state, 'crossed');
  // Jan 5: 1 won + today + 2 future = 4 -> still possible
  assert.equal(L.createEngine(withLog({ '2027-01-01': 5 }), '2027-01-05').week(0, 0).state, 'open');
  // Jan 6: 1 won + today + 1 future = 3 -> lost
  assert.equal(L.createEngine(withLog({ '2027-01-01': 5 }), '2027-01-06').week(0, 0).state, 'lost');
});

test('bonus Week X: more than half its days, and it does not count towards the month', () => {
  // Jan 29-31 = 3 days, needs 2
  const e = L.createEngine(withLog({ '2027-01-29': 5, '2027-01-30': 5 }), '2027-01-30');
  const x = e.week(0, L.EXTRA);
  assert.equal(x.bonus, true);
  assert.equal(x.need, 2);
  assert.equal(x.state, 'crossed');
  assert.equal(e.month(0).children.length, 4); // Week X is not one of the 4
  assert.equal(e.month(0).extra.state, 'crossed');
  assert.equal(e.month(1).extra, null); // February has none
  // Apr 29-30 = 2 days, needs 1
  assert.equal(L.createEngine(L.defaults(), '2027-04-29').week(3, L.EXTRA).need, 1);
});

test('before the year starts everything is future', () => {
  const e = L.createEngine(L.defaults(), '2026-12-29');
  assert.equal(e.day('2027-01-01').state, 'future');
  assert.equal(e.week(0, 0).state, 'future');
  assert.equal(e.year().state, 'future');
  assert.deepEqual(e.streaks(), { current: 0, best: 0, daysCrossed: 0, daysLost: 0 });
});

test('month is won at 3 of 4 weeks; year at 9 of 12 months', () => {
  const log = {};
  for (let d = 1; d <= 21; d++) log[L.key(2027, 0, d)] = 6;
  let e = L.createEngine(withLog(log), '2027-01-22');
  assert.equal(e.month(0).crossed, 3);
  assert.equal(e.month(0).state, 'crossed');

  const nine = {};
  for (let m = 0; m < 9; m++) for (let d = 1; d <= 21; d++) nine[L.key(2027, m, d)] = 5;
  e = L.createEngine(withLog(nine), '2027-12-31');
  assert.equal(e.year().state, 'crossed');
  const eight = {};
  for (let m = 0; m < 8; m++) for (let d = 1; d <= 21; d++) eight[L.key(2027, m, d)] = 5;
  assert.equal(L.createEngine(withLog(eight), '2027-12-31').year().state, 'lost');
});

test('only today and yesterday are editable in the real year', () => {
  const e = L.createEngine(L.defaults(), '2027-03-10');
  assert.equal(e.day('2027-03-10').editable, true);
  assert.equal(e.day('2027-03-09').editable, true);
  assert.equal(e.day('2027-03-08').editable, false);
  assert.equal(e.day('2027-03-11').editable, false);
});

test('streak counts consecutive wins, survives a pending today, counts losses', () => {
  const log = { '2027-01-01': 5, '2027-01-02': 5, '2027-01-03': 1, '2027-01-04': 5, '2027-01-05': 7 };
  let s = L.createEngine(withLog(log), '2027-01-06').streaks();
  assert.deepEqual(s, { current: 2, best: 2, daysCrossed: 4, daysLost: 1 });
  s = L.createEngine(withLog({ ...log, '2027-01-06': 5 }), '2027-01-06').streaks();
  assert.equal(s.current, 3);
});

test('toggleTask is immutable and removes empty days', () => {
  const d = L.defaults();
  const a = L.toggleTask(d, '2027-01-01', 'sleep');
  assert.deepEqual(d.log, {});
  assert.deepEqual(a.log['2027-01-01'], ['sleep']);
  assert.deepEqual(L.toggleTask(a, '2027-01-01', 'sleep').log, {});
});

// ---------- subtasks ----------
test('Work is done automatically when 3 of its subtasks are done', () => {
  let d = L.defaults();
  const k = '2027-01-05';
  let n = 0;
  const gen = () => 'id' + ++n;
  for (const t of ['one', 'two', 'three', 'four', 'five']) d = L.addSub(d, k, 'work', t, false, gen);
  const ids = d.subs[k].work.map((s) => s.id);
  let e = L.createEngine(d, k);
  assert.equal(e.doneIds(k).has('work'), false);
  d = L.toggleSub(d, k, 'work', ids[0]);
  d = L.toggleSub(d, k, 'work', ids[1]);
  assert.equal(L.createEngine(d, k).doneIds(k).has('work'), false); // 2 of 5
  d = L.toggleSub(d, k, 'work', ids[2]);
  assert.equal(L.createEngine(d, k).doneIds(k).has('work'), true); // 3 of 5 -> Work ticks itself
  d = L.toggleSub(d, k, 'work', ids[2]);
  assert.equal(L.createEngine(d, k).doneIds(k).has('work'), false); // un-tick one -> un-ticks Work
});

test('with fewer subtasks than the minimum, all of them are needed', () => {
  let d = L.defaults();
  const k = '2027-01-05';
  d = L.addSub(d, k, 'work', 'only one');
  const sid = d.subs[k].work[0].id;
  assert.equal(L.createEngine(d, k).subProgress(k, d.tasks.find((t) => t.id === 'work')).need, 1);
  d = L.toggleSub(d, k, 'work', sid);
  assert.equal(L.createEngine(d, k).doneIds(k).has('work'), true);
});

test('a manual tick on Work only counts while it has no subtasks', () => {
  let d = L.toggleTask(L.defaults(), '2027-01-05', 'work');
  assert.equal(L.createEngine(d, '2027-01-05').doneIds('2027-01-05').has('work'), true);
  d = L.addSub(d, '2027-01-05', 'work', 'something');
  assert.equal(L.createEngine(d, '2027-01-05').doneIds('2027-01-05').has('work'), false);
});

test('finishing Work via subtasks helps win the day', () => {
  let d = withLog({ '2027-01-05': 4 }); // 4 non-work tasks = not enough
  let n = 0;
  const gen = () => 'x' + ++n;
  for (const t of ['a', 'b', 'c']) d = L.addSub(d, '2027-01-05', 'work', t, false, gen);
  assert.equal(L.createEngine(d, '2027-01-05').day('2027-01-05').state, 'open');
  for (const s of d.subs['2027-01-05'].work) d = L.toggleSub(d, '2027-01-05', 'work', s.id);
  assert.equal(L.createEngine(d, '2027-01-05').day('2027-01-05').state, 'crossed'); // 4 + work = 5
});

test('duplicate subtasks are ignored; subtasks are capped', () => {
  let d = L.defaults();
  d = L.addSub(d, '2027-01-05', 'work', 'Fix bug');
  d = L.addSub(d, '2027-01-05', 'work', '  fix   BUG. ');
  assert.equal(d.subs['2027-01-05'].work.length, 1);
  for (let i = 0; i < 30; i++) d = L.addSub(d, '2027-01-05', 'work', 'task ' + i);
  assert.equal(d.subs['2027-01-05'].work.length, L.MAX_SUBS);
});

test('mergeSubs: adds new lines, drops removed-unfinished Keep lines, never touches done or hand-typed ones', () => {
  let n = 0;
  const gen = () => 'm' + ++n;
  const k = '2027-01-05';
  let d = L.mergeSubs(L.defaults(), k, 'work', ['alpha', 'beta', 'gamma'], false, gen);
  assert.equal(d.subs[k].work.length, 3);
  assert.ok(d.subs[k].work.every((s) => s.src === 'keep'));
  d = L.addSub(d, k, 'work', 'typed by hand', false, gen);
  const alpha = d.subs[k].work.find((s) => s.text === 'alpha');
  d = L.toggleSub(d, k, 'work', alpha.id); // alpha done
  // Keep now has: beta (kept), delta (new). alpha + gamma were removed from Keep.
  d = L.mergeSubs(d, k, 'work', ['beta', 'delta'], false, gen);
  const texts = L.liveSubs(d.subs[k].work).map((s) => s.text).sort();
  assert.deepEqual(texts, ['alpha', 'beta', 'delta', 'typed by hand']); // alpha kept (done), gamma dropped
  // re-merging the same list changes nothing (no churn, same ids)
  const again = L.mergeSubs(d, k, 'work', ['beta', 'delta'], false, gen);
  assert.deepEqual(again.subs, d.subs);
});

// ---------- beta / sandbox ----------
test('sandbox: any day is editable, nothing is lost, and practice data is separate', () => {
  let d = L.defaults();
  d = L.toggleTask(d, '2027-08-14', 'sleep', true);
  assert.deepEqual(d.log, {}); // real log untouched
  assert.deepEqual(d.beta.log['2027-08-14'], ['sleep']);
  const e = L.createEngine(d, '2026-12-29', { sandbox: true });
  assert.equal(e.day('2027-08-14').editable, true);
  assert.equal(e.day('2027-03-01').state, 'future'); // not "lost"
  assert.equal(e.week(0, 0).state, 'future');
});

test('sandbox: crossing works at every level so you can feel it', () => {
  let d = L.defaults();
  for (let day = 1; day <= 4; day++) for (const t of ticks(5)) d = L.toggleTask(d, L.key(2027, 0, day), t, true);
  const e = L.createEngine(d, '2026-12-29', { sandbox: true });
  assert.equal(e.week(0, 0).state, 'crossed');
  assert.equal(e.streaks().best, 4);
});

test('clearBeta wipes practice data and keeps tasks, rules and the real log', () => {
  let d = L.defaults();
  d.tasks[0].text = 'My own sleep goal';
  d = L.toggleTask(d, '2027-01-01', 'sleep', true);
  assert.equal(L.hasBetaData(d), true);
  d = L.clearBeta(d);
  assert.equal(L.hasBetaData(d), false);
  assert.equal(d.tasks[0].text, 'My own sleep goal');
});

test('normalize migrates v1 data (old placeholder tasks) and repairs junk', () => {
  const v1 = { v: 1, tasks: [{ id: 't1', text: 'Move your body' }], rules: { dayMin: 4 }, log: { '2027-01-01': ['t1'], bad: ['x'] }, setup: true };
  const m = L.normalize(v1);
  assert.equal(m.v, 2);
  assert.equal(m.tasks.length, 8);
  assert.equal(m.rules.dayMin, 5);
  assert.deepEqual(m.log, { '2027-01-01': ['t1'] });
  const n = L.normalize({ v: 2, tasks: [{ id: 'a', text: ' Read ', sub: { min: 99, keep: true } }, { id: 'b', text: 'X', sub: { min: 2, keep: true } }, { id: 5 }], rules: { dayMin: 99, weekMin: 'x' }, log: { 'bad': ['a'], '2027-01-01': ['a', 'a'] } });
  assert.equal(n.tasks[0].text, 'Read');
  assert.deepEqual(n.tasks[0].sub, { min: 20, keep: true });
  assert.equal(n.tasks[1].sub.keep, false); // only one Keep target allowed
  assert.equal(n.rules.dayMin, 8);
  assert.equal(n.rules.weekMin, 4);
  assert.deepEqual(n.log, { '2027-01-01': ['a'] });
  assert.equal(L.normalize(null).tasks.length, 8);
});

test('date helpers', () => {
  assert.equal(L.addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(L.addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(L.weekdayOf('2027-01-01'), 5); // Friday
  assert.equal(L.daysBetween('2026-12-29', '2027-01-01'), 3);
  assert.equal(L.clampKey('2026-12-29'), '2027-01-01');
  assert.equal(L.clampKey('2028-02-01'), '2027-12-31');
});

// ---------- task look & details ----------
test('every default task has a short name (no brackets), an emoji and a description', () => {
  for (const t of L.defaults().tasks) {
    assert.ok(t.icon && t.icon.length > 0, t.id + ' icon');
    assert.ok(t.desc.length > 20 && t.desc.length <= L.MAX_DESC, t.id + ' desc');
    assert.ok(!/[()]/.test(t.text), t.id + ' has brackets in its name');
  }
});

test('saved data from before gets emoji + description filled in, keeps the user\'s own names, tidies old bracket names', () => {
  const old = {
    v: 2,
    tasks: [
      { id: 'sleep', text: 'Sleep (7.5–8 hrs minimum)' }, // untouched old default -> tidied
      { id: 'health', text: 'My Fitness' }, // user renamed -> kept
      { id: 'reading', text: 'Reading', desc: '' }, // user cleared the description -> stays empty
      { id: 'custom1', text: 'Journal' }, // not a default id
    ],
    rules: {}, log: {},
  };
  const t = L.normalize(old).tasks;
  assert.equal(t[0].text, 'Sleep');
  assert.equal(t[0].icon, '🌙');
  assert.ok(t[0].desc.includes('7.5'));
  assert.equal(t[1].text, 'My Fitness');
  assert.equal(t[1].icon, '💪');
  assert.equal(t[2].desc, '');
  assert.equal(t[3].icon, '✨');
  assert.equal(t[3].desc, '');
});

test('normalize repairs a bad icon / description / hue', () => {
  const t = L.normalize({ v: 2, tasks: [{ id: 'a', text: 'A', icon: '   ', desc: 'x'.repeat(500), hue: -30 }, { id: 'b', text: 'B', icon: '🛡️🛡️🛡️🛡️🛡️🛡️🛡️🛡️🛡️', hue: null }] }).tasks;
  assert.equal(t[0].icon, '✨');
  assert.equal(t[0].desc.length, L.MAX_DESC);
  assert.equal(t[0].hue, 330);
  assert.ok(Array.from(t[1].icon).length <= 8);
  assert.equal(t[1].hue, undefined);
});

test('setTaskMeta edits emoji, description and (optionally) name without mutating', () => {
  const d = L.defaults();
  const e = L.setTaskMeta(d, 'health', { icon: '🏋️', desc: '  Gym or a long walk.  ' });
  assert.equal(d.tasks.find((t) => t.id === 'health').icon, '💪');
  const h = e.tasks.find((t) => t.id === 'health');
  assert.equal(h.icon, '🏋️');
  assert.equal(h.desc, 'Gym or a long walk.');
  assert.equal(h.text, 'Health'); // name untouched unless asked
  assert.equal(L.setTaskMeta(e, 'health', { text: '  ' }).tasks.find((t) => t.id === 'health').text, 'Health');
  assert.equal(L.setTaskMeta(e, 'health', { text: 'Fitness' }).tasks.find((t) => t.id === 'health').text, 'Fitness');
});

test('taskStats: per-task streak survives a pending today; total counts all days', () => {
  let d = L.defaults();
  for (const k of ['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05']) d = L.toggleTask(d, k, 'reading');
  let s = L.createEngine(d, '2027-01-06').taskStats('reading');
  assert.deepEqual(s, { streak: 2, total: 4 }); // 4th & 5th, today (6th) pending
  d = L.toggleTask(d, '2027-01-06', 'reading');
  assert.deepEqual(L.createEngine(d, '2027-01-06').taskStats('reading'), { streak: 3, total: 5 });
  assert.deepEqual(L.createEngine(d, '2027-01-08').taskStats('reading'), { streak: 0, total: 5 }); // two missed days
  // beta counts back from the day you're viewing
  let b = L.toggleTask(L.defaults(), '2027-03-10', 'sleep', true);
  b = L.toggleTask(b, '2027-03-09', 'sleep', true);
  assert.deepEqual(L.createEngine(b, '2026-12-29', { sandbox: true }).taskStats('sleep', '2027-03-10'), { streak: 2, total: 2 });
});

// ---------- beta mode toggle ----------
test('beta mode: follows the date until you choose, then your choice wins', () => {
  const d = L.defaults();
  assert.equal(L.betaOn(d, '2026-12-29'), true); // before 1 Jan: on by default
  assert.equal(L.betaOn(d, '2027-03-10'), false); // after: off by default
  assert.equal(L.betaOn({ ...d, practice: true }, '2027-03-10'), true); // switch it on any time
  assert.equal(L.betaOn({ ...d, practice: false }, '2026-12-29'), false); // or off early
});

test('the checklist/rules can be edited in beta mode or before the year starts, and are locked otherwise', () => {
  const d = L.defaults();
  assert.equal(L.canEditSetup(d, '2026-12-29'), true);
  assert.equal(L.canEditSetup(d, '2027-03-10'), false);
  assert.equal(L.canEditSetup({ ...d, practice: true }, '2027-03-10'), true);
  assert.equal(L.canEditSetup({ ...d, practice: false }, '2027-03-10'), false);
  assert.equal(L.canEditSetup({ ...d, practice: false }, '2026-12-29'), true); // before the year it is still your setup time
});



test('setTaskMeta can change how many subtasks tick a task (and ignores tasks without subtasks)', () => {
  const d = L.defaults();
  const e = L.setTaskMeta(d, 'work', { subMin: '4' });
  assert.equal(e.tasks.find((x) => x.id === 'work').sub.min, 4);
  assert.equal(e.tasks.find((x) => x.id === 'work').sub.keep, true);
  assert.equal(L.setTaskMeta(d, 'work', { subMin: 999 }).tasks.find((x) => x.id === 'work').sub.min, L.MAX_SUBS);
  assert.equal(L.setTaskMeta(d, 'sleep', { subMin: 4 }).tasks.find((x) => x.id === 'sleep').sub, undefined);
  assert.equal(d.tasks.find((x) => x.id === 'work').sub.min, 3);
});

test('the "GK / " prefix is gone: new installs say "Current affairs", and old saves are tidied', () => {
  assert.equal(L.defaults().tasks.find((x) => x.id === 'gk').text, 'Current affairs');
  for (const old of ['GK / Current affairs', 'GK / Current Affairs', 'GK / Current affairs (daily updates)']) {
    const n = L.normalize({ v: 2, tasks: [{ id: 'gk', text: old }] });
    assert.equal(n.tasks[0].text, 'Current affairs', old);
  }
  // a name the user chose themselves is left alone
  assert.equal(L.normalize({ v: 2, tasks: [{ id: 'gk', text: 'World news' }] }).tasks[0].text, 'World news');
});

// ---------- the beta week (Dec 30-31, 2026) ----------
test('beta week: the last two days of 2026 form a Week X that exists only in beta mode', () => {
  assert.deepEqual(L.PRE_DAYS, ['2026-12-30', '2026-12-31']);
  assert.equal(L.isPre('2026-12-30'), true);
  assert.equal(L.isPre('2027-01-01'), false);
  assert.deepEqual(L.weekDays(-1, L.EXTRA), L.PRE_DAYS);
  assert.deepEqual(L.locate('2026-12-31'), { m: -1, w: L.EXTRA, pre: true });
  assert.deepEqual(L.locate('2027-01-29'), { m: 0, w: L.EXTRA, pre: false });
  assert.deepEqual(L.weekList(true)[0], { m: -1, w: L.EXTRA });
  assert.equal(L.weekList(true).length, L.weekList(false).length + 1);
  assert.equal(L.inRange('2026-12-31', true), true);
  assert.equal(L.inRange('2026-12-31', false), false);
  assert.equal(L.inRange('2026-12-29', true), false); // only the two days that are left
});

test('beta week days can be ticked in beta mode and win the beta week at 1 of 2, without touching 2027', () => {
  let d = L.defaults();
  for (const t of ticks(5)) d = L.toggleTask(d, '2026-12-30', t, true);
  const e = L.createEngine(d, '2026-12-30', { sandbox: true });
  assert.equal(e.day('2026-12-30').editable, true);
  assert.equal(e.day('2026-12-30').state, 'crossed');
  assert.equal(e.day('2026-12-30').isToday, true);
  const wk = e.week(-1, L.EXTRA);
  assert.equal(wk.pre, true);
  assert.equal(wk.need, 1);
  assert.equal(wk.state, 'crossed');
  // 2027 is untouched: no streak, no days won, month/year not affected
  assert.deepEqual(e.streaks(), { current: 0, best: 0, daysCrossed: 0, daysLost: 0 });
  assert.equal(e.month(0).state, 'future');
  assert.equal(e.year().crossed, 0);
});

test('beta week is not editable in the real calendar', () => {
  const e = L.createEngine(L.defaults(), '2026-12-30');
  assert.equal(e.day('2026-12-30').editable, false);
});

test('per-task streak in beta runs across the 31 Dec -> 1 Jan boundary', () => {
  let d = L.defaults();
  for (const k of ['2026-12-30', '2026-12-31', '2027-01-01']) d = L.toggleTask(d, k, 'sleep', true);
  const e = L.createEngine(d, '2026-12-31', { sandbox: true });
  assert.deepEqual(e.taskStats('sleep', '2027-01-01'), { streak: 3, total: 3 });
  assert.deepEqual(e.taskStats('sleep', '2026-12-31'), { streak: 2, total: 3 });
});

test('focus: beta mode opens on today when today is one of the last days of 2026; otherwise on Jan 1', () => {
  assert.equal(L.focusFor('2026-12-30', true), '2026-12-30');
  assert.equal(L.focusFor('2026-12-30', false), '2027-01-01');
  assert.equal(L.focusFor('2026-12-29', true), '2027-01-01');
  assert.equal(L.focusFor('2027-03-10', true), '2027-03-10');
});
