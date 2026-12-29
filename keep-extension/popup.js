const out = document.getElementById('out');
const cloudBox = document.getElementById('cloud');
const DEFAULT_REPO = 'deepOps365/project-2027-data';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function render() {
  const { latest, delivered, cloud, cloudStatus } = await chrome.storage.local.get(['latest', 'delivered', 'cloud', 'cloudStatus']);
  if (!latest) {
    out.innerHTML = '<span class="bad">Nothing synced yet.</span><div class="muted">Open Google Keep and make a note whose title is today\'s date, like "29 Dec." with a numbered list under it. Keep that tab open while you type.</div>';
  } else {
    const mins = Math.max(0, Math.round((Date.now() - latest.at) / 60000));
    const n = latest.notes.length;
    const where = delivered && delivered.n > 0 ? 'Delivered to your 2027 tab.' : 'No 2027 tab was open on this computer.';
    out.innerHTML = `<span class="ok">Found ${mins === 0 ? 'just now' : mins + ' min ago'}</span><div>${n} note${n === 1 ? '' : 's'}. ${where}</div>`;
  }
  if (cloud && cloud.token) {
    const st = cloudStatus ? `<div class="${cloudStatus.ok ? 'ok' : 'bad'}">${esc(cloudStatus.msg)}</div>` : '';
    cloudBox.innerHTML = `<div>☁ Sending to <b>${esc(cloud.repo)}</b>, so your phone gets your Keep tasks too.</div>${st}<button id="off" class="alt" style="margin-left:0">Disconnect</button>`;
    document.getElementById('off').onclick = async () => { await chrome.storage.local.remove(['cloud', 'cloudStatus']); render(); };
  } else {
    cloudBox.innerHTML = `<div class="muted">Send your Keep tasks to your phone as well. Use the same private repo and token you use in the 2027 app (⚙ → Cloud sync).</div>
      <label>Repository<input id="repo" value="${DEFAULT_REPO}" autocomplete="off" spellcheck="false"></label>
      <label>Token<input id="token" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
      <button id="save">Connect</button><div id="msg" class="muted"></div>`;
    document.getElementById('save').onclick = connect;
  }
}

async function connect() {
  const repo = document.getElementById('repo').value.trim();
  const token = document.getElementById('token').value.trim();
  const msg = document.getElementById('msg');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || token.length < 20) { msg.textContent = 'Enter owner/name and the token.'; return; }
  msg.textContent = 'Checking…';
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
    if (!r.ok) { msg.textContent = r.status === 404 ? 'Repository not found, or the token has no access to it.' : 'GitHub rejected the token.'; return; }
    const j = await r.json();
    if (!j.private) { msg.textContent = 'That repository is PUBLIC. Use a private one.'; return; }
    await chrome.storage.local.set({ cloud: { repo, token } });
    await chrome.runtime.sendMessage({ type: 'resend' });
    render();
  } catch { msg.textContent = 'No connection.'; }
}
render();
