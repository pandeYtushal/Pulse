import { useState } from 'react';
import { Bell, Calendar, Cloud, Globe, Image, Mail, MessageCircle, Music, ShieldCheck, Video } from 'lucide-react';
import { localNotificationIcon, notificationIconKind } from '../../utils/notificationIcon';

const symbols = {
  mail: Mail, calendar: Calendar, meeting: Video, chat: MessageCircle,
  browser: Globe, music: Music, security: ShieldCheck, photo: Image, cloud: Cloud, other: Bell,
};

interface NotificationIconProps {
  appName: string;
  icon?: string;
  size: number;
}

export function NotificationIcon({ appName, icon, size }: NotificationIconProps) {
  const [failed, setFailed] = useState<string>();
  const kind = notificationIconKind(appName);
  const src = localNotificationIcon(icon);
  const Icon = kind === 'gmail' ? Mail : symbols[kind];

  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-md bg-white/5" style={{ width: size, height: size }}>
      {kind === 'gmail' ? (
        <svg viewBox="0 0 24 20" width={size - 2}>
          <path fill="#4285f4" d="M0 5h5v14H2a2 2 0 0 1-2-2Z" />
          <path fill="#34a853" d="M19 5h5v12a2 2 0 0 1-2 2h-3Z" />
          <path fill="#ea4335" d="M5 2l7 5.25L19 2v6l-7 5.25L5 8Z" />
          <path fill="#c5221f" d="M0 4.25V3a2.5 2.5 0 0 1 4-2l1 1v6Z" />
          <path fill="#fbbc04" d="M24 4.25V3a2.5 2.5 0 0 0-4-2l-1 1v6Z" />
        </svg>
      ) : src && src !== failed ? (
        <img alt="" src={src} className="h-full w-full object-contain" onError={() => setFailed(src)} />
      ) : (
        <Icon size={size * 0.78} className="text-[#bbd0fa]" />
      )}
    </span>
  );
}
