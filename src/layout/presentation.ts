import { DEFAULT_SETTINGS } from '../settings/defaults.ts';

export const NOTCH_HEIGHT = 32;
export const MUSIC_HANDLE = { width: 96, height: 3 };
export const PLAYER_HEIGHT = 190;

export function musicRelease(distance: number, closing: boolean, moved: boolean) {
  if (closing) return musicPull(distance, true).armed ? 'close' : 'cancel';
  if (!moved && Math.abs(distance) < 4) return 'open';
  return musicPull(distance, false).armed ? 'open' : 'cancel';
}

export function musicPull(distance: number, closing: boolean) {
  const threshold = closing ? 26 : 52;
  const fraction = Math.min(1, Math.max(0, distance / threshold));
  const progress = closing ? 1 - fraction : fraction;
  return {
    armed: distance >= threshold,
    height: Math.round(MUSIC_HANDLE.height + (PLAYER_HEIGHT - MUSIC_HANDLE.height) * progress),
  };
}

const compactNotch = (width: number) => ({
  width, height: NOTCH_HEIGHT, borderRadius: '0 0 13px 13px',
});

const expandedNotch = (height: number) => ({
  width: 380, height, borderRadius: '0 0 20px 20px',
});

export interface PresentationDimensions {
  width: number;
  height: number;
  borderRadius: number | string;
}

export interface PresentationLayout {
  shell: PresentationDimensions;
  hitRegion: { width: number; height: number; pointerWidth: number; pointerHeight: number; pointerOffsetX: number; pointerOffsetY: number };
  retractionEnabled: boolean;
}

/** One source of truth for the visible shell and its native pointer hit region. */
export function getPresentationLayout(
  mode: string,
  notificationCount = 0,
  downloadCount = 0,
  musicWidth = DEFAULT_SETTINGS.musicWidth,
): PresentationLayout {
  let shell: PresentationDimensions;

  switch (mode) {
    case 'expanded-music':
      shell = expandedNotch(PLAYER_HEIGHT);
      break;
    case 'expanded-notification':
      shell = expandedNotch(notificationCount > 1 ? Math.min(96 + notificationCount * 56, 320) : 168);
      break;
    case 'expanded-download':
      shell = expandedNotch(downloadCount > 1 ? Math.min(96 + downloadCount * 84, 320) : 200);
      break;
    case 'expanded-hardware':
      shell = expandedNotch(112);
      break;
    case 'expanded-clipboard':
      shell = expandedNotch(104);
      break;
    case 'settings':
      shell = { width: 660, height: 500, borderRadius: 20 };
      break;
    case 'music':
    case 'notification':
    case 'download':
    case 'hardware-alert':
    case 'clipboard':
    case 'system-activity':
      shell = compactNotch(Math.min(380, Math.max(220, musicWidth)));
      break;
    default:
      // Keep the idle reveal target small.
      shell = compactNotch(136);
  }

  return {
    shell,
    // The native window is resized to the visible shell, so transparent space
    // never becomes an oversized desktop hit target.
    hitRegion: mode === 'music'
      ? {
          width: shell.width,
          height: shell.height,
          pointerWidth: MUSIC_HANDLE.width,
          pointerHeight: MUSIC_HANDLE.height,
          pointerOffsetX: (shell.width - MUSIC_HANDLE.width) / 2,
          pointerOffsetY: 0,
        }
      : {
          width: shell.width,
          height: shell.height,
          pointerWidth: shell.width,
          pointerHeight: shell.height,
          pointerOffsetX: 0,
          pointerOffsetY: 0,
        },
    // Let the passive music notch tuck away while the pointer is working in
    // the nearby browser chrome, then return after the pointer leaves.
    retractionEnabled: mode === 'music',
  };
}
