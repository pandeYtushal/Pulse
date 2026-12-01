import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { usePulseStore } from '../src/store/pulseStore.ts';
import { EventBus } from '../src/engine/events/bus.ts';
import { pulseEventBus } from '../src/engine/events/bus.ts';
import { EventType } from '../src/engine/events/types.ts';
import { ActivityEngine } from '../src/engine/activities/engine.ts';
import { DownloadProvider } from '../src/engine/providers/downloads.ts';
import { SystemActivitiesProvider } from '../src/engine/providers/systemActivities.ts';
import { getPresentationLayout } from '../src/layout/presentation.ts';
import { getMediaPlaybackPhase } from '../src/utils/mediaPlayback.ts';

function resetStore() {
  usePulseStore.setState({
    mode: 'idle',
    media: null,
    notifications: [],
    downloads: [],
    completedDownload: null,
    hardwareAlert: null,
    clipboardData: null,
    systemActivity: null,
  });
}

function media(title) {
  return {
    title,
    artist: 'Test Artist',
    duration: 100,
    position: 10,
    playback_status: 'Playing',
    can_play: true,
    can_pause: true,
    can_skip_previous: true,
    can_skip_next: true,
    timestamp: Date.now(),
  };
}

function download(id, status = 'in_progress') {
  return {
    id,
    filename: `${id}.zip`,
    status,
    downloadedBytes: 50,
    totalBytes: 100,
    speed: 5,
    source: 'test',
    timestamp: Date.now(),
    paused: false,
    canResume: false,
  };
}

function notification(id) {
  return { id, appName: 'Test App', title: 'Update', body: 'Private body', timestamp: Date.now() };
}

test('terminal download IDs cannot be re-added by late progress', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.updateDownload(download('terminal-a'), 'started');
  state.finishDownload(download('terminal-a', 'complete'));
  state.updateDownload(download('terminal-a'), 'progress');

  assert.equal(usePulseStore.getState().downloads.some(item => item.id === 'terminal-a'), false);
  assert.equal(usePulseStore.getState().completedDownload.id, 'terminal-a');
});

test('one download completing leaves other active downloads untouched', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.updateDownload(download('active-b'), 'started');
  state.updateDownload(download('done-a'), 'started');
  state.finishDownload(download('done-a', 'complete'));

  assert.deepEqual(usePulseStore.getState().downloads.map(item => item.id), ['active-b']);
});

test('cancelled download cannot remain active or be presented as completed', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.setMode('download');
  state.updateDownload(download('cancelled-c'), 'started');
  state.updateDownload(download('cancelled-c', 'interrupted'), 'canceled');

  assert.equal(usePulseStore.getState().downloads.length, 0);
  assert.equal(usePulseStore.getState().completedDownload, null);
});

test('consumed notification IDs cannot contribute to active counts again', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.addNotification(notification('consumed-n'));
  state.removeNotification('consumed-n');
  state.addNotification(notification('consumed-n'));

  assert.equal(usePulseStore.getState().notifications.length, 0);
});

test('download completion feedback holds its view then resolves against current media', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.setMedia(media('Track A'));
  state.setMode('download');
  state.updateDownload(download('finish-d'), 'started');
  state.finishDownload(download('finish-d', 'complete'));

  assert.equal(usePulseStore.getState().mode, 'download');
  assert.equal(usePulseStore.getState().downloads.length, 0);
  assert.equal(usePulseStore.getState().completedDownload.id, 'finish-d');

  usePulseStore.getState().setMedia(media('Track B'));
  usePulseStore.getState().clearDownloadCompletion('finish-d');
  assert.equal(usePulseStore.getState().mode, 'music');
  assert.equal(usePulseStore.getState().media.title, 'Track B');
});

test('temporary notification consumption does not mutate source media state', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.setMedia(media('Persistent Track'));
  state.setMode('notification');
  state.addNotification(notification('temporary-n'));
  state.removeNotification('temporary-n');

  assert.equal(usePulseStore.getState().media.title, 'Persistent Track');
  assert.equal(usePulseStore.getState().mode, 'music');
});

