// Runs inside keep.google.com. Finds the note whose title is today's (or tomorrow's) date and, whenever it
// changes (including while you type), hands its text to the background script. Nothing else on the page is read
// or stored, and nothing leaves your computer: the text only goes to your own 2027 tab.
(() => {
  const SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const LONG = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const suffix = (n) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  const pad = (n) => String(n).padStart(2, '0');
  const norm = (s) => s.trim().toLowerCase().replace(/,/g, '').replace(/[.:;\s]+$/, '').replace(/\s+/g, ' ');

  /** Every way a note title might spell a date: "nov 27", "27th nov", "27/11", ... */
  function variants(date) {
    const d = date.getDate(), m = date.getMonth(), y = date.getFullYear(), mm = m + 1;
    const days = [String(d), pad(d), d + suffix(d)];
    const mons = [SHORT[m], LONG[m]];
    if (m === 8) mons.push('sept');
    const out = new Set();
    for (const day of days) for (const mon of mons) { out.add(`${mon} ${day}`); out.add(`${day} ${mon}`); out.add(`${mon} ${day} ${y}`); out.add(`${day} ${mon} ${y}`); }
    for (const a of [String(d), pad(d)]) for (const b of [String(mm), pad(mm)]) { out.add(`${a}/${b}`); out.add(`${a}-${b}`); out.add(`${a}/${b}/${y}`); }
    out.add(`${y}-${pad(mm)}-${pad(d)}`);
    return out;
  }

  /**
   * Find notes by their TITLE text node, then climb to the smallest element that holds the title plus a body.
   * Works on Keep's note cards and on the open editor, without depending on Keep's (obfuscated) class names.
   */
  function scan(set) {
    const best = new Map(); // title -> longest text seen (the open editor beats a truncated card)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const v = n.nodeValue;
      if (!v || v.length > 40) continue;
      const title = norm(v);
      if (!set.has(title)) continue;
      let el = n.parentElement;
      for (let hops = 0; el && el !== document.body && hops < 10; hops++, el = el.parentElement) {
        const txt = el.innerText || '';
        if (txt.length > 12000) break;
        const lines = txt.split('\n').map((x) => x.trim()).filter(Boolean);
        if (lines.length >= 2 && norm(lines[0]) === title) {
          const text = lines.join('\n');
          if (!best.has(title) || text.length > best.get(title).length) best.set(title, text);
          break;
        }
      }
    }
    return [...best.values()];
  }

  let last = '';
  function run() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const notes = [];
    for (const d of [now, tomorrow]) for (const text of scan(variants(d))) notes.push({ date: iso(d), text });
    if (!notes.length) return;
    const sig = JSON.stringify(notes);
    if (sig === last) return; // nothing changed
    last = sig;
    try { chrome.runtime.sendMessage({ type: 'notes', notes, at: Date.now() }); } catch { /* extension reloaded: ignore */ }
  }

  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 1800); }; // wait until you pause typing
  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, characterData: true });
  schedule();
})();
