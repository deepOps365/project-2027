// Runs inside your 2027 app tab. Passes notes from the extension to the page, via a same-origin message.
(() => {
  const post = (notes) => window.postMessage({ source: '2027-keep-bridge', payload: { notes } }, location.origin);
  const hello = () => chrome.runtime.sendMessage({ type: 'hello' }).then((latest) => { if (latest?.notes) post(latest.notes); }).catch(() => {});

  chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === 'notes') post(msg.notes); });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === '2027-app' && e.data.type === 'ready') hello(); // the app just booted
  });
  hello();
})();