test('notification queue overlays media and restores the newest track without dropping queued items', () => {
  resetStore();
  const state = usePulseStore.getState();
  state.setMedia(media('Track A'));
  state.setMode('music');
  state.addNotification(notification('queue-a'));
  state.addNotification(notification('queue-b'));
  state.setMode('notification');
  state.setMedia(media('Track B'));

  assert.equal(usePulseStore.getState().mode, 'notification');
  assert.deepEqual(usePulseStore.getState().notifications.map(item => item.id), ['queue-a', 'queue-b']);
  usePulseStore.getState().removeNotification('queue-a');
  assert.equal(usePulseStore.getState().mode, 'notification');
  assert.equal(usePulseStore.getState().notifications[0].id, 'queue-b');
  usePulseStore.getState().removeNotification('queue-b');
  assert.equal(usePulseStore.getState().mode, 'music');
  assert.equal(usePulseStore.getState().media.title, 'Track B');
});

test('presentation layouts keep visual bounds and click regions synchronized', () => {
  const idle = getPresentationLayout('idle');
  assert.deepEqual(idle.shell, { width: 136, height: 32, borderRadius: 16 });
  assert.deepEqual([idle.hitRegion.width, idle.hitRegion.height], [idle.shell.width, idle.shell.height]);
  assert.equal(idle.retractionEnabled, false);

  const music = getPresentationLayout('music');
  assert.deepEqual(music.shell, { width: 268, height: 38, borderRadius: '0 0 19px 19px' });
  assert.deepEqual([music.hitRegion.width, music.hitRegion.height], [music.shell.width, music.shell.height]);
  assert.equal(music.hitRegion.pointerWidth, 18);
  assert.equal(music.hitRegion.pointerHeight, 20);
  assert.equal(music.hitRegion.pointerOffsetX, 125);
  assert.equal(music.hitRegion.pointerOffsetY, 8);
  assert.equal(music.retractionEnabled, true);

  const expandedNotifications = getPresentationLayout('expanded-notification', 4);
  assert.deepEqual(expandedNotifications.shell, { width: 360, height: 320, borderRadius: 24 });
  assert.deepEqual(
    [expandedNotifications.hitRegion.width, expandedNotifications.hitRegion.height],
    [expandedNotifications.shell.width, expandedNotifications.shell.height],
  );
  assert.equal(expandedNotifications.retractionEnabled, false);
});

test('media playback phase distinguishes active, stopped, closed, and unavailable sessions', () => {
  assert.deepEqual(
    ['Playing', 'Paused', 'Stopped', 'Closed', 'Changing', undefined].map(getMediaPlaybackPhase),
    ['playing', 'paused', 'stopped', 'closed', 'unavailable', 'unavailable'],
  );
});

test('event bus deduplicates subscriptions and disposers release ownership', () => {
  const bus = new EventBus();
  const handler = () => {};
  const dispose = bus.subscribe(handler);
  const duplicateDispose = bus.subscribe(handler);

  assert.equal(bus.listenerCount, 1);
  duplicateDispose();
  assert.equal(bus.listenerCount, 1);
  dispose();
  assert.equal(bus.listenerCount, 0);
});

test('event bus can cancel queued dispatch during shutdown', async () => {
  const bus = new EventBus();
  let calls = 0;
  bus.subscribe(() => { calls += 1; });
  bus.emit({ id: 'queued', type: 'MEDIA_CHANGED', source: 'test', timestamp: Date.now(), priority: 'NORMAL', payload: null });
  bus.clearPending();
  await new Promise(resolve => setTimeout(resolve, 5));

  assert.equal(calls, 0);
});

