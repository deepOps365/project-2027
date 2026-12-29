import * as L from './logic.js';
import { parseNote, targetDay, targetForDate, cleanPayload } from './keep.js';
import { createSync, DEFAULT_REPO } from './sync.js';

// ---------------------------------------------------------------- storage
const params = new URLSearchParams(location.search);
const override = params.get('today'); // dev/testing: ?today=2027-03-10 (uses a separate scratch save)
const FAKE_TODAY = /^\d{4}-\d{2}-\d{2}$/.test(override || '') ? override : null;
const STORE_KEY = FAKE_TODAY ? 'year2027.v1.test' : 'year2027.v1';

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? L.normalize(JSON.parse(raw)) : L.defaults();
  } catch {
    return L.defaults();
  }
}
function persist({ sync = true } = {}) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    toast("Couldn't save — storage is blocked or full. Export a backup in ⚙.");
    return false;
  }
  if (sync) scheduleSync();
  return true;
}

// ---------------------------------------------------------------- state
let data = load();
let today = FAKE_TODAY || L.todayKey();
let view = { level: 'day', focus: L.focusFor(today) };
let eng;
let refocus = null; // task id whose "add subtask" box should get focus after the next render
const fresh = new Set(); // seeds of marks that should be drawn with animation once

/** Beta mode (a toggle): a practice copy of the calendar. Everything is editable, nothing is lost, nothing counts. */
const isBeta = () => L.betaOn(data, today);
const canEditSetup = () => L.canEditSetup(data, today);

const $ = (s) => document.querySelector(s);
const main = $('#view');
const sheet = $('#sheet');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

const keepTask = () => data.tasks.find((t) => t.sub && t.sub.keep) || null;

// ---------------------------------------------------------------- bits
// Hand-drawn marks: a green tick for a WIN (W), a red cross for a LOSS (L).
function mark(seed, kind, wide = false) {
  const win = kind === 'W';
  const rot = (hash(seed) % 9) - 4;
  const draw = fresh.has(seed) ? ' draw' : '';
  const paths = win
    ? wide ? ['M76 140 C100 164 124 190 152 222', 'M152 222 C196 150 262 86 346 40'] : ['M16 54 C24 62 32 70 40 80', 'M40 80 C54 56 68 38 87 20']
    : wide ? ['M30 32 C120 92 262 170 372 236', 'M374 26 C282 92 132 172 26 240'] : ['M18 20 C34 38 60 64 83 83', 'M84 17 C64 40 40 66 17 84'];
  return `<svg class="mk ${win ? 'w' : 'l'}${draw}" style="--rot:${rot}deg" viewBox="0 0 ${wide ? '400 266' : '100 100'}" aria-hidden="true">${paths.map((p) => `<path d="${p}" pathLength="1"/>`).join('')}</svg>`;
}
const stateMark = (seed, state, wide = false) => (state === 'crossed' ? mark(seed, 'W', wide) : state === 'lost' ? mark(seed, 'L', wide) : '');
const wlChip = (state) => (state === 'crossed' ? '<i class="wl w">W</i>' : state === 'lost' ? '<i class="wl l">L</i>' : '');

const pick = (arr, seed) => arr[hash(seed) % arr.length];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtDay = (k) => {
  const { m, d } = L.parseKey(k);
  return `${L.WEEKDAYS[L.weekdayOf(k)]} ${d} ${L.MON3[m]}`;
};
const relDay = (k) => {
  const n = L.daysBetween(today, k);
  return n === 0 ? 'Today' : n === -1 ? 'Yesterday' : n === 1 ? 'Tomorrow' : null;
};
const firstDayOfWeekOrToday = (m, w) => {
  const days = L.weekDays(m, w);
  return days.includes(today) ? today : days[0];
};
const firstDayOfMonthOrToday = (m) => (L.inYear(today) && L.parseKey(today).m === m ? today : L.key(L.YEAR, m, 1));
const daysToStart = () => L.daysBetween(today, L.FIRST_DAY);
const sub = (k, tid) => eng.subs(k, tid);
const hueOf = (t) => (typeof t.hue === 'number' ? t.hue : hash(t.id) % 360);
let bounce = null; // task id whose emoji should hop once after the next render (it was just ticked)

// ---------------------------------------------------------------- views
function dayCell(info, { wd = false, ct = false } = {}) {
  const { d } = L.parseKey(info.key);
  const cls = ['cell', info.state, info.isToday ? 'today' : ''].join(' ');
  const showCt = ct && (info.done > 0 || info.state === 'lost' || info.isToday);
  return `<button class="${cls}" data-go="day" data-key="${info.key}" aria-label="${fmtDay(info.key)}, ${info.state === 'crossed' ? 'win' : info.state === 'lost' ? 'loss' : info.state}">
    ${wlChip(info.state)}
    ${wd ? `<span class="wd">${L.WEEKDAYS[L.weekdayOf(info.key)]}</span>` : ''}
    <span class="dn">${d}</span>
    ${showCt ? `<span class="ct">${info.done}/${info.total}</span>` : ''}
    ${stateMark(info.key, info.state)}
  </button>`;
}

function rung(label, subLabel, agg, unit, level, key, seed) {
  const n = agg.kind === 'day' ? agg.done : agg.crossed;
  const pct = Math.round((Math.min(n, agg.need) / agg.need) * 100);
  return `<button class="rung ${agg.state}" data-go="${level}" data-key="${key}">
    <span class="nm"><b>${esc(label)}</b>${esc(subLabel)}</span>
    <span class="bar"><i style="width:${pct}%"></i></span>
    <span class="ct">${n}/${agg.need} ${unit}</span>
    <span class="mark">${stateMark(seed, agg.state)}</span>
  </button>`;
}

function dayMessage(info) {
  const k = info.key;
  if (info.isFuture) {
    const n = L.daysBetween(today, k);
    return { t: n === 1 ? "Tomorrow's page is blank. Sleep well." : `${plural(n, 'day')} to go. This page is waiting.`, hot: false };
  }
  if (info.state === 'crossed') {
    const extra = info.done - info.need;
    const base = pick(['W. Clean.', 'Marker down. Take the W.', 'That’s today, won.', 'Another W on the board.'], k);
    return { t: extra > 0 ? `${base} (+${extra} bonus)` : base, hot: true };
  }
  if (info.state === 'lost') return { t: pick(['L. Take it on the chin. Tomorrow starts clean.', 'That’s an L. The next page is blank.'], k), hot: false };
  const left = info.need - info.done;
  if (info.done === 0) return { t: pick([`${info.need} of ${info.total} wins the day.`, 'Fresh page. Pick one and start.'], k), hot: false };
  if (left === 1) return { t: 'One more for the W.', hot: true };
  return { t: `${left} more for the W.`, hot: false };
}

