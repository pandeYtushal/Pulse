import { motion, AnimatePresence } from "framer-motion";
import { NotificationIcon } from "./NotificationIcon";
import { dismissNotification } from '../../hooks/useNotificationTimer';
import { usePulseStore, type PulseNotification } from "../../store/pulseStore";
import { useSettingsStore } from '../../settings/store';
import { pulseMotion } from "../../utils/motion";

interface NotificationContentProps {
  notifications: PulseNotification[];
  mode: string;
  showPreview: boolean;
  onClear: () => void;
}

export function NotificationContent({ notifications, mode, showPreview, onClear }: NotificationContentProps) {
  const current = notifications[0];
  const isExpanded = mode === "expanded-notification";

  const groups = new Map<string, PulseNotification[]>();
  for (const item of notifications) {
    const items = groups.get(item.appName) ?? [];
    items.push(item);
    groups.set(item.appName, items);
  }

  if (!current) return null;

  const hasPreviewBody = showPreview && current.body;

  if (isExpanded) {
    return <div className="flex flex-col h-full text-white" onClick={event => event.stopPropagation()}>
      <header className="flex justify-between items-center px-4 py-2 text-xs border-b border-white/10">
        <strong>Notifications ({notifications.length})</strong>
        <button type="button" className="p-1" aria-label="Mute incoming notifications for 15 minutes" onClick={() => {
          useSettingsStore.getState().setSetting('snoozeUntil', Date.now() + 900000);
          usePulseStore.getState().collapsePanel();
        }}>Mute 15m</button>
        <button type="button" className="p-1" onClick={onClear}>Clear all</button>
      </header>
      <div className="overflow-y-auto flex-1 px-4 pb-3">
        <AnimatePresence>{Array.from(groups, ([app, items]) => <motion.section key={app} exit={{ opacity: 0 }}>
          <h3 className="flex items-center gap-2 pt-2 text-xs text-white/75">
            <NotificationIcon appName={app} icon={items[0].icon} size={20} />
            <span className="truncate">{app} ({items.length})</span>
          </h3>
          {items.map(item => <div key={item.id} className="flex items-center gap-2 py-2 border-b border-white/10">
            <div className="flex-1 min-w-0 text-sm break-words">{showPreview ? item.title : 'Notification'}
              {showPreview && item.body && <p className="text-xs text-white/75">{item.body}</p>}
            </div>
            <button type="button" className="text-xs p-2 rounded-lg bg-white/10" aria-label={'Dismiss ' + app + ' notification'} onClick={() => dismissNotification(item.id)}>Dismiss</button>
          </div>)}
        </motion.section>)}</AnimatePresence>
      </div>
    </div>;
  }

  // Collapsed Notification
  return (
    <motion.div 
      layout
      className="flex items-center w-full h-full px-4 gap-2"
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: pulseMotion.timing.normal, ease: pulseMotion.contentTransition.ease }}
    >
      <NotificationIcon appName={current.appName} icon={current.icon} size={20} />
      <span className="truncate max-w-[42%] text-[12px] font-semibold text-white">
        {current.appName}
      </span>
      <span className="notch-detail truncate flex-1">
        {showPreview ? current.title : 'Notification'}{hasPreviewBody ? ` · ${current.body}` : ''}
      </span>
    </motion.div>
  );
}
