// Cloud sync through a PRIVATE GitHub repo (no server of ours, no third party).
//   data.json  your calendar. Every device merges into it, so phone + laptop never overwrite each other.
//   keep.json  today's Google Keep note(s), written by the Chrome extension, read by every device.
// The token only needs "Contents: read & write" on that one repo. It never leaves your devices except to talk to GitHub.

import { mergeData, normalize, toRemote } from './logic.js';

export const DATA_FILE = 'data.json';
export const KEEP_FILE = 'keep.json';
export const DEFAULT_REPO = 'deepOps365/project-2027-data';

export function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
export function b64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** JSON with sorted keys, sorted membership lists and subtask lists sorted by id: equal data compares equal. */
export function canon(v) {
  if (Array.isArray(v)) {
    const items = v.map(canon);
    return items.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
  return v;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

export class SyncError extends Error {
  constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
}

export function createSync({ fetchFn = (...a) => fetch(...a) } = {}) {
  const base = (cfg) => cfg.api || 'https://api.github.com';
  const headers = (cfg) => ({ Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const fail = (r) => {
    if (r.status === 401) return new SyncError('auth', 'GitHub rejected the token. It may be wrong or expired.', 401);
    if (r.status === 403) return new SyncError('auth', 'The token is not allowed to do that. It needs Contents: read & write on the data repo.', 403);
    if (r.status === 404) return new SyncError('notfound', 'Repository not found. Check the name, and that the token has access to it.', 404);
    return new SyncError('http', `GitHub answered ${r.status}.`, r.status);
  };
  const call = async (cfg, path, init = {}) => {
    try {
      return await fetchFn(`${base(cfg)}/repos/${cfg.repo}${path}`, { ...init, headers: { ...headers(cfg), ...(init.headers || {}) } });
    } catch {
      throw new SyncError('offline', 'No connection.');
    }
  };

  async function getFile(cfg, file) {
    const r = await call(cfg, `/contents/${file}?t=${Date.now()}`, { cache: 'no-store' });
    if (r.status === 404) {
      // 404 on a file can also mean "no such repo": tell them apart
      const repo = await call(cfg, '');
      if (repo.status === 404) throw fail(repo);
      return null;
    }
    if (!r.ok) throw fail(r);
    const j = await r.json();
    return { sha: j.sha, json: JSON.parse(b64ToUtf8(j.content)) };
  }
  async function putFile(cfg, file, obj, sha, message) {
    const r = await call(cfg, `/contents/${file}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content: utf8ToB64(JSON.stringify(obj)), ...(sha ? { sha } : {}) }),
    });
    if (r.status === 409 || r.status === 422) { const e = new SyncError('conflict', 'Changed elsewhere.', r.status); throw e; }
    if (!r.ok) throw fail(r);
  }

  /** Is this repo private, and can the token write to it? */
  async function check(cfg) {
    const r = await call(cfg, '');
    if (!r.ok) throw fail(r);
    const j = await r.json();
    return { isPrivate: !!j.private, canPush: j.permissions ? !!j.permissions.push : true, name: j.full_name };
  }

  /**
   * Pull, merge, push. Returns the merged local data and whether the cloud copy changed.
   * Retries if another device wrote at the same moment (GitHub answers 409/422 when the file moved on).
   */
  async function syncData(cfg, local, { tries = 4 } = {}) {
    for (let i = 0; i < tries; i++) {
      const remote = await getFile(cfg, DATA_FILE);
      const merged = remote ? mergeData(local, remote.json) : normalize(local);
      if (remote && same(toRemote(merged), toRemote(normalize(remote.json)))) return { merged, pushed: false };
      try {
        await putFile(cfg, DATA_FILE, toRemote(merged), remote && remote.sha, 'sync');
        return { merged, pushed: true };
      } catch (e) {
        if (e.kind !== 'conflict' || i === tries - 1) throw e;
        local = merged; // try again from what we have
      }
    }
    throw new SyncError('conflict', 'Could not sync, try again.');
  }

  /** { 'YYYY-MM-DD': { text, at } } written by the Keep extension, or {} */
  async function pullKeep(cfg) {
    const f = await getFile(cfg, KEEP_FILE);
    const notes = f && f.json && typeof f.json.notes === 'object' && f.json.notes ? f.json.notes : {};
    const out = {};
    for (const [date, n] of Object.entries(notes)) if (/^\d{4}-\d{2}-\d{2}$/.test(date) && n && typeof n.text === 'string' && n.text.length < 20000) out[date] = { text: n.text, at: Number(n.at) || 0 };
    return out;
  }

  return { getFile, putFile, check, syncData, pullKeep };
}
