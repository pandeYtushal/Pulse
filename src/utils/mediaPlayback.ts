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
