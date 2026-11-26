export interface PresentationDimensions {
  width: number;
  height: number;
  borderRadius: number;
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
): PresentationLayout {
  let shell: PresentationDimensions;

  switch (mode) {
    case 'expanded-music':
      shell = { width: 380, height: 256, borderRadius: 24 };
      break;
    case 'expanded-notification':
      shell = {
        width: 360,
        height: notificationCount > 1 ? Math.min(96 + notificationCount * 56, 320) : 168,
        borderRadius: 24,
      };
      break;
    case 'expanded-download':
      shell = {
        width: 360,
        height: downloadCount > 1 ? Math.min(96 + downloadCount * 72, 320) : 168,
        borderRadius: 24,
      };
      break;
    case 'expanded-hardware':
      shell = { width: 320, height: 112, borderRadius: 24 };
      break;
    case 'expanded-clipboard':
      shell = { width: 300, height: 104, borderRadius: 24 };
      break;
    case 'settings':
      shell = { width: 360, height: 440, borderRadius: 22 };
      break;
    case 'idle':
      // The shell is a small top-edge reveal target and is hidden until hover.
      shell = { width: 136, height: 32, borderRadius: 16 };
      break;
    case 'music':
      // A wide visualizer sits at the top center while native hit testing keeps
      // most of its span click-through for tabs and other desktop targets.
      shell = { width: 252, height: 38, borderRadius: 19 };
      break;
    case 'notification':
      shell = { width: 350, height: 54, borderRadius: 27 };
      break;
    case 'download':
      shell = { width: 340, height: 54, borderRadius: 27 };
      break;
    case 'hardware-alert':
      shell = { width: 300, height: 54, borderRadius: 27 };
      break;
    case 'clipboard':
      shell = { width: 224, height: 52, borderRadius: 26 };
      break;
    case 'system-activity':
      shell = { width: 300, height: 54, borderRadius: 27 };
      break;
    default:
      shell = { width: 136, height: 32, borderRadius: 16 };
  }

  return {
    shell,
    // The native window is resized to the visible shell, so transparent space
    // never becomes an oversized desktop hit target.
    hitRegion: mode === 'music'
      ? {
          width: shell.width,
          height: shell.height,
          // The narrow center cluster is the activation target; transparent
          // ends of the line remain click-through for browser tabs underneath.
          pointerWidth: 44,
          pointerHeight: 30,
          pointerOffsetX: (shell.width - 44) / 2,
          pointerOffsetY: (shell.height - 30) / 2,
        }
      : {
          width: shell.width,
          height: shell.height,
          pointerWidth: shell.width,
          pointerHeight: shell.height,
          pointerOffsetX: 0,
          pointerOffsetY: 0,
        },
    // Keep visible activities steady as the pointer passes nearby.
    retractionEnabled: false,
  };
}