function subBlock(t, k, editable) {
  const list = sub(k, t.id);
  const p = eng.subProgress(k, t);
  const rows = list
    .map(
      (s) => `<li class="subrow"><button class="subtask ${s.done ? 'on' : ''}" data-sub="${s.id}" data-tid="${t.id}" ${editable ? '' : 'disabled'} aria-pressed="${s.done}">
        <span class="box sm"><svg class="tick" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg></span><span class="txt">${esc(s.text)}</span>${s.src === 'keep' ? '<span class="src" title="From Google Keep">keep</span>' : ''}</button>
        ${editable ? `<button class="rm sm" data-subrm="${s.id}" data-tid="${t.id}" aria-label="Remove ${esc(s.text)}">✕</button>` : ''}</li>`
    )
    .join('');
  const hint = list.length === 0 ? `Add today's tasks. Finish ${t.sub.min} and ${esc(t.text)} ticks itself.` : `${p.done} of ${p.need} needed · ${list.length} added`;
  return `<div class="subs">
    ${rows ? `<ul class="sublist">${rows}</ul>` : ''}
    ${editable ? `<form class="subadd" data-tid="${t.id}"><input type="text" maxlength="120" placeholder="Add a task…" enterkeyhint="done" autocomplete="off" aria-label="Add a task to ${esc(t.text)}"><button type="submit" class="sbtn sm">Add</button></form>` : ''}
    <div class="subfoot"><span>${hint}</span>${editable && t.sub.keep ? '<button type="button" class="linkbtn" data-keepopen="1">Paste from Keep</button>' : ''}</div>
  </div>`;
}

function dayView() {
  const k = view.focus;
  const { m, d } = L.parseKey(k);
  const info = eng.day(k);
  const w = L.weekIndex(d);
  const wk = eng.week(m, w);
  const mo = eng.month(m);
  const yr = eng.year();
  const st = eng.streaks();
  const canEdit = info.editable;
  const rel = relDay(k);
  const msg = dayMessage(info);

  const pips = Array.from({ length: info.total }, (_, i) => `<span class="pip ${i < info.done ? 'on' : ''} ${i < info.need ? 'must' : ''}"></span>`).join('');
  const tasks = data.tasks
    .map((t) => {
      const on = info.doneIds.has(t.id);
      const p = t.sub ? eng.subProgress(k, t) : null;
      const auto = p && p.count > 0;
      return `<li class="tgroup"><div class="task ${on ? 'on' : ''} ${canEdit ? '' : 'locked'}" style="--h:${hueOf(t)}">
        <button class="tbox" data-task="${t.id}" ${canEdit && !auto ? '' : 'disabled'} aria-pressed="${on}" aria-label="${on ? 'Undo' : 'Mark done'}: ${esc(t.text)}">
          <span class="box"><svg class="tick" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg></span></button>
        <button class="tmain" data-info="${t.id}" aria-label="Details: ${esc(t.text)}">
          <span class="emo ${bounce === t.id ? 'hop' : ''}" aria-hidden="true">${esc(t.icon || '✨')}</span>
          <span class="txt">${esc(t.text)}</span>${auto ? `<span class="subct">${p.done}/${p.need}</span>` : ''}<span class="chev" aria-hidden="true">›</span></button></div>
        ${t.sub ? subBlock(t, k, canEdit) : ''}</li>`;
    })
    .join('');
  const lock = canEdit ? '' : info.isFuture ? 'Opens on the day.' : 'Locked. Only today and yesterday can be changed.';

  return `
  <div class="title">
    <button class="arrow" data-nav="-1" ${k <= L.FIRST_DAY ? 'disabled' : ''} aria-label="Previous day">‹</button>
    <h1>${fmtDay(k)}<small>${rel ? rel + ' · ' : ''}${L.MONTHS[m]} 2027</small></h1>
    <button class="arrow" data-nav="1" ${k >= L.LAST_DAY ? 'disabled' : ''} aria-label="Next day">›</button>
  </div>
  <section class="daycard ${info.state}">
    <div class="head">
      <span class="big">${d}</span>
      <span class="when"><b>${L.WEEKDAYS_LONG[L.weekdayOf(k)]}</b>${info.done}/${info.need} to win</span>
      <span class="pips" aria-hidden="true">${pips}</span>
    </div>
    <ul class="tasks">${tasks}</ul>
    ${lock ? `<div class="lockline">${lock}</div>` : ''}
    ${info.state === 'crossed' || info.state === 'lost' ? `<div class="xwrap wide">${stateMark(k, info.state, true)}</div>` : ''}
  </section>
  <div class="msg ${msg.hot ? 'hot' : ''}">${esc(msg.t)}</div>
  <div class="chips">
    <span class="chip fire">🔥 <b>${st.current}</b> ${isBeta() ? 'best chain' : 'day streak'}</span>
    <span class="chip"><b class="gw">${st.daysCrossed}</b> W</span>
    ${isBeta() ? '' : `<span class="chip"><b class="rl">${st.daysLost}</b> L</span><span class="chip">Best <b>${st.best}</b></span>`}
  </div>
  <section class="ladder" aria-label="Your progress">
    ${rung(rel || fmtDay(k), 'tasks', info, 'tasks', 'day', k, k)}
    ${rung(L.weekLabel(w), `${L.MON3[m]} ${L.weekRange(m, w).start}–${L.weekRange(m, w).end}${wk.bonus ? ' · bonus' : ''}`, wk, 'days', 'week', k, `w${m}-${w}`)}
    ${rung(L.MONTHS[m], '2027', mo, 'weeks', 'month', k, `m${m}`)}
    ${rung('2027', 'the year', yr, 'months', 'year', k, 'y')}
  </section>`;
}

