import { listen } from '@tauri-apps/api/event';
import { pulseEventBus } from '../events/bus.ts';
import { EventType } from '../events/types.ts';
import type { DownloadItem } from '../../store/pulseStore.ts';
import { useSettingsStore } from '../../settings/store.ts';

export interface DownloadEventPayload {
  eventType: string;
  download: DownloadItem;
}

type DownloadListener = (
  eventName: string,
  handler: (event: { payload: DownloadEventPayload }) => void,
) => Promise<() => void>;

type DownloadLifecycle = {
  generation: number;
  terminal: 'complete' | 'interrupted' | null;
  canResume: boolean;
  timestamp: number;
  downloadedBytes: number;
};

export class DownloadProvider {
  private readonly subscribe: DownloadListener;
  private readonly isEnabled: () => boolean;

  constructor(
    subscribe: DownloadListener = (eventName, handler) => listen<DownloadEventPayload>(eventName, handler),
    isEnabled: () => boolean = () => useSettingsStore.getState().settings.showDownloads,
  ) {
    this.subscribe = subscribe;
    this.isEnabled = isEnabled;
  }

  private unlistenPromise: Promise<() => void> | null = null;
  private lifecycle = new Map<string, DownloadLifecycle>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private runId = 0;

  public start() {
    if (this.unlistenPromise) return;
    this.stopped = false;
    const runId = ++this.runId;
    const listening = this.subscribe('download-event', (event) => this.handleDownload(event.payload))
      .then((unlisten) => {
        if (this.stopped || runId !== this.runId) {
          unlisten();
          return () => {};
        }
        return unlisten;
      })
      .catch((error) => {
        if (runId === this.runId) this.unlistenPromise = null;
        if (!this.stopped && runId === this.runId) {
          if (import.meta.env.DEV) console.warn('[Download] listener registration failed; retrying', error);
          this.retryTimer = setTimeout(() => this.start(), 5000);
        }
        return () => {};
      });
    this.unlistenPromise = listening;
  }

  private handleDownload({ eventType, download }: DownloadEventPayload) {
    if (this.stopped || !this.isEnabled() || !download?.id) return;

    const previous = this.lifecycle.get(download.id);
    const timestamp = Number(download.timestamp) || Date.now();
    const bytes = Math.max(0, Number(download.downloadedBytes) || 0);
    const state = download.status;
    const complete = eventType === 'completed' || eventType === 'complete' || state === 'complete';
    const canceled = eventType === 'canceled' || eventType === 'cancelled'
      || download.error === 'USER_CANCELED';
    const interrupted = eventType === 'interrupted' || eventType === 'failed' || state === 'interrupted';
    const resumed = eventType === 'resumed';

    if (previous) {
      if (timestamp < previous.timestamp) return;
      if (!complete && !interrupted && !canceled && bytes < previous.downloadedBytes) return;
      if (previous.terminal === 'complete' || previous.terminal === 'interrupted' && !previous.canResume) return;
      if (previous.terminal && !resumed) return;
    }

    let generation = previous?.generation ?? 0;
    if (!previous || resumed) generation += 1;

    let mappedType: EventType;
    let priority: 'NORMAL' | 'HIGH' = 'NORMAL';
    let status: DownloadItem['status'] = 'in_progress';
    if (complete) {
      mappedType = EventType.DOWNLOAD_COMPLETED;
      priority = 'HIGH';
      status = 'complete';
    } else if (canceled) {
      mappedType = EventType.DOWNLOAD_CANCELED;
      priority = 'HIGH';
      status = 'interrupted';
    } else if (interrupted) {
      mappedType = EventType.DOWNLOAD_FAILED;
      priority = 'HIGH';
      status = 'interrupted';
    } else if (eventType === 'started' || resumed || !previous) {
      mappedType = EventType.DOWNLOAD_STARTED;
    } else {
      mappedType = EventType.DOWNLOAD_PROGRESS;
    }

    this.lifecycle.delete(download.id);
    this.lifecycle.set(download.id, {
      generation,
      terminal: complete ? 'complete' : interrupted || canceled ? 'interrupted' : null,
      canResume: interrupted && !canceled && download.canResume,
      timestamp,
      downloadedBytes: bytes,
    });
    if (this.lifecycle.size > 4096) this.lifecycle.delete(this.lifecycle.keys().next().value!);

    pulseEventBus.emit({
      id: `download-${download.id}-${generation}`,
      type: mappedType,
      source: 'DownloadProvider',
      timestamp,
      priority,
      payload: { ...download, status },
    });
  }

  public async stop() {
    this.stopped = true;
    this.runId += 1;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const currentListener = this.unlistenPromise;
    if (currentListener) {
      const unlisten = await currentListener;
      unlisten();
      if (this.unlistenPromise === currentListener) this.unlistenPromise = null;
    }
  }
}

export const downloadProvider = new DownloadProvider();