test('activity engine owns one subscription, holds completion 2.5 seconds, and rejects stale progress', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    engine.start();
    engine.start();
    assert.equal(pulseEventBus.listenerCount, 1);

    const startedAt = Date.now();
    pulseEventBus.emit({
      id: 'download-engine-test', type: EventType.DOWNLOAD_STARTED, source: 'test', timestamp: startedAt,
      priority: 'NORMAL', payload: download('download-engine-test'),
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 1);

    pulseEventBus.emit({
      id: 'download-engine-test', type: EventType.DOWNLOAD_COMPLETED, source: 'test', timestamp: startedAt + 1,
      priority: 'HIGH', payload: download('download-engine-test', 'complete'),
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
    assert.equal(usePulseStore.getState().completedDownload.id, 'download-engine-test');

    t.mock.timers.tick(2499);
    assert.equal(usePulseStore.getState().completedDownload.id, 'download-engine-test');
    t.mock.timers.tick(1);
    assert.equal(usePulseStore.getState().completedDownload, null);
    assert.equal(usePulseStore.getState().mode, 'idle');

    pulseEventBus.emit({
      id: 'download-engine-test', type: EventType.DOWNLOAD_PROGRESS, source: 'test', timestamp: startedAt,
      priority: 'NORMAL', payload: download('download-engine-test'),
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
  } finally {
    engine.stop();
    t.mock.timers.reset();
  }
  assert.equal(pulseEventBus.listenerCount, 0);
});

test('clipboard is a temporary overlay and expiry restores the latest media state', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    const store = usePulseStore.getState();
    store.setMedia(media('Original track'));
    store.setMode('music');
    engine.start();

    pulseEventBus.emit({
      id: 'clipboard-101', type: EventType.CLIPBOARD_CHANGED, source: 'test', timestamp: Date.now(),
      priority: 'LOW', payload: { kind: 'text', preview: null, durationMs: 2000 },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().mode, 'clipboard');
    assert.equal(usePulseStore.getState().media.title, 'Original track');
    assert.equal(usePulseStore.getState().clipboardData.preview, null);

    usePulseStore.getState().setMedia(media('Latest track'));
    t.mock.timers.tick(1999);
    assert.equal(usePulseStore.getState().mode, 'clipboard');
    t.mock.timers.tick(1);

    assert.equal(usePulseStore.getState().clipboardData, null);
    assert.equal(usePulseStore.getState().mode, 'music');
    assert.equal(usePulseStore.getState().media.title, 'Latest track');
  } finally {
    engine.stop();
  }
});

test('clipboard replaces rapid clipboard activity and expires to idle without persisting content', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    engine.start();
    const emitClipboard = (id, kind, durationMs = 1500) => pulseEventBus.emit({
      id, type: EventType.CLIPBOARD_CHANGED, source: 'test', timestamp: Date.now(), priority: 'LOW',
      payload: { kind, preview: null, fileCount: kind === 'multiple_files' ? 5 : null, durationMs },
    });
    emitClipboard('clipboard-201', 'image');
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().clipboardData.kind, 'image');
    emitClipboard('clipboard-202', 'multiple_files', 2500);
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().clipboardData.kind, 'multiple_files');
    assert.equal(usePulseStore.getState().clipboardData.fileCount, 5);
    t.mock.timers.tick(2499);
    assert.equal(usePulseStore.getState().mode, 'clipboard');
    t.mock.timers.tick(1);
    assert.equal(usePulseStore.getState().mode, 'idle');
    assert.equal(usePulseStore.getState().clipboardData, null);
    assert.equal(usePulseStore.getState().media, null);
  } finally {
    engine.stop();
  }
});

test('clipboard activity does not interrupt notifications or expanded music', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    const store = usePulseStore.getState();
    store.addNotification(notification('priority-n'));
    store.setMode('notification');
    engine.start();
    pulseEventBus.emit({
      id: 'clipboard-301', type: EventType.CLIPBOARD_CHANGED, source: 'test', timestamp: Date.now(),
      priority: 'LOW', payload: { kind: 'text', preview: null, durationMs: 2000 },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().mode, 'notification');
    assert.equal(usePulseStore.getState().clipboardData, null);

    usePulseStore.getState().setMode('expanded-music');
    pulseEventBus.emit({
      id: 'clipboard-302', type: EventType.CLIPBOARD_CHANGED, source: 'test', timestamp: Date.now(),
      priority: 'LOW', payload: { kind: 'text', preview: null, durationMs: 2000 },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().mode, 'expanded-music');
    assert.equal(usePulseStore.getState().clipboardData, null);
  } finally {
    engine.stop();
  }
});

