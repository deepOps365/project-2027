// Dev/test helper: a tiny fake of the GitHub contents API with CORS, so the app's cloud sync can be exercised in a
// real browser without a real token.   node test/mock-github-server.js   (port 2029, token: "test-token-1234567890")
import http from 'node:http';
const files = new Map();
let n = 0;
const REPO = 'me/data', TOKEN = 'test-token-1234567890';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS' };
http.createServer((req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(obj)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/__state') return send(200, Object.fromEntries([...files].map(([k, v]) => [k, JSON.parse(Buffer.from(v.content, 'base64').toString('utf8'))])));
  if (req.url.startsWith('/__put/')) { // let a test script drop a file in, e.g. keep.json
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { files.set(req.url.slice(7), { content: Buffer.from(b).toString('base64'), sha: 'sha' + ++n }); send(200, {}); }); return;
  }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, {});
  const m = req.url.match(/^\/repos\/([^/]+\/[^/?]+)(?:\/contents\/([^?]+))?/);
  if (!m || m[1] !== REPO) return send(404, {});
  if (!m[2]) return send(200, { full_name: REPO, private: true, permissions: { push: true } });
  const f = files.get(m[2]);
  if (req.method === 'GET') return f ? send(200, { sha: f.sha, content: f.content }) : send(404, {});
  let body = ''; req.on('data', (c) => (body += c));
  req.on('end', () => {
    const j = JSON.parse(body);
    if (f && j.sha !== f.sha) return send(409, {});
    files.set(m[2], { content: j.content, sha: 'sha' + ++n });
    send(200, { content: { sha: 'sha' + n } });
  });
}).listen(2029, () => console.log('mock GitHub on :2029'));
