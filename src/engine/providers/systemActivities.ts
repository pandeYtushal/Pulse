import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useSettingsStore } from '../../settings/store.ts';
import { pulseEventBus } from '../events/bus.ts';
import { EventType } from '../events/types.ts';

interface NativeSystemActivity {
  id: string;
  kind: 'bluetooth' | 'usb' | 'screenshot';
  action: 'connected' | 'disconnected' | null;
  deviceName: string | null;
  deviceClass: 'audio' | 'keyboard' | 'mouse' | 'controller' | 'phone' | 'storage' | 'camera' | 'other' | null;
}

type SystemListener = (
  eventName: string,
  handler: (event: { payload: NativeSystemActivity }) => void,
) => Promise<() => void>;

export class SystemActivitiesProvider {
  private readonly subscribe: SystemListener;
  private readonly setNativeOptions: (options: { bluetooth: boolean; usb: boolean; screenshots: boolean }) => Promise<unknown>;

  constructor(
    subscribe: SystemListener = (eventName, handler) => listen<NativeSystemActivity>(eventName, handler),
    setNativeOptions: (options: { bluetooth: boolean; usb: boolean; screenshots: boolean }) => Promise<unknown> = (options) =>
      invoke('set_system_activity_options', options),
  ) {
    this.subscribe = subscribe;
    this.setNativeOptions = setNativeOptions;
  }

  private listener: Promise<() => void> | null = null;
  private unsubscribeSettings: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private runId = 0;
  private recentIds = new Set<string>();

  start() {
    if (this.listener) return;
    this.stopped = false;
    const runId = ++this.runId;
    this.unsubscribeSettings = useSettingsStore.subscribe((state, previous) => {
      const a = state.settings;
      const b = previous.settings;
      if (a.bluetoothActivity !== b.bluetoothActivity || a.usbActivity !== b.usbActivity || a.screenshotActivity !== b.screenshotActivity) this.syncOptions();
    });
    const listening = this.subscribe('system-activity', ({ payload }) => {
      if (this.stopped) return;
      const settings = useSettingsStore.getState().settings;
      if (this.recentIds.has(payload.id)) return;
      if ((payload.kind === 'bluetooth' && !settings.bluetoothActivity) || (payload.kind === 'usb' && !settings.usbActivity) || (payload.kind === 'screenshot' && !settings.screenshotActivity)) return;
      this.recentIds.add(payload.id);
      if (this.recentIds.size > 512) this.recentIds.delete(this.recentIds.values().next().value!);
      const type = payload.kind === 'bluetooth' ? EventType.BLUETOOTH_ACTIVITY : payload.kind === 'usb' ? EventType.USB_ACTIVITY : EventType.SCREENSHOT_ACTIVITY;
      pulseEventBus.emit({
        id: payload.id,
        type,
        source: 'SystemActivitiesProvider',
        timestamp: Date.now(),
        priority: 'LOW',
        payload: { kind: payload.kind, action: payload.action, deviceName: payload.deviceName, deviceClass: payload.deviceClass },
      });
    }).then((unlisten) => {
      if (this.stopped || runId !== this.runId) {
        unlisten();
        return () => {};
      }
      this.syncOptions();
      return unlisten;
    }).catch((error) => {
      if (runId === this.runId) {
        this.listener = null;
        this.unsubscribeSettings?.();
        this.unsubscribeSettings = null;
      }
      if (import.meta.env.DEV) console.warn('[SystemActivity] native event subscription failed', error);
      if (!this.stopped && runId === this.runId) this.retryTimer = setTimeout(() => this.start(), 5000);
      return () => {};
    });
    this.listener = listening;
  }

  private syncOptions() {
    const { bluetoothActivity, usbActivity, screenshotActivity } = useSettingsStore.getState().settings;
    void this.setNativeOptions({ bluetooth: bluetoothActivity, usb: usbActivity, screenshots: screenshotActivity }).catch((error) => {
      if (import.meta.env.DEV) console.warn('[SystemActivity] could not update native watcher options', error);
    });
  }

  async stop() {
    this.stopped = true;
    this.runId += 1;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    void this.setNativeOptions({ bluetooth: false, usb: false, screenshots: false }).catch(() => {});
    const current = this.listener;
    if (current) {
      const unlisten = await current;
      unlisten();
      if (this.listener === current) this.listener = null;
    }
  }
}

export const systemActivitiesProvider = new SystemActivitiesProvider();
