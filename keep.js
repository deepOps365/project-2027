// Reading a Google Keep note (pure functions, no DOM).
// Your note looks like:   "25 Dec."  /  1. first task  /  2. second task  /  (blank)  /  10 to 11 - walk ...
// The title is the date, the NUMBERED list is the work tasks, the time-blocks below are ignored.

import { addDays, daysInMonth, inYear, key, YEAR } from './logic.js';

const NAMES = { jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11 };

/** "25 Dec." "Dec 7." "12 Dec" "21st December" "5/1" "2027-01-05"  ->  { m: 0-based month, d } or null. */
export function parseTitleDate(title) {
  if (typeof title !== 'string') return null;
  const s = title.toLowerCase().replace(/,/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[.:;]+/g, ' ').replace(/\s+/g, ' ').trim();
  const mon = (w) => (w in NAMES ? NAMES[w] : -1);
  const ok = (m, d) => (m >= 0 && m < 12 && d >= 1 && d <= daysInMonth(YEAR, m) ? { m, d } : null);
  let r;
  if ((r = s.match(/^(\d{1,2}) ([a-z]+)(?: \d{4})?$/))) return ok(mon(r[2]), Number(r[1]));
  if ((r = s.match(/^([a-z]+) (\d{1,2})(?: \d{4})?$/))) return ok(mon(r[1]), Number(r[2]));
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ok(Number(r[2]) - 1, Number(r[3]));
  if ((r = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?$/))) return ok(Number(r[2]) - 1, Number(r[1])); // dd/mm
  return null;
}

const TIME_BLOCK = /^\d{1,2}([:.]\d{2})?\s*(am|pm)?\s*(to|-|–|—)\s*\d{1,2}/i;
const clean = (t) => t.replace(/^[-*•☐☑✓]\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 120);

/**
 * { title, items } from pasted text. Takes the numbered list (skipping a heading above it, if there is one).
 * No numbered list? Falls back to plain lines (skipping time-blocks and Keep's "…" truncation marks).
 */
export function parseNote(text) {
  const all = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!all.length) return { title: '', items: [] };
  const numbered = (l) => /^\d{1,2}\s*[.)]\s+\S/.test(l) && !TIME_BLOCK.test(l);
  // The first line is a HEADING (and is skipped) only when it isn't itself a task: a date like "30 Dec.", or any
  // plain line sitting above a numbered list. If you paste just the tasks, nothing is thrown away.
  const first = all[0];
  const hasHeading = !numbered(first) && (parseTitleDate(first) !== null || all.slice(1).some(numbered));
  const title = hasHeading ? first : '';
  const body = (hasHeading ? all.slice(1) : all).filter((l) => !/^(\.{2,}|…)$/.test(l));

  const items = [];
  let started = false;
  for (const l of body) {
    const m = l.match(/^\d{1,2}\s*[.)]\s+(.+)$/);
    if (m && !TIME_BLOCK.test(l)) { started = true; items.push(clean(m[1])); }
    else if (started) break; // list ended (e.g. the time-blocks begin)
  }
  if (!items.length) {
    for (const l of body) if (!TIME_BLOCK.test(l)) items.push(clean(l));
  }
  return { title, items: items.filter(Boolean).slice(0, 20) };
}

/**
 * Where should a note go? `today` is the app's date (YYYY-MM-DD).
 * - Real year: the note's own date in 2027, but only for yesterday/today/tomorrow (older days are locked).
 * - Beta (before 1 Jan): practice mode, so today's dated note lands on the day you're looking at.
 */
export function targetDay(title, { today, sandbox, focus }) {
  const d = parseTitleDate(title);
  if (!d) return null;
  if (sandbox) {
    const t = today.split('-').map(Number);
    return d.m === t[1] - 1 && d.d === t[2] ? focus : null;
  }
  const k = key(YEAR, d.m, d.d);
  return k >= addDays(today, -1) && k <= addDays(today, 1) ? k : null;
}

/** Same idea for a note we already know the date of (the extension tells us which calendar day it found it on). */
export function targetForDate(dateKey, { today, sandbox, focus }) {
  if (typeof dateKey !== 'string') return null;
  if (sandbox) return dateKey === today ? focus : null;
  return inYear(dateKey) && dateKey >= addDays(today, -1) && dateKey <= addDays(today, 1) ? dateKey : null;
}

/** Validates what the browser extension / the cloud gives us. */
export function cleanPayload(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.notes)) return [];
  return p.notes
    .filter((n) => n && typeof n.text === 'string' && n.text.length < 20000)
    .slice(0, 6)
    .map((n) => ({ text: n.text, ...(typeof n.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date) ? { date: n.date } : {}) }));
}
