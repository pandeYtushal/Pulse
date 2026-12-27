import type { PulseSettings } from './types';

export const DEFAULT_SETTINGS: PulseSettings = {
  // General
  startWithWindows: true,
  position: { horizontal: 'center', verticalOffset: 2, display: 'active' },

  hoverReveal: false,
  musicWidth: 316,
  displayProfiles: {},
  quietHours: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  snoozeUntil: 0,

  // Notifications
  notificationsEnabled: true,
  showNotificationPreview: false, // privacy: OFF by default
  notificationHistory: false, // notification history is opt-in
  notificationDuration: 4500,

  // Privacy — conservative defaults
  cameraMicIndicator: true,

  // Downloads
  showDownloads: true,
  showDownloadSpeed: false,
  showDownloadETA: false,

  clipboardActivity: true,
  clipboardPreview: false,
  clipboardDuration: 2000,
  bluetoothActivity: true,
  usbActivity: true,
  screenshotActivity: true,

};