test('system activities expire through ActivityEngine and restore the latest media state', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    usePulseStore.getState().setMedia(media('Before device event'));
    usePulseStore.getState().setMode('music');
    engine.start();
    pulseEventBus.emit({
      id: 'system-bt-1', type: EventType.BLUETOOTH_ACTIVITY, source: 'test', timestamp: Date.now(), priority: 'LOW',
      payload: { kind: 'bluetooth', action: 'connected', deviceName: 'Headphones' },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().mode, 'system-activity');
    assert.equal(usePulseStore.getState().systemActivity.deviceName, 'Headphones');
    usePulseStore.getState().setMedia(media('Current track'));
    t.mock.timers.tick(2499);
    assert.equal(usePulseStore.getState().mode, 'system-activity');
    t.mock.timers.tick(1);
    assert.equal(usePulseStore.getState().systemActivity, null);
    assert.equal(usePulseStore.getState().mode, 'music');
    assert.equal(usePulseStore.getState().media.title, 'Current track');
    assert.equal(engine.activeCount, 0);

    pulseEventBus.emit({
      id: 'system-bt-1', type: EventType.BLUETOOTH_ACTIVITY, source: 'test', timestamp: Date.now() + 1, priority: 'LOW',
      payload: { kind: 'bluetooth', action: 'connected', deviceName: 'Stale event' },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().systemActivity, null);
  } finally {
    engine.stop();
    t.mock.timers.reset();
  }
});

test('system activity does not interrupt notification presentation and a newer event replaces its timer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const engine = new ActivityEngine();
  try {
    engine.start();
    usePulseStore.getState().addNotification(notification('system-priority-n'));
    usePulseStore.getState().setMode('notification');
    pulseEventBus.emit({
      id: 'system-usb-priority', type: EventType.USB_ACTIVITY, source: 'test', timestamp: Date.now(), priority: 'LOW',
      payload: { kind: 'usb', action: 'connected', deviceName: 'USB device' },
    });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().mode, 'notification');
    assert.equal(usePulseStore.getState().systemActivity, null);

    usePulseStore.getState().clearNotifications();
    pulseEventBus.emit({
      id: 'system-shot-1', type: EventType.SCREENSHOT_ACTIVITY, source: 'test', timestamp: Date.now() + 1, priority: 'LOW',
      payload: { kind: 'screenshot' },
    });
    t.mock.timers.tick(0);
    t.mock.timers.tick(2000);
    pulseEventBus.emit({
      id: 'system-shot-2', type: EventType.SCREENSHOT_ACTIVITY, source: 'test', timestamp: Date.now() + 2, priority: 'LOW',
      payload: { kind: 'screenshot' },
    });
    t.mock.timers.tick(0);
    t.mock.timers.tick(2499);
    assert.equal(usePulseStore.getState().systemActivity.id, 'system-shot-2');
    t.mock.timers.tick(1);
    assert.equal(usePulseStore.getState().systemActivity, null);
  } finally {
    engine.stop();
    t.mock.timers.reset();
  }
});

function fakeDownloadBridge() {
  let handler = null;
  let registrations = 0;
  let removals = 0;
  const provider = new DownloadProvider(async (_eventName, callback) => {
    registrations += 1;
    handler = callback;
    return () => { removals += 1; };
  }, () => true);
  return {
    provider,
    send: (eventType, item) => handler({ payload: { eventType, download: item } }),
    get registrations() { return registrations; },
    get removals() { return removals; },
  };
}