function weekView() {
  const { m, d } = L.parseKey(view.focus);
  const w = L.weekIndex(d);
  const wk = eng.week(m, w);
  const { start, end } = L.weekRange(m, w);
  const list = L.weekList();
  const idx = list.findIndex((x) => x.m === m && x.w === w);
  const cells = wk.children.map((c) => dayCell(c, { wd: true, ct: true })).join('');
  let status;
  if (wk.state === 'crossed') status = `<span class="done"><b>W.</b> ${wk.crossed} of ${wk.count} days won.</span>`;
  else if (wk.state === 'lost') status = `<span class="bad"><b>L.</b> ${wk.crossed}/${wk.need} days. The next one is fresh.</span>`;
  else status = `<b>${wk.crossed}</b> of ${wk.need} days won${wk.need - wk.crossed > 0 && wk.state === 'open' ? ` · ${wk.need - wk.crossed} to go` : ''}`;
  return `<div class="title">
    <button class="arrow" data-nav="-1" ${idx <= 0 ? 'disabled' : ''} aria-label="Previous week">‹</button>
    <h1>${L.weekLabel(w)}<small>${L.MONTHS[m]} ${start}–${end}${wk.bonus ? ' · bonus week' : ''}</small></h1>
    <button class="arrow" data-nav="1" ${idx >= list.length - 1 ? 'disabled' : ''} aria-label="Next week">›</button>
  </div>
  <div class="status ${wk.state}">${status}</div>
  <div class="grid weekgrid" style="grid-template-columns:repeat(${Math.min(wk.count, 7)},1fr)">${cells}</div>
  ${wk.bonus ? `<p class="note">Bonus week: the extra days at the end of a month. Win more than half of them. It doesn't count towards the month.</p>` : ''}
  ${wk.state === 'crossed' ? `<div class="msg hot">${pick(['W. Look at you.', 'This week belongs to you.', 'Week won.'], `w${m}-${w}`)}</div>` : ''}`;
}

function weekCard(wk, m) {
  const { start, end } = L.weekRange(m, wk.w);
  return `<section class="wkcard ${wk.state} ${wk.bonus ? 'bonus' : ''}">
    <button class="wkhead" data-go="week" data-key="${firstDayOfWeekOrToday(m, wk.w)}">
      <span class="nm"><b>${L.weekLabel(wk.w)}</b>${L.MON3[m]} ${start}–${end}${wk.bonus ? ' · bonus' : ''}</span>
      <span class="ct">${wk.crossed}/${wk.need} days</span>
      <span class="wkbadge">${stateMark(`w${m}-${wk.w}`, wk.state)}</span>
    </button>
    <div class="grid" style="grid-template-columns:repeat(${wk.bonus ? Math.max(wk.count, 3) : 7},1fr)">${wk.children.map((c) => dayCell(c)).join('')}</div>
  </section>`;
}

function monthView() {
  const { m } = L.parseKey(view.focus);
  const mo = eng.month(m);
  let status;
  if (mo.state === 'crossed') status = `<span class="done"><b>W.</b> ${mo.crossed} of ${mo.need} weeks won.</span>`;
  else if (mo.state === 'lost') status = `<span class="bad"><b>L.</b> ${mo.crossed}/${mo.need} weeks. Next month is fresh.</span>`;
  else status = `<b>${mo.crossed}</b> of ${mo.need} weeks won`;
  return `<div class="title">
    <button class="arrow" data-nav="-1" ${m <= 0 ? 'disabled' : ''} aria-label="Previous month">‹</button>
    <h1>${L.MONTHS[m]}<small>2027</small></h1>
    <button class="arrow" data-nav="1" ${m >= 11 ? 'disabled' : ''} aria-label="Next month">›</button>
  </div>
  <div class="status ${mo.state}">${status}</div>
  ${mo.children.map((wk) => weekCard(wk, m)).join('')}
  ${mo.extra ? weekCard(mo.extra, m) : ''}`;
}

function yearView() {
  const yr = eng.year();
  const st = eng.streaks();
  const curMonth = L.inYear(today) ? L.parseKey(today).m : -1;
  let status;
  if (yr.state === 'crossed') status = `<span class="done"><b>2027 won.</b> You did the year.</span>`;
  else if (yr.state === 'lost') status = `<span class="bad"><b>L.</b> The ${yr.need}-month line is out of reach (${yr.crossed}/${yr.need}). Finish strong anyway.</span>`;
  else status = `<b>${yr.crossed}</b> of ${yr.need} months won`;
  const tiles = yr.children
    .map((mo) => {
      const row = (wk, ghost) =>
        `<div class="drow ${ghost ? 'ghost' : wk.state === 'crossed' ? 'crossed' : wk.state === 'lost' ? 'lost' : ''}" style="--n:${ghost ? 7 : wk.count}">${
          ghost ? Array.from({ length: 7 }, () => '<span class="dot"></span>').join('') : wk.children.map((c) => `<span class="dot ${c.state}"></span>`).join('')
        }</div>`;
      const rows = mo.children.map((wk) => row(wk)).join('') + (mo.extra ? row(mo.extra) : row(null, true));
      return `<button class="mtile ${mo.state} ${mo.m === curMonth ? 'here' : ''}" data-go="month" data-key="${firstDayOfMonthOrToday(mo.m)}" aria-label="${L.MONTHS[mo.m]}, ${mo.state === 'crossed' ? 'win' : mo.state === 'lost' ? 'loss' : mo.state}">
        <div class="mn"><b>${L.MON3[mo.m]}</b><span>${mo.crossed}/${mo.need}</span></div>
        ${rows}
        ${mo.state === 'crossed' || mo.state === 'lost' ? `<div class="xwrap">${stateMark(`m${mo.m}`, mo.state)}</div>` : ''}
      </button>`;
    })
    .join('');
  return `<div class="title"><span class="arrow"></span><h1>2027<small>365 days · ${L.weekList().length} weeks · 12 months</small></h1><span class="arrow"></span></div>
  <div class="status ${yr.state}">${isBeta() ? 'Practice mode · ' : ''}${status}</div>
  <div class="yeargrid">${tiles}</div>
  <div class="stats">
    <div><b class="gw">${st.daysCrossed}</b><span>days won</span></div>
    ${isBeta() ? '' : `<div><b class="rl">${st.daysLost}</b><span>days lost</span></div>`}
    <div><b>${st.current}</b><span>${isBeta() ? 'best chain' : 'streak'}</span></div>
    ${isBeta() ? '' : `<div><b>${st.best}</b><span>best streak</span></div>`}
  </div>`;
}

const VIEWS = { day: dayView, week: weekView, month: monthView, year: yearView };

function crumbs() {
  const { m, d } = L.parseKey(view.focus);
  const w = L.weekIndex(d);
  const parts = [['year', '2027'], ['month', L.MONTHS[m]], ['week', L.weekLabel(w)], ['day', `${L.WEEKDAYS[L.weekdayOf(view.focus)]} ${d}`]];
  const upto = L.LEVELS.length - L.LEVELS.indexOf(view.level); // year→1 … day→4
  return parts
    .slice(0, upto)
    .map(([lv, label], i) => `${i ? '<span class="sep">›</span>' : ''}<button data-level="${lv}" class="${lv === view.level ? 'here' : ''}">${esc(label)}</button>`)
    .join('');
}

function render(anim) {
  eng = L.createEngine(data, today, { sandbox: isBeta() });
  $('#crumbs').innerHTML = crumbs();
  $('#betapill').hidden = !isBeta();
  main.innerHTML = VIEWS[view.level]();
  fresh.clear();
  bounce = null;
  const i = L.LEVELS.indexOf(view.level);
  $('#zlabel').textContent = view.level;
  $('#zin').disabled = i === 0;
  $('#zout').disabled = i === L.LEVELS.length - 1;
  if (refocus) {
    main.querySelector(`.subadd[data-tid="${refocus}"] input`)?.focus();
    refocus = null;
  }
  if (anim && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const f = {
      in: [{ opacity: 0, transform: 'scale(.93)' }, { opacity: 1, transform: 'none' }],
      out: [{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }],
      next: [{ opacity: 0, transform: 'translateX(26px)' }, { opacity: 1, transform: 'none' }],
      prev: [{ opacity: 0, transform: 'translateX(-26px)' }, { opacity: 1, transform: 'none' }],
    }[anim];
    main.animate(f, { duration: 220, easing: 'ease-out' });
  }
}

// ---------------------------------------------------------------- navigation
function setLevel(level) {
  if (level === view.level) return;
  const zoomingIn = L.LEVELS.indexOf(level) < L.LEVELS.indexOf(view.level);
  view.level = level;
  render(zoomingIn ? 'in' : 'out');
}
function zoomIn() {
  const i = L.LEVELS.indexOf(view.level);
  if (i > 0) { view.level = L.LEVELS[i - 1]; render('in'); }
}
function zoomOut() {
  const i = L.LEVELS.indexOf(view.level);
  if (i < L.LEVELS.length - 1) { view.level = L.LEVELS[i + 1]; render('out'); }
}
function nav(dir) {
  const { m, d } = L.parseKey(view.focus);
  if (view.level === 'day') {
    const next = L.addDays(view.focus, dir);
    if (!L.inYear(next)) return;
    view.focus = next;
  } else if (view.level === 'week') {
    const list = L.weekList();
    const idx = list.findIndex((x) => x.m === m && x.w === L.weekIndex(d)) + dir;
    if (idx < 0 || idx >= list.length) return;
    view.focus = firstDayOfWeekOrToday(list[idx].m, list[idx].w);
  } else if (view.level === 'month') {
    const nm = m + dir;
    if (nm < 0 || nm > 11) return;
    view.focus = firstDayOfMonthOrToday(nm);
  } else return;
  render(dir > 0 ? 'next' : 'prev');
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-go],[data-nav],[data-task],[data-level],[data-sub],[data-subrm],[data-keepopen],[data-info]');
  if (!t || sheet.contains(t)) return;
  if (t.dataset.info) return openTaskSheet(t.dataset.info);
  if (t.dataset.task) return onToggle(t.dataset.task);
  if (t.dataset.sub) return onSub('toggle', t.dataset.tid, t.dataset.sub);
  if (t.dataset.subrm) return onSub('remove', t.dataset.tid, t.dataset.subrm);
  if (t.dataset.keepopen) return openKeepSheet('');
  if (t.dataset.nav) return nav(Number(t.dataset.nav));
  if (t.dataset.level) return setLevel(t.dataset.level);
  if (t.dataset.go) {
    if (t.dataset.key) view.focus = t.dataset.key;
    if (t.dataset.go === view.level) render();
    else setLevel(t.dataset.go);
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('.subadd');
  if (!f) return;
  e.preventDefault();
  const input = f.querySelector('input');
  const text = input.value;
  if (!text.trim()) return;
  refocus = f.dataset.tid;
  onSub('add', f.dataset.tid, text);
});
$('#zin').addEventListener('click', zoomIn);
$('#zout').addEventListener('click', zoomOut);
$('#gear').addEventListener('click', () => openSettings());
$('#betapill').addEventListener('click', () => setBeta(false));

// Pinch (touch), ctrl+wheel (trackpad pinch), swipe, keyboard
let pinch = null, swipe = null, wheelAcc = 0, wheelAt = 0;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
document.addEventListener('touchstart', (e) => {
  if (sheet.open) return;
  if (e.touches.length === 2) { pinch = { d0: dist(e.touches), done: false }; swipe = null; }
  else if (e.touches.length === 1 && !e.target.closest('input,textarea')) swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2 && !pinch.done) {
    const r = dist(e.touches) / pinch.d0;
    if (r < 0.78) { pinch.done = true; zoomOut(); }
    else if (r > 1.28) { pinch.done = true; zoomIn(); }
  }
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (e.touches.length < 2) pinch = null;
  if (swipe && e.changedTouches.length === 1 && e.touches.length === 0) {
    const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) nav(dx < 0 ? 1 : -1);
  }
  swipe = null;
}, { passive: true });
document.addEventListener('gesturestart', (e) => e.preventDefault()); // stop Safari page-zoom
document.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || sheet.open) return;
  e.preventDefault();
  const now = Date.now();
  if (now - wheelAt < 380) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 40) { wheelAcc > 0 ? zoomOut() : zoomIn(); wheelAcc = 0; wheelAt = now; }
}, { passive: false });
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowLeft') nav(-1);
  else if (e.key === 'ArrowRight') nav(1);
  else if (e.key === '+' || e.key === '=' || e.key === 'ArrowDown') zoomIn();
  else if (e.key === '-' || e.key === '_' || e.key === 'ArrowUp') zoomOut();
});

// ---------------------------------------------------------------- ticking
function chain(k) {
  const { m, d } = L.parseKey(k);
  const w = L.weekIndex(d);
  return { day: eng.day(k), week: eng.week(m, w), month: eng.month(m), year: eng.year(), m, w };
}
/** Apply a change to `data`, save, re-render, and celebrate anything that just turned into a win. */
function change(k, fn) {
  const before = chain(k);
  data = fn(data);
  persist();
  eng = L.createEngine(data, today, { sandbox: isBeta() });
  const after = chain(k);
  const seeds = { day: k, week: `w${after.m}-${after.w}`, month: `m${after.m}`, year: 'y' };
  const newly = L.LEVELS.filter((l) => before[l].state !== 'crossed' && after[l].state === 'crossed');
  newly.forEach((l) => fresh.add(seeds[l]));
  render();
  if (newly.length) celebrate(newly[newly.length - 1], after);
}
function onToggle(id) {
  const k = view.focus;
  if (!eng.day(k).editable) return;
  bounce = eng.day(k).doneIds.has(id) ? null : id;
  change(k, (d) => L.toggleTask(d, k, id, isBeta()));
}
function onSub(action, tid, arg) {
  const k = view.focus;
  if (!eng.day(k).editable) return;
  const sb = isBeta();
  change(k, (d) => (action === 'add' ? L.addSub(d, k, tid, arg, sb) : action === 'toggle' ? L.toggleSub(d, k, tid, arg, sb) : L.removeSub(d, k, tid, arg, sb)));
}

const CELEBRATE = {
  day: { text: 'DAY WON', n: 36 },
  week: { text: 'WEEK WON!', n: 90 },
  month: { text: 'MONTH WON!!', n: 160 },
  year: { text: '2027 WON!!!', n: 280 },
};
function celebrate(level, c) {
  const cfg = CELEBRATE[level];
  const st = eng.streaks();
  const sub = {
    day: st.current > 1 ? `W · 🔥 ${st.current} in a row` : 'W. Keep the marker out.',
    week: `${c.week.crossed} of ${c.week.count} days won. Look at you.`,
    month: `${c.month.crossed} weeks won in ${L.MONTHS[c.m]}.`,
    year: `${c.year.crossed} months won. You did the year.`,
  }[level];
  const b = $('#banner');
  b.innerHTML = `${cfg.text}<small>${esc(sub)}</small>`;
  b.hidden = false;
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  clearTimeout(celebrate.t);
  celebrate.t = setTimeout(() => (b.hidden = true), 1950);
  try { navigator.vibrate?.(level === 'day' ? 30 : [40, 60, 40, 60, 80]); } catch {}
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) confetti(cfg.n);
}
function confetti(n) {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#1f9d63', '#4ad08a', '#e8a020', '#3b6fd6', '#c44fa0', '#f2ede3'];
  let h = '';
  for (let i = 0; i < n; i++) {
    h += `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${(Math.random() - 0.5) * 220}px;--rot:${Math.random() * 900 - 450}deg;--t:${1.5 + Math.random() * 1.4}s;--dl:${Math.random() * 0.35}s"></i>`;
  }
  box.innerHTML = h;
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3600);
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 3600);
}

