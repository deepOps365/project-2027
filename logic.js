// 2027 — pure logic. No DOM, no storage. Everything (win/loss at every level) is
// DERIVED from what was ticked on which day, so editing a tick fixes everything above it.
//
// Vocabulary: internally a level is 'crossed' (= a WIN, shown as W + green tick) or
// 'lost' (= a LOSS, shown as L + red cross). 'open' = in progress, 'future' = not started.

export const YEAR = 2027;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MON3 = MONTHS.map((m) => m.slice(0, 3));
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const LEVELS = ['day', 'week', 'month', 'year'];

// The fixed daily checklist. Each task has a short name, an emoji, a colour (hue) and a one/two-line description
// (that's where the old "(7.5-8 hrs minimum)" style details live). "Work" has subtasks: today's work items;
// `min` of them done = Work is done.
export const DEFAULT_TASKS = [
  { id: 'sleep', text: 'Sleep', icon: '🌙', hue: 245, desc: 'Get at least 7.5–8 hours. Phone down, lights out on time. Everything else runs better on a rested brain.' },
  { id: 'health', text: 'Health', icon: '💪', hue: 8, desc: 'Move your body once today: a walk, meditation or the gym. Any one of the three counts.' },
  { id: 'reading', text: 'Reading', icon: '📖', hue: 32, desc: 'Read one page of the Daily Stoic and let it sit with you for the rest of the day.' },
  { id: 'gk', text: 'GK / Current affairs', icon: '🌍', hue: 190, desc: "Catch up on today's news and learn one new thing about the world. Stay curious." },
  { id: 'learning', text: 'Learning', icon: '🚀', hue: 275, desc: 'Level up with DevOps or any new skill. A small, focused session every single day compounds fast.' },
  { id: 'work', text: 'Work', icon: '💼', hue: 215, desc: 'Plan up to 5 tasks for the day below, or pull them in from Keep. Finish 3 and Work ticks itself.', sub: { min: 3, keep: true } },
  { id: 'screen', text: 'Screen time', icon: '📵', hue: 150, desc: "Keep today's total screen time under 4 hours. Check Screen Time on your phone before you tick this." },
  { id: 'abstain', text: 'Abstinence', icon: '🛡️', hue: 345, desc: 'Practise self-control today. Say no to the urge, one day at a time, and build a stronger you.' },
];
// The first version named these with the details in brackets. If a saved task still has that exact old name, tidy it.
const OLD_NAMES = {
  sleep: 'Sleep (7.5–8 hrs minimum)',
  health: 'Health (walk, meditation or gym)',
  reading: 'Reading (1 page, Daily Stoic)',
  gk: 'GK / Current affairs (daily updates)',
  learning: 'Learning (DevOps or a new skill)',
  screen: 'Screen time (under 4 hrs)',
  abstain: 'Abstinence (self-control)',
};
export const MAX_DESC = 200;
export const cleanIcon = (v, fallback = '✨') => (typeof v === 'string' && v.trim() ? Array.from(v.trim()).slice(0, 8).join('') : fallback);
export const DEFAULT_RULES = { dayMin: 5, weekMin: 4, monthMin: 3, yearMin: 9 };
export const MAX_TASKS = 8;
export const MAX_SUBS = 20;
export const DATA_VERSION = 2;

