import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTitleDate, parseNote, targetDay, cleanPayload } from '../keep.js';

// All sample text here is invented. Never paste real notes into tests.

test('parses the date styles used as Keep note titles', () => {
  const eq = (s, m, d) => assert.deepEqual(parseTitleDate(s), { m, d }, s);
  eq('25 Dec.', 11, 25);
  eq('Dec 7.', 11, 7);
  eq('12 Dec', 11, 12);
  eq('Dec 10', 11, 10);
  eq('Nov 21.', 10, 21);
  eq('21st December', 11, 21);
  eq('1 Jan 2027', 0, 1);
  eq('5/1', 0, 5); // dd/mm: 5 January
});

test('rejects things that are not dates', () => {
  for (const s of ['Python Learning.', 'Resume points.', '5:45 pm.', '12:01 pm.', '31 Feb', 'Dec 40', '', 'Meeting Nov 27']) {
    assert.equal(parseTitleDate(s), null, s);
  }
  assert.equal(parseTitleDate(null), null);
});

const NOTE = `25 Dec.
1. Alpha ticket - plan.
2. Beta task, write docs.
3. Gamma - verify.

10 to 11 - walk and meditation.
11 to 12 - bath and breakfast.
...`;

test('takes the numbered list under the title and ignores the time-blocks', () => {
  const r = parseNote(NOTE);
  assert.equal(r.title, '25 Dec.');
  assert.deepEqual(r.items, ['Alpha ticket - plan.', 'Beta task, write docs.', 'Gamma - verify.']);
});

test('works with ")" numbering, Keep "…" marks and plain/checklist lines', () => {
  assert.deepEqual(parseNote('Dec 7.\n1) one\n2) two\n…').items, ['one', 'two']);
  assert.deepEqual(parseNote('Dec 7.\nwrite report\nreview pr\n10 to 11 - gym').items, ['write report', 'review pr']);
  assert.deepEqual(parseNote('Dec 7.\n☐ first\n☐ second').items, ['first', 'second']);
  assert.deepEqual(parseNote('').items, []);
  assert.deepEqual(parseNote('Dec 7.').items, []);
});

test('a time-block that happens to start with a number is not a task', () => {
  const r = parseNote('Dec 7.\n1. real task\n9 to 10 - not a task');
  assert.deepEqual(r.items, ['real task']);
});

const k = { today: '2027-03-10' };
test('real year: notes land on their own date, only for yesterday/today/tomorrow', () => {
  assert.equal(targetDay('10 Mar', { ...k, sandbox: false }), '2027-03-10');
  assert.equal(targetDay('11 Mar.', { ...k, sandbox: false }), '2027-03-11');
  assert.equal(targetDay('9 Mar', { ...k, sandbox: false }), '2027-03-09');
  assert.equal(targetDay('1 Mar', { ...k, sandbox: false }), null); // locked day
  assert.equal(targetDay('Python Learning.', { ...k, sandbox: false }), null);
});

test('beta: only the note dated "today" is used and it lands on the day you are viewing', () => {
  const o = { today: '2026-12-29', sandbox: true, focus: '2027-01-03' };
  assert.equal(targetDay('29 Dec', o), '2027-01-03');
  assert.equal(targetDay('25 Dec.', o), null);
});

test('cleanPayload only accepts well-formed notes', () => {
  assert.deepEqual(cleanPayload({ notes: [{ text: 'a' }, { text: 5 }, null] }), [{ text: 'a' }]);
  assert.deepEqual(cleanPayload(null), []);
  assert.deepEqual(cleanPayload({ notes: 'x' }), []);
});

test('pasting just the tasks keeps every task (nothing is mistaken for a heading)', () => {
  assert.deepEqual(parseNote('1. Python Day 9 - continue.\n2. Python Day 10.\n3. aiops better understanding.\n4. list things that can be added to resume.').items,
    ['Python Day 9 - continue.', 'Python Day 10.', 'aiops better understanding.', 'list things that can be added to resume.']);
  assert.equal(parseNote('1. a\n2. b').title, '');
  assert.deepEqual(parseNote('hello').items, ['hello']); // a single line is a task
  assert.deepEqual(parseNote('write report\nreview pr').items, ['write report', 'review pr']); // plain lines, no heading
  assert.deepEqual(parseNote('1) first\n2) second').items, ['first', 'second']);
});

test('a heading is skipped: a date, or any plain line above a numbered list', () => {
  assert.deepEqual(parseNote('30 Dec.\n1. a\n2. b').items, ['a', 'b']);
  assert.deepEqual(parseNote('Work tasks\n1. a\n2. b').items, ['a', 'b']);
  assert.equal(parseNote('Work tasks\n1. a').title, 'Work tasks');
  assert.deepEqual(parseNote('30 Dec.\nwrite report\nreview pr').items, ['write report', 'review pr']); // date heading over plain lines
  assert.deepEqual(parseNote('30 Dec.').items, []); // a date alone is just a heading
});