test('download provider maps terminal state without requiring a final 100 percent progress event', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const bridge = fakeDownloadBridge();
  const engine = new ActivityEngine();
  try {
    usePulseStore.getState().setMedia(media('Track while downloading'));
    usePulseStore.getState().setMode('music');
    engine.start();
    bridge.provider.start();
    bridge.send('started', download('chrome-complete'));
    t.mock.timers.tick(0);
    bridge.send('completed', { ...download('chrome-complete', 'complete'), downloadedBytes: 99, totalBytes: 100 });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
    assert.equal(usePulseStore.getState().completedDownload.status, 'complete');
    t.mock.timers.tick(2500);
    assert.equal(usePulseStore.getState().completedDownload, null);
    assert.equal(usePulseStore.getState().mode, 'music');
    assert.equal(usePulseStore.getState().media.title, 'Track while downloading');
  } finally {
    void bridge.provider.stop();
    engine.stop();
    t.mock.timers.reset();
  }
});

test('download provider preserves pause, resumable interruption, resume, failure, and cancellation states', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const bridge = fakeDownloadBridge();
  const engine = new ActivityEngine();
  const seen = [];
  const unlisten = pulseEventBus.subscribe(event => seen.push(event));
  try {
    engine.start();
    bridge.provider.start();
    const item = (status, extra = {}) => ({ ...download('chrome-resume', status), timestamp: Date.now(), ...extra });
    bridge.send('started', item('in_progress'));
    bridge.send('paused', item('in_progress', { paused: true, canResume: true }));
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads[0].paused, true);
    bridge.send('interrupted', item('interrupted', { canResume: true, error: 'NETWORK_FAILED' }));
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
    bridge.send('resumed', item('in_progress', { canResume: true }));
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 1);
    assert.ok(seen.some(event => event.type === EventType.DOWNLOAD_FAILED));
    assert.ok(seen.some(event => event.type === EventType.DOWNLOAD_STARTED));
    bridge.send('canceled', item('interrupted', { canResume: false, error: 'USER_CANCELED' }));
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
    assert.equal(usePulseStore.getState().completedDownload, null);
    assert.ok(seen.some(event => event.type === EventType.DOWNLOAD_CANCELED));
  } finally {
    unlisten();
    void bridge.provider.stop();
    engine.stop();
    t.mock.timers.reset();
  }
});

test('duplicate and out-of-order download events upsert one item and cannot revive terminal work', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  const bridge = fakeDownloadBridge();
  const engine = new ActivityEngine();
  try {
    engine.start();
    bridge.provider.start();
    const base = { ...download('chrome-order'), timestamp: 10 };
    bridge.send('started', base);
    t.mock.timers.tick(0);
    const progress = { ...base, timestamp: 20, downloadedBytes: 60 };
    bridge.send('progress', progress);
    bridge.send('progress', progress);
    bridge.send('progress', { ...progress, timestamp: 15, downloadedBytes: 80 });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 1);
    assert.equal(usePulseStore.getState().downloads[0].downloadedBytes, 60);
    bridge.send('completed', { ...base, status: 'complete', timestamp: 30 });
    bridge.send('progress', { ...base, timestamp: 31, downloadedBytes: 100 });
    t.mock.timers.tick(0);
    assert.equal(usePulseStore.getState().downloads.length, 0);
    assert.equal(usePulseStore.getState().completedDownload.id, 'chrome-order');
  } finally {
    void bridge.provider.stop();
    engine.stop();
    t.mock.timers.reset();
  }
});

test('download provider start/stop is idempotent and releases late listener registration', async () => {
  let resolveListen;
  let removed = 0;
  const provider = new DownloadProvider(() => new Promise(resolve => { resolveListen = resolve; }), () => true);
  provider.start();
  provider.start();
  const stopped = provider.stop();
  resolveListen(() => { removed += 1; });
  await stopped;
  assert.equal(removed, 1);
  provider.start();
  provider.start();
  assert.equal(typeof resolveListen, 'function');
  const stoppedAgain = provider.stop();
  resolveListen(() => { removed += 1; });
  await stoppedAgain;
  assert.equal(removed, 2);
});

