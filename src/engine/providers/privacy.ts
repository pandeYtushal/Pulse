import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { pulseEventBus } from '../events/bus';
import { EventType } from '../events/types';
import { usePulseStore, type PrivacyState } from '../../store/pulseStore';

export class PrivacyProvider {
  private unlistenPromise: Promise<() => void> | null = null;
  private lastCamera: boolean = false;
  private lastMic: boolean = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  public start() {
    if (this.unlistenPromise) return;
    this.stopped = false;
    this.unlistenPromise = listen<PrivacyState>('privacy-state', (event) => {
      this.handleState(event.payload);
    }).then((unlisten) => {
      // The native listener can publish its first snapshot before React mounts.
      // Read the latest state after registering so an already-active camera or
      // microphone appears immediately instead of waiting for its next change.
      void invoke<PrivacyState>('get_privacy_state')
        .then((state) => {
          if (!this.stopped) this.handleState(state);
        })
        .catch(() => {});
      return unlisten;
    }).catch((error) => {
      this.unlistenPromise = null;
      console.error('[CameraMic] listener failed; retrying in 5 seconds', error);
      if (!this.stopped) this.retryTimer = setTimeout(() => this.start(), 5000);
      return () => {};
    });
  }

  private handleState(state: PrivacyState) {
    const current = usePulseStore.getState().privacy;
    const changed = current.camera_active !== state.camera_active ||
      current.microphone_active !== state.microphone_active ||
      current.active_apps.length !== state.active_apps.length ||
      current.active_apps.some((app, i) => app !== state.active_apps[i]);

    if (changed) {
      usePulseStore.getState().setPrivacy(state);
    }

    if (state.camera_active !== this.lastCamera) {
      pulseEventBus.emit({
        id: 'system-camera',
        type: state.camera_active ? EventType.CAMERA_ACTIVE : EventType.CAMERA_INACTIVE,
        source: 'PrivacyProvider',
        timestamp: Date.now(),
        priority: 'AMBIENT',
        payload: { camera: state.camera_active, active_apps: state.active_apps }
      });
      this.lastCamera = state.camera_active;
    }

    if (state.microphone_active !== this.lastMic) {
      pulseEventBus.emit({
        id: 'system-microphone',
        type: state.microphone_active ? EventType.MICROPHONE_ACTIVE : EventType.MICROPHONE_INACTIVE,
        source: 'PrivacyProvider',
        timestamp: Date.now(),
        priority: 'AMBIENT',
        payload: { microphone: state.microphone_active, active_apps: state.active_apps }
      });
      this.lastMic = state.microphone_active;
    }
  }

  public async stop() {
    this.stopped = true;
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

export const privacyProvider = new PrivacyProvider();