// ---------------------------------------------------------------- task details
function openTaskSheet(id, editing = false) {
  const t = data.tasks.find((x) => x.id === id);
  if (!t) return;
  const k = view.focus;
  const info = eng.day(k);
  const on = info.doneIds.has(id);
  const p = t.sub ? eng.subProgress(k, t) : null;
  const auto = !!(p && p.count > 0);
  const st = eng.taskStats(id, k);
  const canTick = info.editable && !auto;
  const beta = isBeta();
  const editable = canEditSetup();
  sheet.onchange = sheet.oninput = null;
  sheet.onclose = null;

  if (editing) {
    sheet.innerHTML = `<form class="sheet tsheet" method="dialog" style="--h:${hueOf(t)}">
      <h2>Edit task</h2>
      <label class="fld">Emoji<input type="text" id="te-icon" class="emoin" maxlength="16" value="${esc(t.icon || '')}" autocomplete="off"></label>
      ${editable ? `<label class="fld">Name<input type="text" id="te-name" maxlength="60" value="${esc(t.text)}" autocomplete="off"></label>` : ''}
      <label class="fld">Description<textarea id="te-desc" maxlength="${L.MAX_DESC}" rows="3" placeholder="One or two lines: what counts as done?">${esc(t.desc || '')}</textarea></label>
      ${editable ? '' : '<p>The checklist is locked for 2027. Emoji and description can always change; to rename it, turn on Beta mode in ⚙.</p>'}
      <div class="foot"><button type="button" class="sbtn" id="tcancel">Cancel</button><button type="submit" class="sbtn primary">Save</button></div>
    </form>`;
    sheet.onclick = (e) => { if (e.target.closest('#tcancel')) openTaskSheet(id, false); };
    sheet.onsubmit = () => {
      data = L.touchCfg(L.setTaskMeta(data, id, { icon: sheet.querySelector('#te-icon').value, desc: sheet.querySelector('#te-desc').value, text: editable ? sheet.querySelector('#te-name').value : undefined }));
      persist();
      render();
    };
    if (!sheet.open) sheet.showModal();
    sheet.querySelector('#te-desc').focus();
    return;
  }

  const dayLabel = relDay(k) || fmtDay(k);
  const note = auto
    ? `Ticks itself. ${p.done} of ${p.need} subtasks done.`
    : t.sub ? `Add subtasks under ${esc(t.text)} and finish ${t.sub.min} of them. It ticks itself.` : '';
  sheet.innerHTML = `<form class="sheet tsheet" method="dialog" style="--h:${hueOf(t)}">
    <div class="thero"><span class="temo" aria-hidden="true">${esc(t.icon || '✨')}</span></div>
    <h2>${esc(t.text)}</h2>
    <p class="tdesc">${t.desc ? esc(t.desc) : '<i>No description yet. Tap Edit to add one.</i>'}</p>
    <div class="chips tchips">
      <span class="chip fire">🔥 <b>${st.streak}</b> day${st.streak === 1 ? '' : 's'} in a row</span>
      <span class="chip"><b>${st.total}</b> ${beta ? 'practice ' : ''}day${st.total === 1 ? '' : 's'} done</span>
      <span class="chip ${on ? 'ok' : ''}">${esc(dayLabel)}: <b>${on ? 'Done ✓' : info.isFuture && !beta ? 'Not started' : 'Not yet'}</b></span>
    </div>
    ${note ? `<p class="tnote">${note}</p>` : ''}
    <div class="foot"><button type="button" class="sbtn" id="tedit">✎ Edit</button><button type="button" class="sbtn" id="tclose">Close</button>${canTick ? `<button type="button" class="sbtn primary" id="ttick">${on ? 'Undo' : 'Mark done'}</button>` : ''}</div>
  </form>`;
  sheet.onsubmit = null;
  sheet.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'tclose') sheet.close();
    else if (b.id === 'tedit') openTaskSheet(id, true);
    else if (b.id === 'ttick') { sheet.close(); onToggle(id); }
  };
  if (!sheet.open) sheet.showModal();
}

