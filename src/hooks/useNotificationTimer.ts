import { useEffect } from 'react';
import { usePulseStore } from '../store/pulseStore';
import { pulseEventBus } from '../engine/events/bus';
import { EventType } from '../engine/events/types';
import { useSetting } from '../settings/store';

export function dismissNotification(id: string) {
  usePulseStore.getState().removeNotification(id);
  pulseEventBus.emit({
    id, type: EventType.NOTIFICATION_DISMISSED, source: 'Pulse',
    timestamp: Date.now(), priority: 'NORMAL', payload: null,
  });
}

export function useNotificationTimer(windowShown: boolean) {
  const mode = usePulseStore(state => state.mode);
  const notifications = usePulseStore(state => state.notifications);

  const duration = useSetting('notificationDuration');
  
  const currentNotification = notifications[0];

  useEffect(() => {
    if (!windowShown || !currentNotification || mode !== 'notification') {
      return; // Pause timer if expanded, or if queue is empty
    }
    const timer = setTimeout(() => {
      const state = usePulseStore.getState();
      if (state.mode === 'notification' && state.notifications[0]?.id === currentNotification.id) {
        dismissNotification(currentNotification.id);
      }
    }, duration);

    return () => clearTimeout(timer);
  }, [currentNotification, mode, duration, windowShown]);
}
