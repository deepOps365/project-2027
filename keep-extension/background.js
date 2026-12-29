// Relays notes from the Keep tab to any open 2027 tab (instant), remembers the latest one, and, if you connected
// the cloud in the popup, writes it to keep.json in your PRIVATE data repo so your phone gets it too.
// Change APP_URLS (and manifest.json) if you host the app somewhere else.
const APP_URLS = ['https://deepops365.github.io/project-2027/*', 'http://localhost:2027/*'];
const API = 'https://api.github.com';

async function relay(notes) {
  let delivered = 0;
  try {
    const tabs = await chrome.tabs.query({ url: APP_URLS });
    for (const t of tabs) {
      try { await chrome.tabs.sendMessage(t.id, { type: 'notes', notes }); delivered++; } catch { /* tab not ready */ }
    }
  } catch { /* ignore */ }
  return delivered;
}

// ---- cloud (keep.json in the private data repo) ----
const b64 = (s) => { const b = new TextEncoder().encode(s); let x = ''; b.forEach((c) => (x += String.fromCharCode(c))); return btoa(x); };
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
const pad = (n) => String(n).padStart(2, '0');
const isoDaysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const status = (ok, msg) => chrome.storage.local.set({ cloudStatus: { ok, msg, at: Date.now() } });

async function pushCloud(notes) {
  const { cloud } = await chrome.storage.local.get('cloud');
  if (!cloud || !cloud.token || !cloud.repo) return;
  const H = { Authorization: `Bearer ${cloud.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const url = `${API}/repos/${cloud.repo}/contents/keep.json`;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: H, cache: 'no-store' });
    let sha, existing = { notes: {} };
    if (r.status === 200) { const j = await r.json(); sha = j.sha; try { existing = JSON.parse(unb64(j.content)); } catch { /* start fresh */ } }
    else if (r.status === 401 || r.status === 403) return status(false, 'GitHub rejected the token.');
    else if (r.status !== 404) return status(false, `GitHub answered ${r.status}.`);
    const out = { v: 1, notes: { ...(existing.notes || {}) } };
    const cutoff = isoDaysAgo(3);
    for (const k of Object.keys(out.notes)) if (k < cutoff) delete out.notes[k];
    for (const n of notes) {
      if (!n.date || typeof n.text !== 'string') continue;
      if (!out.notes[n.date] || out.notes[n.date].text !== n.text) out.notes[n.date] = { text: n.text, at: Date.now() };
    }
    if (JSON.stringify(out.notes) === JSON.stringify(existing.notes || {})) return status(true, 'Up to date.');
    const p = await fetch(url, { method: 'PUT', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'keep', content: b64(JSON.stringify(out)), ...(sha ? { sha } : {}) }) });
    if (p.ok) return status(true, 'Sent to your phone.');
    if (p.status !== 409 && p.status !== 422) return status(false, `GitHub answered ${p.status}.`);
  }
  return status(false, 'Could not write, will retry on the next change.');
}
let queue = Promise.resolve(); // one write at a time
const enqueue = (notes) => { queue = queue.then(() => pushCloud(notes)).catch((e) => status(false, String((e && e.message) || e))); };

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'notes' && Array.isArray(msg.notes)) {
    chrome.storage.local.set({ latest: { notes: msg.notes, at: msg.at || Date.now() } });
    relay(msg.notes).then((n) => chrome.storage.local.set({ delivered: { n, at: Date.now() } }));
    enqueue(msg.notes);
    sendResponse({ ok: true });
  } else if (msg?.type === 'hello') {
    chrome.storage.local.get('latest').then((r) => sendResponse(r.latest || null));
    return true; // async response
  } else if (msg?.type === 'resend') { // the popup just connected the cloud: send what we already have
    chrome.storage.local.get('latest').then((r) => { if (r.latest) enqueue(r.latest.notes); sendResponse({ ok: true }); });
    return true;
  }
});
