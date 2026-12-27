export function notificationIconKind(appName: string) {
  const name = appName.trim().toLowerCase();
  if (name === 'gmail' || name === 'mail.google.com') return 'gmail';
  if (/outlook|mail|thunderbird/.test(name)) return 'mail';
  if (/calendar/.test(name)) return 'calendar';
  if (/teams|zoom|meet\b/.test(name)) return 'meeting';
  if (/whatsapp|telegram|signal|discord|slack|messages|messenger|chat/.test(name)) return 'chat';
  if (/chrome|edge\b|brave|firefox|opera/.test(name)) return 'browser';
  if (/spotify|music/.test(name)) return 'music';
  if (/security|defender/.test(name)) return 'security';
  if (/photos|instagram/.test(name)) return 'photo';
  if (/onedrive|dropbox/.test(name)) return 'cloud';
  return 'other';
}

export function localNotificationIcon(icon?: string) {
  return icon && /^data:image\/(png|jpeg|x-icon);base64,/i.test(icon) ? icon : undefined;
}
