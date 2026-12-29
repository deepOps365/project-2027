// An in-memory stand-in for the GitHub "repository contents" API, just enough for the sync tests.
import { utf8ToB64 } from '../sync.js';

export function fakeGithub({ repo = 'me/data', token = 'tok', isPrivate = true } = {}) {
  const files = new Map(); // path -> { content(base64), sha }
  let n = 0;
  const log = [];
  const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  async function fetchFn(url, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    log.push(method + ' ' + url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*/, ''));
    const auth = init.headers && init.headers.Authorization;
    if (auth !== `Bearer ${token}`) return res(401, {});
    const m = url.match(/\/repos\/([^/]+\/[^/]+)(\/contents\/([^?]+))?/);
    if (!m || m[1] !== repo) return res(404, {});
    if (!m[2]) return res(200, { full_name: repo, private: isPrivate, permissions: { push: true } });
    const path = m[3];
    if (method === 'GET') {
      const f = files.get(path);
      return f ? res(200, { sha: f.sha, content: f.content }) : res(404, {});
    }
    if (method === 'PUT') {
      const body = JSON.parse(init.body);
      const cur = files.get(path);
      if (cur && body.sha !== cur.sha) return res(409, {});
      if (!cur && body.sha) return res(422, {});
      files.set(path, { content: body.content, sha: 'sha' + ++n });
      return res(200, { content: { sha: 'sha' + n } });
    }
    return res(405, {});
  }
  return {
    fetchFn,
    log,
    files,
    read: (path) => (files.has(path) ? JSON.parse(Buffer.from(files.get(path).content, 'base64').toString('utf8')) : null),
    write: (path, obj) => files.set(path, { content: utf8ToB64(JSON.stringify(obj)), sha: 'sha' + ++n }),
  };
}