// ---------------------------------------------------------------- cloud sync
// A private GitHub repo holds data.json (your calendar) and keep.json (today's Keep note, from the extension).
const SYNC_KEY = FAKE_TODAY ? 'year2027.sync.test' : 'year2027.sync';
const loadSyncCfg = () => {
  try {
    const c = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
    if (c && typeof c.token === 'string' && typeof c.repo === 'string') return c;
  } catch {}
  return null;
};
const saveSyncCfg = (c) => {
  try { c ? localStorage.setItem(SYNC_KEY, JSON.stringify(c)) : localStorage.removeItem(SYNC_KEY); } catch {}
};
let syncCfg = loadSyncCfg();
// (tests only) point at a local fake GitHub; real use always talks to api.github.com
const apiOverride = FAKE_TODAY && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(params.get('syncapi') || '') ? params.get('syncapi') : null;
const S = createSync();
let syncState = { state: 'idle', at: 0, msg: '' };
let syncing = false, syncDirty = false, syncTimer = 0;
const cfgForCall = () => ({ ...syncCfg, ...(apiOverride ? { api: apiOverride } : {}) });

function renderSyncBtn() {
  const b = $('#syncbtn');
  b.hidden = !syncCfg;
  b.className = `syncbtn ${syncState.state}`;
  const label = { idle: 'Cloud sync', syncing: 'Syncing…', ok: 'Synced', offline: 'Offline. Will retry.', error: 'Sync problem' }[syncState.state];
  b.title = syncState.msg ? `${label}: ${syncState.msg}` : label;
  b.setAttribute('aria-label', b.title);
}
function setSync(state, msg = '') {
  syncState = { state, msg, at: state === 'ok' ? Date.now() : syncState.at };
  renderSyncBtn();
}
function scheduleSync(ms = 2500) {
  if (!syncCfg) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync('change'), ms);
}
async function runSync(reason) {
  if (!syncCfg) return;
  if (syncing) { syncDirty = true; return; }
  syncing = true;
  setSync('syncing');
  try {
    const { merged } = await S.syncData(cfgForCall(), data);
    // you may have ticked something while we were talking to GitHub: merge again so nothing is lost
    const next = L.mergeData(data, merged);
    if (JSON.stringify(L.toRemote(next)) !== JSON.stringify(L.toRemote(data))) {
      data = next;
      persist({ sync: false });
      render();
    }
    if (JSON.stringify(L.toRemote(next)) !== JSON.stringify(L.toRemote(merged))) syncDirty = true;
    const notes = await S.pullKeep(cfgForCall());
    applyKeepNotes(Object.entries(notes).map(([date, n]) => ({ date, text: n.text })), { quiet: reason !== 'manual' });
    setSync('ok');
    if (reason === 'manual') toast('Synced.');
  } catch (e) {
    if (e.kind === 'offline') setSync('offline', e.message);
    else setSync('error', e.message || 'Something went wrong.');
    if (reason === 'manual' || reason === 'connect') toast(e.message || 'Sync failed.');
  } finally {
    syncing = false;
    if (syncDirty) { syncDirty = false; scheduleSync(800); }
  }
}
$('#syncbtn').addEventListener('click', () => (syncState.state === 'error' ? openSettings() : runSync('manual')));
window.addEventListener('online', () => runSync('online'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) runSync('open'); });
setInterval(() => { if (!document.hidden) runSync('timer'); }, 90000);

