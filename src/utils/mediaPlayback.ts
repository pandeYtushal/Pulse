export type MediaPlaybackPhase = 'playing' | 'paused' | 'stopped' | 'closed' | 'unavailable';

export function getMediaPlaybackPhase(status: string | null | undefined): MediaPlaybackPhase {
  switch (status?.toLowerCase()) {
    case 'playing': return 'playing';
    case 'paused': return 'paused';
    case 'stopped': return 'stopped';
    case 'closed': return 'closed';
    default: return 'unavailable';
  }
}

export function mediaSource(id?: string) {
  const name = id?.split(/[\\/]/).pop()?.split('!')[0].split('_')[0].replace(/\.exe$/i, '');
  if (!name || /^[{]/.test(name)) return 'Windows media';
  if (/^(google\.)?chrome($|\.)/i.test(name)) return 'Google Chrome';
  if (/^(msedge|microsoft\.microsoftedge)($|\.)/i.test(name)) return 'Microsoft Edge';
  if (/^spotify(AB)?(\.|$)/i.test(name)) return 'Spotify';
  return name.split('.').pop() || 'Windows media';
}

export function playbackTicks(position: number, duration: number, elapsedMs: number) {
  return Math.min(duration, Math.max(0, position + Math.max(0, elapsedMs) * 10000));
}

// Sample the center and three outer segments of a 16 × 16 RGBA thumbnail.
// Allow small color variations across Chrome icon versions.
export function matchesChromeIcon(pixels: Uint8ClampedArray) {
  const matches = (x: number, y: number, rgb: number[]) =>
    rgb.every((channel, i) => Math.abs(pixels[(16 * y + x) * 4 + i] - channel) <= 42);
  return matches(8, 8, [66, 133, 244]) && matches(8, 3, [225, 68, 54])
    && matches(3, 10, [33, 160, 85]) && matches(12, 10, [253, 196, 34]);
}
