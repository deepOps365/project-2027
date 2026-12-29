const out = document.getElementById('out');
chrome.storage.local.get(['latest', 'delivered']).then(({ latest, delivered }) => {
  if (!latest) {
    out.innerHTML = '<span class="bad">Nothing synced yet.</span><div class="muted">Open Google Keep and make a note whose title is today\'s date, like "29 Dec." with a numbered list under it. Keep that tab open while you type.</div>';
    return;
  }
  const mins = Math.max(0, Math.round((Date.now() - latest.at) / 60000));
  const n = latest.notes.length;
  const where = delivered && delivered.n > 0 ? 'Delivered to your 2027 tab.' : 'No 2027 tab was open. It will arrive when you open it.';
  out.innerHTML = `<span class="ok">Synced ${mins === 0 ? 'just now' : mins + ' min ago'}</span><div>${n} note${n === 1 ? '' : 's'} found. ${where}</div>`;
});
