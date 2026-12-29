// Relays notes from the Keep tab to any open 2027 tab on this computer, and remembers the latest one so a 2027 tab
// opened later gets it straight away. Change APP_URLS (and manifest.json) if you host the app somewhere else.
const APP_URLS = ['https://deepops365.github.io/project-2027/*', 'http://localhost:2027/*'];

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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'notes' && Array.isArray(msg.notes)) {
    chrome.storage.local.set({ latest: { notes: msg.notes, at: msg.at || Date.now() } });
    relay(msg.notes).then((n) => chrome.storage.local.set({ delivered: { n, at: Date.now() } }));
    sendResponse({ ok: true });
  } else if (msg?.type === 'hello') {
    chrome.storage.local.get('latest').then((r) => sendResponse(r.latest || null));
    return true; // async response
  }
});
