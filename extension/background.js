const PULSE_ENDPOINT = 'http://127.0.0.1:40523/download-event';

const lastUpdateMap = new Map();
const lastKnownState = new Map();

function eventTypeFor(item, previousState) {
  if (item.state === 'complete') return 'completed';
  if (item.state === 'interrupted') {
    return item.error === 'USER_CANCELED' ? 'canceled' : 'interrupted';
  }
  if (item.state === 'in_progress') {
    if (previousState === 'interrupted') return 'resumed';
    if (item.paused) return 'paused';
    return previousState ? 'progress' : 'started';
  }
  return 'progress';
}

function postWithRetry(url, payload, attempt = 0) {
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((response) => {
    if (!response.ok && attempt < 2) {
      setTimeout(() => postWithRetry(url, payload, attempt + 1), 500 * (2 ** attempt));
    }
  }).catch(() => {
    // The desktop app may be closed. Keep retries bounded so the service worker
    // does not remain alive indefinitely; a later browser event will reconnect.
    if (attempt < 2) setTimeout(() => postWithRetry(url, payload, attempt + 1), 500 * (2 ** attempt));
  });
}

function sendToPulse(eventType, downloadItem) {
  const id = String(downloadItem.id);
  const payload = {
    eventType,
    download: {
      id,
      filename: downloadItem.filename ? downloadItem.filename.split('\\').pop().split('/').pop() : 'Unknown',
      status: ['in_progress', 'complete', 'interrupted'].includes(downloadItem.state) ? downloadItem.state : 'in_progress',
      downloadedBytes: downloadItem.bytesReceived || 0,
      totalBytes: downloadItem.totalBytes > 0 ? downloadItem.totalBytes : null,
      speed: null,
      source: 'browser',
      timestamp: Date.now(),
      paused: downloadItem.paused || false,
      canResume: downloadItem.canResume || false,
      error: downloadItem.error || null
    }
  };

  postWithRetry(PULSE_ENDPOINT, payload);
  lastKnownState.set(id, downloadItem.state);
  if (downloadItem.state === 'complete') {
    lastKnownState.delete(id);
    lastUpdateMap.delete(downloadItem.id);
  }
}

chrome.downloads.onCreated.addListener((downloadItem) => {
  if (downloadItem.state === 'in_progress') sendToPulse('started', downloadItem);
});

chrome.downloads.onChanged.addListener((delta) => {
  chrome.downloads.search({ id: delta.id }, (results) => {
    if (results && results.length > 0) {
      const item = results[0];
      const now = Date.now();
      const last = lastUpdateMap.get(item.id) || 0;

      const terminal = item.state === 'complete' || item.state === 'interrupted';
      const resumed = delta.state?.newValue === 'in_progress' && delta.state?.previousValue === 'interrupted';
      if (terminal || resumed || now - last > 100) {
        sendToPulse(eventTypeFor(item, resumed ? 'interrupted' : lastKnownState.get(item.id)), item);
        lastUpdateMap.set(item.id, now);
      }
    }
  });
});

// Reconcile active and paused downloads when this extension starts or its
// service worker wakes. Completed browser history is intentionally excluded.
chrome.downloads.search({ state: 'in_progress' }, (items) => {
  for (const item of items || []) {
    sendToPulse(item.paused ? 'paused' : 'started', item);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'PULSE_WEB_NOTIFICATION') {
    postWithRetry('http://127.0.0.1:40523/web-notification', {
      id: Date.now().toString(),
      appName: message.url || 'Browser',
      title: message.title || '',
      body: message.body || '',
      timestamp: Date.now()
    });
  }
});