test('system activity provider owns one listener, deduplicates events, and can restart cleanly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  resetStore();
  let handler;
  let registrations = 0;
  let removals = 0;
  const provider = new SystemActivitiesProvider(async (_eventName, callback) => {
    registrations += 1;
    handler = callback;
    return () => { removals += 1; };
  }, async () => {});
  const engine = new ActivityEngine();
  try {
    engine.start();
    provider.start();
    provider.start();
    await Promise.resolve();
    const event = { payload: { id: 'usb-dedup', kind: 'usb', action: 'connected', deviceName: 'USB device', deviceClass: 'storage' } };
    handler(event);
    handler(event);
    t.mock.timers.tick(0);
    assert.equal(registrations, 1);
    assert.equal(usePulseStore.getState().systemActivity.id, 'usb-dedup');

    await provider.stop();
    assert.equal(removals, 1);
    provider.start();
    provider.start();
    await Promise.resolve();
    assert.equal(registrations, 2);
    await provider.stop();
    assert.equal(removals, 2);
  } finally {
    await provider.stop();
    engine.stop();
    t.mock.timers.reset();
  }
});

function loadDownloadExtension(initialDownloads) {
  const listeners = { created: null, changed: null, message: null };
  const downloads = new Map(initialDownloads.map(item => [item.id, item]));
  const sent = [];
  const chrome = {
    downloads: {
      onCreated: { addListener: handler => { listeners.created = handler; } },
      onChanged: { addListener: handler => { listeners.changed = handler; } },
      search: (query, callback) => {
        if (query.id !== undefined) callback(downloads.has(query.id) ? [downloads.get(query.id)] : []);
        else if (query.state === 'in_progress') callback([...downloads.values()].filter(item => item.state === 'in_progress'));
      },
    },
    runtime: { onMessage: { addListener: handler => { listeners.message = handler; } } },
  };
  const source = readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8');
  runInNewContext(source, {
    chrome,
    fetch: async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; },
    setTimeout: () => 0,
    Date,
    Map,
  });
  return { listeners, downloads, sent };
}

test('extension startup reconciles active and paused downloads, not completed history', async () => {
  const { sent } = loadDownloadExtension([
    { id: 1, filename: 'active.zip', state: 'in_progress', bytesReceived: 2, totalBytes: 10, paused: false },
    { id: 2, filename: 'paused.zip', state: 'in_progress', bytesReceived: 3, totalBytes: 10, paused: true },
    { id: 3, filename: 'old.zip', state: 'complete', bytesReceived: 10, totalBytes: 10 },
  ]);
  await Promise.resolve();
  assert.deepEqual(sent.map(event => event.eventType), ['started', 'paused']);
  assert.deepEqual(sent.map(event => event.download.status), ['in_progress', 'in_progress']);
});

test('extension forwards complete, canceled, interrupted, and resumed Chrome states explicitly', async () => {
  const { listeners, downloads, sent } = loadDownloadExtension([]);
  const current = { id: 20, filename: 'update.zip', state: 'in_progress', bytesReceived: 5, totalBytes: 20, paused: false, canResume: true };
  listeners.created(current);
  downloads.set(20, { ...current, state: 'complete', bytesReceived: 19 });
  listeners.changed({ id: 20, state: { previousValue: 'in_progress', newValue: 'complete' } });
  downloads.set(20, { ...current, state: 'interrupted', error: 'NETWORK_FAILED' });
  listeners.changed({ id: 20, state: { previousValue: 'in_progress', newValue: 'interrupted' } });
  downloads.set(20, { ...current, state: 'interrupted', error: 'USER_CANCELED', canResume: false });
  listeners.changed({ id: 20, state: { previousValue: 'in_progress', newValue: 'interrupted' } });
  downloads.set(20, { ...current, state: 'in_progress', bytesReceived: 6 });
  listeners.changed({ id: 20, state: { previousValue: 'interrupted', newValue: 'in_progress' } });
  await Promise.resolve();

  assert.deepEqual(sent.map(event => event.eventType), ['started', 'completed', 'interrupted', 'canceled', 'resumed']);
  assert.deepEqual(sent.slice(1, 4).map(event => event.download.status), ['complete', 'interrupted', 'interrupted']);
});


