import type { PulseSettings } from './types.ts';

export function notificationsQuiet(settings: PulseSettings, now = new Date()) {
  if (settings.snoozeUntil > now.getTime()) return true;
  const { quietHours, quietStart: start, quietEnd: end } = settings;
  if (!quietHours || start === end) return false;
  const time = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
  return start < end ? time >= start && time < end : time >= start || time < end;
}

export function selectPosition(settings: PulseSettings, position: PulseSettings['position']) {
  const previous = settings.position.display;
  if (position.display === previous) return { ...settings, position };
  const saved = settings.displayProfiles[position.display];
  return {
    ...settings,
    displayProfiles: {
      ...settings.displayProfiles,
      [previous]: { position: settings.position, musicWidth: settings.musicWidth },
    },
    position: saved?.position ?? position,
    musicWidth: saved?.musicWidth ?? settings.musicWidth,
  };
}