// ---------------------------------------------------------------- Google Keep
// Automatic path: the Chrome extension (keep-extension/) watches Keep and posts today's note here.
const subSig = (d, k, tid) => JSON.stringify(L.storeOf(d, isBeta()).subs[k]?.[tid] || []);
function applyKeepNotes(rawNotes, { quiet = false } = {}) {
  const kt = keepTask();
  if (!kt) return false;
  let next = data;
  const touched = [];
  for (const n of cleanPayload({ notes: rawNotes })) {
    const { title, items } = parseNote(n.text);
    const ctx = { today, sandbox: isBeta(), focus: view.focus };
    const target = n.date ? targetForDate(n.date, ctx) : targetDay(title, ctx);
    if (!target || !items.length) continue;
    const before = subSig(next, target, kt.id);
    next = L.mergeSubs(next, target, kt.id, items, isBeta());
    if (subSig(next, target, kt.id) !== before) touched.push(fmtDay(target));
  }
  if (!touched.length) return false;
  data = next;
  persist();
  render();
  if (!quiet) toast(`Synced from Keep · ${touched.join(', ')}`);
  else toast(`Keep tasks added · ${touched.join(', ')}`);
  return true;
}
window.addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== '2027-keep-bridge') return;
  applyKeepNotes(cleanPayload(e.data.payload));
});

// Manual path (phone, or no extension): paste the note, preview it, add it.
function openKeepSheet(prefill) {
  const kt = keepTask();
  const k = view.focus;
  if (!kt) return toast('No task is set to receive Keep tasks. Check ⚙.');
  if (!eng.day(k).editable) return toast('This day is locked.');
  sheet.innerHTML = `<form class="sheet" method="dialog">
    <h2>From Google Keep</h2>
    <p>In Keep, open your note, select all and copy. Paste it here. The numbered list under the date becomes your <b>${esc(kt.text)}</b> tasks for <b>${fmtDay(k)}</b>.</p>
    <textarea id="kt" rows="7" placeholder="29 Dec.&#10;1. First task&#10;2. Second task" aria-label="Keep note text">${esc(prefill)}</textarea>
    <div class="srow"><button type="button" class="sbtn" id="kp">Paste from clipboard</button></div>
    <div id="kprev" class="kprev" aria-live="polite"></div>
    <div class="foot"><button type="button" class="sbtn" id="kc">Cancel</button><button type="submit" class="sbtn primary" id="ka" disabled>Add</button></div>
  </form>`;
  const ta = sheet.querySelector('#kt');
  const prev = sheet.querySelector('#kprev');
  const add = sheet.querySelector('#ka');
  let items = [];
  const update = () => {
    const r = parseNote(ta.value);
    items = r.items;
    add.disabled = !items.length;
    add.textContent = items.length ? `Add ${plural(items.length, 'task')}` : 'Add';
    prev.innerHTML = !ta.value.trim() ? '' : items.length ? `<ol>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>` : '<span class="muted">No tasks found. Put the date on the first line and a numbered list under it.</span>';
  };
  ta.oninput = update;
  sheet.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'kc') sheet.close();
    if (t.id === 'kp') {
      try { ta.value = await navigator.clipboard.readText(); update(); }
      catch { toast('Your browser blocked clipboard access. Paste into the box instead.'); ta.focus(); }
    }
  };
  sheet.onchange = null;
  sheet.onsubmit = () => {
    if (!items.length) return;
    const sb = isBeta();
    change(k, (d) => L.mergeSubs(d, k, kt.id, items, sb));
    toast(`Added ${plural(items.length, 'task')} to ${kt.text}.`);
  };
  sheet.onclose = null;
  sheet.showModal();
  update();
}