// ---------- dates (ISO 'YYYY-MM-DD' strings sort correctly as text) ----------
const pad = (n) => String(n).padStart(2, '0');
export const key = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`; // m is 0-based
export function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return { y, m: m - 1, d };
}
export const todayKey = (date = new Date()) => key(date.getFullYear(), date.getMonth(), date.getDate());
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export function addDays(k, n) {
  const { y, m, d } = parseKey(k);
  const dt = new Date(y, m, d + n);
  return key(dt.getFullYear(), dt.getMonth(), dt.getDate());
}
export function weekdayOf(k) {
  const { y, m, d } = parseKey(k);
  return new Date(y, m, d).getDay();
}
export function daysBetween(a, b) {
  const pa = parseKey(a), pb = parseKey(b);
  return Math.round((Date.UTC(pb.y, pb.m, pb.d) - Date.UTC(pa.y, pa.m, pa.d)) / 86400000);
}
export const FIRST_DAY = key(YEAR, 0, 1);
export const LAST_DAY = key(YEAR, 11, 31);
export const clampKey = (k) => (k < FIRST_DAY ? FIRST_DAY : k > LAST_DAY ? LAST_DAY : k);
export const inYear = (k) => k >= FIRST_DAY && k <= LAST_DAY;

// Weeks are always 7 days: days 1-7, 8-14, 15-21, 22-28 are Weeks 1-4 of the month.
// Days 29-31 (when the month has them) form a short bonus "Week X". It can be won
// (more than half its days) but does not count towards the month's "3 of 4 weeks".
export const EXTRA = 4;
export const hasExtra = (m) => daysInMonth(YEAR, m) > 28;
export const weekIndex = (dayOfMonth) => (dayOfMonth > 28 ? EXTRA : Math.floor((dayOfMonth - 1) / 7));
export const weekLabel = (w) => (w === EXTRA ? 'Week X' : `Week ${w + 1}`);
export function weekRange(m, w) {
  const start = w * 7 + 1;
  const end = w === EXTRA ? daysInMonth(YEAR, m) : start + 6;
  return { start, end };
}
export function weekDays(m, w) {
  const { start, end } = weekRange(m, w);
  const out = [];
  for (let d = start; d <= end; d++) out.push(key(YEAR, m, d));
  return out;
}
/** Every week in calendar order, including bonus Week X's. Used for prev/next navigation. */
export function weekList() {
  const out = [];
  for (let m = 0; m < 12; m++) {
    for (let w = 0; w < 4; w++) out.push({ m, w });
    if (hasExtra(m)) out.push({ m, w: EXTRA });
  }
  return out;
}

// ---------- data shape ----------
const emptyStore = () => ({ log: {}, subs: {} });

export function defaults() {
  return {
    v: DATA_VERSION,
    tasks: DEFAULT_TASKS.map((t) => ({ ...t, ...(t.sub ? { sub: { ...t.sub } } : {}) })),
    rules: { ...DEFAULT_RULES },
    log: {}, // manual ticks: { 'YYYY-MM-DD': [taskId, ...] }
    subs: {}, // subtasks: { 'YYYY-MM-DD': { [taskId]: [{ id, text, done, ts, src?, del? }] } }
    ts: { cfg: 0, tick: {} }, // last-change times, used to merge phone + laptop without losing anything
    beta: emptyStore(), // practice data (never synced)
  };
}

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

function normLog(rawLog) {
  const log = {};
  if (rawLog && typeof rawLog === 'object') {
    for (const [k, ids] of Object.entries(rawLog)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(ids) && ids.length) log[k] = [...new Set(ids.filter((x) => typeof x === 'string'))];
    }
  }
  return log;
}
const RAW_SUBS_CAP = 60; // live subtasks (max 20) plus tombstones
function normSubs(rawSubs) {
  const subs = {};
  if (rawSubs && typeof rawSubs === 'object') {
    for (const [k, byTask] of Object.entries(rawSubs)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !byTask || typeof byTask !== 'object') continue;
      const out = {};
      for (const [tid, list] of Object.entries(byTask)) {
        if (!Array.isArray(list)) continue;
        const clean = list
          .filter((x) => x && typeof x.id === 'string' && typeof x.text === 'string' && x.text.trim())
          .slice(0, RAW_SUBS_CAP)
          .map((x) => ({
            id: x.id,
            text: x.text.trim().slice(0, 120),
            done: !!x.done,
            ts: Number.isFinite(Number(x.ts)) ? Number(x.ts) : 0,
            ...(x.src ? { src: String(x.src).slice(0, 12) } : {}),
            ...(x.del === 'u' || x.del === 'k' ? { del: x.del } : {}),
          }));
        if (clean.length) out[tid] = clean;
      }
      if (Object.keys(out).length) subs[k] = out;
    }
  }
  return subs;
}
function normTs(raw) {
  const tick = {};
  if (raw && typeof raw.tick === 'object' && raw.tick) {
    for (const [key, v] of Object.entries(raw.tick)) if (/^\d{4}-\d{2}-\d{2}\|[\w-]{1,40}$/.test(key) && Number.isFinite(Number(v)) && Number(v) > 0) tick[key] = Number(v);
  }
  return { cfg: raw && Number.isFinite(Number(raw.cfg)) ? Math.max(0, Number(raw.cfg)) : 0, tick };
}

export function normalize(raw) {
  const base = defaults();
  if (!raw || typeof raw !== 'object') return base;
  const log = normLog(raw.log);
  // v1 (the first 6 placeholder tasks) is migrated: keep any ticks, adopt the fixed checklist.
  if (raw.v !== DATA_VERSION) return { ...base, log };

  let keepSeen = false;
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && t.text.trim())
        .slice(0, MAX_TASKS)
        .map((t) => {
          const def = DEFAULT_TASKS.find((d) => d.id === t.id);
          let text = t.text.trim().slice(0, 60);
          if (def && OLD_NAMES[t.id] === text) text = def.text;
          const task = {
            id: t.id,
            text,
            icon: cleanIcon(t.icon, def ? def.icon : '✨'),
            desc: typeof t.desc === 'string' ? t.desc.trim().slice(0, MAX_DESC) : def ? def.desc : '',
          };
          if (typeof t.hue === 'number' && Number.isFinite(t.hue)) task.hue = ((Math.round(t.hue) % 360) + 360) % 360;
          else if (def) task.hue = def.hue;
          if (t.sub && typeof t.sub === 'object') {
            const keep = !!t.sub.keep && !keepSeen;
            if (keep) keepSeen = true;
            task.sub = { min: clampInt(t.sub.min, 1, MAX_SUBS, 3), keep };
          }
          return task;
        })
    : base.tasks;
  const r = raw.rules || {};
  const rules = {
    dayMin: clampInt(r.dayMin, 1, MAX_TASKS, DEFAULT_RULES.dayMin),
    weekMin: clampInt(r.weekMin, 1, 7, DEFAULT_RULES.weekMin),
    monthMin: clampInt(r.monthMin, 1, 4, DEFAULT_RULES.monthMin),
    yearMin: clampInt(r.yearMin, 1, 12, DEFAULT_RULES.yearMin),
  };
  const b = raw.beta && typeof raw.beta === 'object' ? raw.beta : {};
  return {
    v: DATA_VERSION,
    tasks: tasks.length ? tasks : base.tasks,
    rules,
    log,
    subs: normSubs(raw.subs),
    ts: normTs(raw.ts),
    beta: { log: normLog(b.log), subs: normSubs(b.subs) },
    ...(typeof raw.practice === 'boolean' ? { practice: raw.practice } : {}),
  };
}

/** Edit how a task looks: emoji and description (always allowed), and its name (the caller decides when). */
export function setTaskMeta(data, id, { icon, desc, text, subMin } = {}) {
  return {
    ...data,
    tasks: data.tasks.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t };
      if (icon !== undefined) next.icon = cleanIcon(icon, t.icon);
      if (desc !== undefined) next.desc = String(desc).trim().slice(0, MAX_DESC);
      if (text !== undefined && String(text).trim()) next.text = String(text).trim().slice(0, 60);
      if (subMin !== undefined && t.sub) next.sub = { ...t.sub, min: clampInt(subMin, 1, MAX_SUBS, t.sub.min) };
      return next;
    }),
  };
}

// ---------- editing (all immutable; `sandbox` = the beta/practice copy) ----------
// Real edits also stamp a time, so two devices can be merged later without losing anything.
function edit(data, sandbox, fn) {
  if (sandbox) {
    const b = data.beta || emptyStore();
    const next = fn({ log: { ...b.log }, subs: { ...b.subs }, tick: {} });
    return { ...data, beta: { log: next.log, subs: next.subs } };
  }
  const next = fn({ log: { ...data.log }, subs: { ...data.subs }, tick: { ...(data.ts?.tick || {}) } });
  return { ...data, log: next.log, subs: next.subs, ts: { cfg: data.ts?.cfg || 0, tick: next.tick } };
}
export const storeOf = (data, sandbox) => (sandbox ? data.beta || emptyStore() : data);
export const hasBetaData = (data) => !!data.beta && (Object.keys(data.beta.log).length > 0 || Object.keys(data.beta.subs).length > 0);
export const clearBeta = (data) => ({ ...data, beta: emptyStore() });
/** Stamp "the checklist/rules changed now" (so it wins a sync). */
export const touchCfg = (data, now = Date.now()) => ({ ...data, ts: { cfg: now, tick: data.ts?.tick || {} } });

/**
 * Beta mode = a practice copy of the calendar: every day editable, nothing counts, separate data.
 * You choose it with the toggle (data.practice). Until you've ever chosen, it's on before 1 Jan and off after.
 */
export const betaOn = (data, today) => (typeof data.practice === 'boolean' ? data.practice : today < FIRST_DAY);
/** The checklist and the rules can be changed in beta mode, and any time before the year starts. */
export const canEditSetup = (data, today) => betaOn(data, today) || today < FIRST_DAY;

export function toggleTask(data, k, id, sandbox = false, now = Date.now()) {
  return edit(data, sandbox, (s) => {
    const cur = s.log[k] || [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (next.length) s.log[k] = next;
    else delete s.log[k];
    s.tick[`${k}|${id}`] = now;
    return s;
  });
}

const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const normText = (t) => t.toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!\s]+$/, '').trim();
/** Subtasks you can see (deleted ones stay in the list as tombstones so a deletion can sync). */
export const liveSubs = (list) => (list || []).filter((x) => !x.del);

function setSubs(s, k, tid, list) {
  let l = list;
  if (l.length > RAW_SUBS_CAP) { // too many tombstones: drop the oldest ones
    const dead = l.filter((x) => x.del).sort((a, b) => a.ts - b.ts);
    const drop = new Set(dead.slice(0, l.length - RAW_SUBS_CAP));
    l = l.filter((x) => !drop.has(x));
  }
  const day = { ...(s.subs[k] || {}) };
  if (l.length) day[tid] = l;
  else delete day[tid];
  if (Object.keys(day).length) s.subs[k] = day;
  else delete s.subs[k];
  return s;
}
export function addSub(data, k, tid, text, sandbox = false, gen = newId, now = Date.now()) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!t) return data;
  return edit(data, sandbox, (s) => {
    const raw = s.subs[k]?.[tid] || [];
    const live = liveSubs(raw);
    if (live.length >= MAX_SUBS || live.some((x) => normText(x.text) === normText(t))) return s;
    return setSubs(s, k, tid, [...raw, { id: gen(), text: t, done: false, ts: now }]);
  });
}
export function toggleSub(data, k, tid, sid, sandbox = false, now = Date.now()) {
  return edit(data, sandbox, (s) => setSubs(s, k, tid, (s.subs[k]?.[tid] || []).map((x) => (x.id === sid && !x.del ? { ...x, done: !x.done, ts: now } : x))));
}
export function removeSub(data, k, tid, sid, sandbox = false, now = Date.now()) {
  return edit(data, sandbox, (s) => setSubs(s, k, tid, (s.subs[k]?.[tid] || []).map((x) => (x.id === sid && !x.del ? { ...x, del: 'u', ts: now } : x))));
}
/**
 * Keep is the source of truth for WHAT the tasks are; this app is the source of truth for whether they're DONE.
 * New lines are added; lines you deleted in Keep disappear unless you already finished them; things you typed
 * here by hand are never touched; and a line you removed here yourself does not come back.
 */
export function mergeSubs(data, k, tid, items, sandbox = false, gen = newId, now = Date.now()) {
  const wanted = items.map((x) => String(x).replace(/\s+/g, ' ').trim().slice(0, 120)).filter(Boolean).slice(0, MAX_SUBS);
  return edit(data, sandbox, (s) => {
    const cur = s.subs[k]?.[tid] || [];
    const keepSet = new Set(wanted.map(normText));
    let changed = false;
    let next = cur.map((x) => {
      if (!x.del && x.src === 'keep' && !x.done && !keepSet.has(normText(x.text))) { changed = true; return { ...x, del: 'k', ts: now }; }
      return x;
    });
    const userDeleted = new Set(next.filter((x) => x.del === 'u').map((x) => normText(x.text)));
    const have = new Set(liveSubs(next).map((x) => normText(x.text)));
    let live = liveSubs(next).length;
    for (const w of wanted) {
      const n = normText(w);
      if (have.has(n) || userDeleted.has(n) || live >= MAX_SUBS) continue;
      next = [...next, { id: gen(), text: w, done: false, src: 'keep', ts: now }];
      have.add(n); live++; changed = true;
    }
    return changed ? setSubs(s, k, tid, next) : s;
  });
}

// ---------- syncing two devices ----------
/** What goes to the cloud: everything real. Beta data and the beta switch stay on the device. */
export const toRemote = (data) => ({ v: DATA_VERSION, tasks: data.tasks, rules: data.rules, log: data.log, subs: data.subs, ts: data.ts });

function mergeSubLists(a, b) {
  const byId = new Map();
  for (const x of [...a, ...b]) {
    const have = byId.get(x.id);
    if (!have || x.ts > have.ts || (x.ts === have.ts && x.del && !have.del)) byId.set(x.id, x);
  }
  // order: the first list's order, then anything only the other had (oldest first)
  const seen = new Set(a.map((x) => x.id));
  const order = [...a.map((x) => x.id), ...b.filter((x) => !seen.has(x.id)).sort((p, q) => p.ts - q.ts).map((x) => x.id)];
  let list = [...new Set(order)].map((id) => byId.get(id));
  // two devices may have added the same line independently: keep one (a finished one, else the lowest id)
  const keepFor = new Map();
  for (const x of list.filter((y) => !y.del)) {
    const n = normText(x.text);
    const cur = keepFor.get(n);
    if (!cur || (x.done && !cur.done) || (x.done === cur.done && x.id < cur.id)) keepFor.set(n, x);
  }
  list = list.filter((x) => x.del || keepFor.get(normText(x.text)) === x);
  return list.slice(0, RAW_SUBS_CAP);
}

/**
 * Merge a remote copy into the local one. Nothing is lost: every tick and every subtask carries a time and the
 * newer change wins; deletions are remembered; the checklist/rules follow whichever side was edited last.
 * Local beta data and the beta switch are kept as they are.
 */
export function mergeData(local, remote) {
  const A = normalize(local);
  const B = normalize(remote);
  const out = { ...A };
  // checklist + rules
  if (B.ts.cfg > A.ts.cfg) { out.tasks = B.tasks; out.rules = B.rules; }
  // manual ticks, one (day, task) at a time
  const keys = new Set([...Object.keys(A.ts.tick), ...Object.keys(B.ts.tick)]);
  for (const src of [A.log, B.log]) for (const [k, ids] of Object.entries(src)) for (const id of ids) keys.add(`${k}|${id}`);
  const log = {}, tick = {};
  for (const key of keys) {
    const [k, id] = key.split('|');
    const lt = A.ts.tick[key] || 0, rt = B.ts.tick[key] || 0;
    const lon = !!A.log[k]?.includes(id), ron = !!B.log[k]?.includes(id);
    const on = lt > rt ? lon : rt > lt ? ron : lon || ron; // equal times (old data): keep a tick if either side has it
    if (Math.max(lt, rt) > 0) tick[key] = Math.max(lt, rt);
    if (on) (log[k] ||= []).push(id);
  }
  // subtasks
  const subs = {};
  for (const k of new Set([...Object.keys(A.subs), ...Object.keys(B.subs)])) {
    for (const tid of new Set([...Object.keys(A.subs[k] || {}), ...Object.keys(B.subs[k] || {})])) {
      const list = mergeSubLists(A.subs[k]?.[tid] || [], B.subs[k]?.[tid] || []);
      if (list.length) (subs[k] ||= {})[tid] = list;
    }
  }
  return { ...out, log, subs, ts: { cfg: Math.max(A.ts.cfg, B.ts.cfg), tick } };
}

// ---------- the engine ----------
function aggregate(kind, children, min, extra) {
  const need = Math.min(min, children.length);
  let crossed = 0, lost = 0, open = 0, future = 0;
  for (const c of children) {
    if (c.state === 'crossed') crossed++;
    else if (c.state === 'lost') lost++;
    else if (c.state === 'open') open++;
    else future++;
  }
  let state;
  if (crossed >= need) state = 'crossed';
  else if (crossed + open + future < need) state = 'lost';
  else if (crossed + lost + open > 0) state = 'open';
  else state = 'future';
  return { kind, ...extra, children, crossed, lost, open, future, need, count: children.length, state };
}

/**
 * sandbox=true is the beta/practice mode: every day of 2027 can be edited, nothing is ever "lost",
 * and the practice ticks live in `data.beta` (wiped on 1 Jan).
 */
export function createEngine(data, today, { sandbox = false } = {}) {
  const store = storeOf(data, sandbox);
  const total = data.tasks.length;
  const need = Math.max(1, Math.min(data.rules.dayMin, total));

  const subs = (k, tid) => liveSubs(store.subs[k]?.[tid]);
  function subProgress(k, task) {
    const list = subs(k, task.id);
    const done = list.filter((s) => s.done).length;
    return { list, done, count: list.length, need: Math.min(task.sub?.min || 1, list.length) };
  }
  // Which tasks count as done on day k. A task with subtasks is done automatically once enough of them
  // are done; a manual tick only counts for such a task while it has no subtasks at all.
  function doneIds(k) {
    const ids = new Set(store.log[k] || []);
    for (const t of data.tasks) {
      if (!t.sub) continue;
      const p = subProgress(k, t);
      if (p.count > 0) {
        if (p.done >= p.need) ids.add(t.id);
        else ids.delete(t.id);
      }
    }
    return new Set(data.tasks.filter((t) => ids.has(t.id)).map((t) => t.id));
  }

  function day(k) {
    if (sandbox) {
      const ids = inYear(k) ? doneIds(k) : new Set();
      const done = ids.size;
      return { kind: 'day', key: k, done, need, total, doneIds: ids, state: done >= need ? 'crossed' : 'future', isToday: false, isPast: false, isFuture: false, editable: inYear(k) };
    }
    const isFuture = k > today;
    const ids = isFuture ? new Set() : doneIds(k);
    const done = ids.size;
    let state;
    if (isFuture) state = 'future';
    else if (done >= need) state = 'crossed';
    else if (k < today) state = 'lost';
    else state = 'open';
    return {
      kind: 'day', key: k, done, need, total, doneIds: ids, state,
      isToday: k === today, isPast: k < today, isFuture,
      editable: k <= today && k >= addDays(today, -1) && inYear(k), // today + yesterday
    };
  }
  const bonusNeed = (n) => Math.max(1, Math.ceil(n / 2));
  function week(m, w) {
    const days = weekDays(m, w).map(day);
    return w === EXTRA
      ? aggregate('week', days, bonusNeed(days.length), { m, w, bonus: true })
      : aggregate('week', days, data.rules.weekMin, { m, w, bonus: false });
  }
  function month(m) {
    const agg = aggregate('month', [0, 1, 2, 3].map((w) => week(m, w)), data.rules.monthMin, { m });
    agg.extra = hasExtra(m) ? week(m, EXTRA) : null;
    return agg;
  }
  const year = () => aggregate('year', MONTHS.map((_, m) => month(m)), data.rules.yearMin, {});

  function streaks() {
    const last = sandbox ? LAST_DAY : today > LAST_DAY ? LAST_DAY : today;
    if (last < FIRST_DAY) return { current: 0, best: 0, daysCrossed: 0, daysLost: 0 };
    let run = 0, best = 0, daysCrossed = 0, daysLost = 0;
    for (let k = FIRST_DAY; k <= last; k = addDays(k, 1)) {
      const s = day(k).state;
      if (s === 'crossed') { run++; daysCrossed++; best = Math.max(best, run); }
      else if (s === 'open') { /* today still pending: keep the chain alive */ }
      else { run = 0; if (s === 'lost') daysLost++; }
    }
    return { current: sandbox ? best : run, best, daysCrossed, daysLost };
  }

  /** How a single task is going: consecutive days done and total days done. `ref` = the day you're looking at (beta only). */
  function taskStats(id, ref) {
    const last = sandbox ? LAST_DAY : today > LAST_DAY ? LAST_DAY : today;
    if (last < FIRST_DAY) return { streak: 0, total: 0 };
    let total = 0;
    for (let k = FIRST_DAY; k <= last; k = addDays(k, 1)) if (doneIds(k).has(id)) total++;
    let k = sandbox ? clampKey(ref || FIRST_DAY) : last;
    if (!doneIds(k).has(id)) k = addDays(k, -1); // a pending today doesn't break the streak
    let streak = 0;
    while (k >= FIRST_DAY && doneIds(k).has(id)) { streak++; k = addDays(k, -1); }
    return { streak, total };
  }

  return { need, total, sandbox, subs, subProgress, doneIds, day, week, month, year, streaks, taskStats };
}

export function focusFor(today) {
  return clampKey(today);
}