// ---------------------------------------------------------------- beta mode (toggle)
function setBeta(on) {
  data = { ...data, practice: !!on };
  persist();
  view.focus = L.focusFor(today);
  render();
  toast(on ? 'Beta mode on. Nothing here counts.' : 'Back to your real 2027.');
}

// ---------------------------------------------------------------- settings sheet
function openSettings() {
  const beta = isBeta();
  const editable = canEditSetup();
  const draft = data.tasks.map((t) => ({ id: t.id, text: t.text, icon: t.icon || '✨', desc: t.desc || '', hue: t.hue, sub: t.sub ? { ...t.sub } : null }));
  const r = data.rules;
  const rows = () =>
    draft
      .map((t, i) =>
        editable
          ? `<div class="trow2"><div class="trow"><input type="text" class="emoin" maxlength="16" value="${esc(t.icon)}" data-e="${i}" aria-label="Emoji for task ${i + 1}"><input type="text" maxlength="60" value="${esc(t.text)}" data-i="${i}" aria-label="Task ${i + 1}"><button class="rm" data-rm="${i}" aria-label="Remove task ${i + 1}" ${draft.length <= 1 ? 'disabled' : ''}>✕</button></div>
          <input type="text" class="descin" maxlength="${L.MAX_DESC}" value="${esc(t.desc)}" data-d="${i}" placeholder="One or two lines: what counts as done?" aria-label="Description for task ${i + 1}">
          <label class="subopt"><input type="checkbox" data-subon="${i}" ${t.sub ? 'checked' : ''}> has subtasks${t.sub ? ` · <input type="number" min="1" max="${L.MAX_SUBS}" value="${t.sub.min}" data-submin="${i}" aria-label="Subtasks needed"> done wins it` : ''}</label></div>`
          : `<div class="lrow"><span class="lemo">${esc(t.icon)}</span><span>${esc(t.text)}${t.desc ? `<small>${esc(t.desc)}</small>` : ''}${t.sub ? `<small>subtasks · ${t.sub.min} done wins it</small>` : ''}</span></div>`
      )
      .join('');
  const paint = () => {
    sheet.innerHTML = `<form class="sheet" method="dialog">
      <h2>Settings</h2>
      <label class="switch"><span><b>Beta mode</b><small>A practice copy of the calendar, to test or try something new. Every day is editable and nothing counts. Your real 2027 stays untouched.</small></span><input type="checkbox" id="betaToggle" role="switch" ${beta ? 'checked' : ''}></label>
      ${editable ? '' : `<p class="betanote locked">🔒 The checklist and rules are fixed for 2027, so there are no daily decisions. Turn on Beta mode to change them.</p>`}
      <h3>Daily checklist (${draft.length}/${L.MAX_TASKS})</h3>
      <div id="trows">${rows()}</div>
      ${editable ? `<button type="button" class="sbtn ghost" id="addtask" ${draft.length >= L.MAX_TASKS ? 'disabled' : ''}>+ Add a task</button>` : ''}
      <h3>What it takes to win</h3>
      ${[['day', 'Day', 'tasks done, out of your list', r.dayMin, L.MAX_TASKS], ['week', 'Week', 'days won, out of 7', r.weekMin, 7], ['month', 'Month', 'weeks won, out of 4', r.monthMin, 4], ['year', 'Year', 'months won, out of 12', r.yearMin, 12]]
        .map(([id, name, hint, val, max]) => `<div class="rule"><span>${name}<small>${hint}</small></span>${editable ? `<input type="number" id="r-${id}" min="1" max="${max}" value="${val}">` : `<b class="rval">${val}</b>`}</div>`)
        .join('')}
      <p>Days 29–31 form a bonus <b>Week X</b>: win more than half its days. It doesn't count towards the month.</p>
      <h3>Beta data</h3><p>Beta mode keeps its own ticks, separate from your real calendar.</p><div class="srow"><button type="button" class="sbtn" id="clearbeta">Clear beta ticks</button></div>
      <h3>Cloud sync</h3>
      ${
        syncCfg
          ? `<p>☁ Connected to <b>${esc(syncCfg.repo)}</b>. ${syncState.state === 'ok' ? 'Last synced just now.' : syncState.state === 'error' ? esc(syncState.msg) : syncState.state === 'offline' ? 'Offline, will retry.' : ''} Your phone and laptop stay in step, and Keep tasks from your laptop reach this device.</p>
             <div class="srow"><button type="button" class="sbtn" id="sy-now">Sync now</button><button type="button" class="sbtn danger" id="sy-off">Disconnect this device</button></div>`
          : `<p>Keeps your phone and laptop in step, and brings your Keep tasks to your phone. It uses a <b>private</b> GitHub repo that only you can see. Do this once, on each device:</p>
             <ol class="steps"><li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → New fine-grained token</a>.</li>
             <li>Repository access: <b>Only select repositories</b> → <b>${esc(DEFAULT_REPO.split('/')[1])}</b>. Permissions → <b>Contents: Read and write</b>. Expiry: the longest allowed.</li>
             <li>Copy the token and paste it below.</li></ol>
             <label class="fld">Repository<input type="text" id="sy-repo" value="${esc(DEFAULT_REPO)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
             <label class="fld">Token<input type="password" id="sy-token" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
             <div class="srow" style="margin-top:10px"><button type="button" class="sbtn primary" id="sy-connect">Connect</button></div>
             <p id="sy-msg" class="muted"></p>`
      }
      <h3>Backup</h3>
      <p>Export now and then as a safety copy, even with cloud sync on.</p>
      <div class="srow"><button type="button" class="sbtn" id="export">Export backup</button><button type="button" class="sbtn" id="import">Import…</button><button type="button" class="sbtn danger" id="reset">Erase all</button></div>
      <input type="file" id="file" accept="application/json,.json" hidden>
      <div class="foot"><button type="button" class="sbtn" id="cancel">Close</button>${editable ? '<button type="submit" class="sbtn primary" id="save">Save</button>' : ''}</div>
    </form>`;
  };
  const sync = () => {
    if (!editable) return;
    sheet.querySelectorAll('input[data-i]').forEach((el) => (draft[Number(el.dataset.i)].text = el.value));
    sheet.querySelectorAll('input[data-e]').forEach((el) => (draft[Number(el.dataset.e)].icon = el.value));
    sheet.querySelectorAll('input[data-d]').forEach((el) => (draft[Number(el.dataset.d)].desc = el.value));
    sheet.querySelectorAll('input[data-submin]').forEach((el) => { const t = draft[Number(el.dataset.submin)]; if (t.sub) t.sub.min = Math.max(1, Math.min(L.MAX_SUBS, Number(el.value) || 3)); });
  };
  paint();
  sheet.onclick = (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.rm !== undefined) { sync(); if (draft.length > 1) draft.splice(Number(t.dataset.rm), 1); paint(); }
    else if (t.id === 'addtask') { sync(); draft.push({ id: 'n' + Date.now().toString(36) + draft.length, text: '', icon: '✨', desc: '', sub: null }); paint(); sheet.querySelector(`input[data-i="${draft.length - 1}"]`)?.focus(); }
    else if (t.id === 'cancel') sheet.close();
    else if (t.id === 'sy-now') { sheet.close(); runSync('manual'); }
    else if (t.id === 'sy-off') { if (confirm('Stop syncing this device? Your data stays here and in the cloud repo.')) { syncCfg = null; saveSyncCfg(null); setSync('idle'); sheet.close(); toast('Disconnected.'); } }
    else if (t.id === 'sy-connect') connectSync();
    else if (t.id === 'export') exportBackup();
    else if (t.id === 'import') sheet.querySelector('#file').click();
    else if (t.id === 'clearbeta') { data = L.clearBeta(data); persist(); sheet.close(); render(); toast('Beta ticks cleared.'); }
    else if (t.id === 'reset') {
      if (confirm('Erase every tick and setting on this device? This cannot be undone.')) {
        syncCfg = null; saveSyncCfg(null); setSync('idle');
        data = L.defaults(); persist({ sync: false }); sheet.close(); view = { level: 'day', focus: L.focusFor(today) }; render(); toast('Erased on this device and sync turned off. The cloud copy is untouched.');
      }
    }
  };
  sheet.onchange = (e) => {
    if (e.target.id === 'betaToggle') { const on = e.target.checked; sheet.close(); setBeta(on); return; }
    if (e.target.dataset.subon !== undefined) { sync(); const t = draft[Number(e.target.dataset.subon)]; t.sub = e.target.checked ? { min: 3, keep: false } : null; paint(); return; }
    if (e.target.id !== 'file' || !e.target.files[0]) return;
    e.target.files[0].text().then((txt) => {
      try {
        const next = L.normalize(JSON.parse(txt));
        if (!confirm(`Replace everything with this backup (${Object.keys(next.log).length} logged days)?`)) return;
        data = next; persist(); sheet.close(); render(); toast('Backup restored.');
      } catch { toast("That file isn't a 2027 backup."); }
    });
  };
  sheet.onsubmit = () => {
    if (!editable) return;
    sync();
    const withText = draft.filter((t) => t.text.trim());
    // the first task with subtasks receives Keep notes
    const firstSub = withText.find((t) => t.sub);
    const tasks = withText.map((t) => ({ id: t.id, text: t.text.trim(), icon: t.icon, desc: t.desc, ...(typeof t.hue === 'number' ? { hue: t.hue } : {}), ...(t.sub ? { sub: { min: t.sub.min, keep: t === firstSub } } : {}) }));
    const num = (id, fb) => Number(sheet.querySelector(id)?.value) || fb;
    data = L.normalize({
      ...data,
      tasks: tasks.length ? tasks : data.tasks,
      rules: { dayMin: num('#r-day', r.dayMin), weekMin: num('#r-week', r.weekMin), monthMin: num('#r-month', r.monthMin), yearMin: num('#r-year', r.yearMin) },
    });
    data = L.touchCfg(data);
    persist();
    render();
  };
  sheet.onkeydown = (e) => { if (e.key === 'Enter' && e.target.id === 'sy-token') { e.preventDefault(); connectSync(); } };
  sheet.onclose = () => { sheet.onkeydown = null; };
  sheet.showModal();
}
async function connectSync() {
  const repo = sheet.querySelector('#sy-repo').value.trim();
  const token = sheet.querySelector('#sy-token').value.trim();
  const msg = sheet.querySelector('#sy-msg');
  const btn = sheet.querySelector('#sy-connect');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { msg.textContent = 'Repository should look like owner/name.'; return; }
  if (token.length < 20) { msg.textContent = 'Paste the token you created on GitHub.'; return; }
  btn.disabled = true;
  msg.textContent = 'Checking…';
  const cfg = { token, repo };
  try {
    const info = await S.check({ ...cfg, ...(apiOverride ? { api: apiOverride } : {}) });
    if (!info.isPrivate) { msg.textContent = 'That repository is PUBLIC, so your data would be visible to everyone. Use a private one.'; btn.disabled = false; return; }
    if (!info.canPush) { msg.textContent = 'The token can read but not write. Give it Contents: Read and write.'; btn.disabled = false; return; }
  } catch (e) {
    msg.textContent = e.message || 'Could not connect.';
    btn.disabled = false;
    return;
  }
  syncCfg = cfg;
  saveSyncCfg(cfg);
  sheet.close();
  renderSyncBtn();
  toast('Connected. Syncing…');
  runSync('connect');
}
function exportBackup() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `2027-backup-${L.todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---------------------------------------------------------------- day rollover + boot
function tick() {
  const t = FAKE_TODAY || L.todayKey();
  if (t === today) return;
  const wasOnToday = view.focus === today;
  today = t;
  if (wasOnToday) view.focus = L.focusFor(t);
  render();
}
setInterval(tick, 30000);
document.addEventListener('visibilitychange', () => !document.hidden && tick());

render();

// Android "Share → 2027" from the Keep app lands here as ?title=&text=
{
  const title = params.get('title'), text = params.get('text');
  if (title || text) {
    params.delete('title'); params.delete('text'); params.delete('url');
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
    setTimeout(() => openKeepSheet(`${title || ''}\n${text || ''}`.trim()), 300);
  }
}
try { navigator.storage?.persist?.(); } catch {}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  // When an update takes over, reload once so you're not left on the old version until the next time you open the app.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return; // first ever install: nothing to refresh
    reloaded = true;
    if (!sheet.open) location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
renderSyncBtn();
if (syncCfg) setTimeout(() => runSync('boot'), 400);
// Tell the Keep extension (if installed) we're ready, so it can send the latest note straight away.
window.postMessage({ source: '2027-app', type: 'ready' }, location.origin);
