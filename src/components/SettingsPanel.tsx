import { DEFAULT_SETTINGS } from '../settings/defaults';
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Activity, AudioLines, Bell, Monitor, RefreshCw, RotateCcw, SlidersHorizontal, Shield, Trash2, X } from 'lucide-react';
import { useSettingsStore } from '../settings/store';
import { usePulseStore } from '../store/pulseStore';
import type { PulseSettings } from '../settings/types';
import { NotificationIcon } from './NotificationContent/NotificationIcon';
import { PositionControls } from './PositionControls';

type Page = 'general' | 'appearance' | 'activity' | 'privacy';

function Toggle({ label, description, checked, onChange }: {
  label: string; description?: string; checked: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <div
      className="settings-row"
      onClick={() => onChange(!checked)}
      style={{ cursor: 'pointer', userSelect: 'none' }}
    >
      <div className="settings-copy">
        <div className="settings-label">{label}</div>
        {description && <div className="settings-description">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={(e) => {
          e.stopPropagation();
          onChange(!checked);
        }}
        className={`settings-switch ${checked ? 'is-on' : ''}`}
      >
        <span />
      </button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="settings-group"><h2>{title}</h2>{children}</section>;
}

function SnoozeControl() {
  const until = useSettingsStore(state => state.settings.snoozeUntil);
  const set = useSettingsStore(state => state.setSetting);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => set('snoozeUntil', 0), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until, set]);
  return <button type="button" className="settings-reset" onClick={() => set('snoozeUntil', until ? 0 : Date.now() + 900000)}>
    {until ? 'End snooze · until ' + new Date(until).toLocaleTimeString() : 'Snooze notifications for 15 min'}
  </button>;
}

function SourceStatus() {
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState<{ access: string; listener: string } | null>(null);
  useEffect(() => {
    let stopped = false;
    setStatus(null);
    void Promise.allSettled([invoke<string>('check_notification_permission'), invoke<boolean>('bridge_ready')]).then(([permission, bridge]) => {
      if (stopped) return;
      const access = permission.status === 'fulfilled' ? permission.value : 'Unavailable';
      const listener = bridge.status === 'fulfilled' && bridge.value ? 'Listening' : 'Unavailable · retries automatically';
      setStatus({ access, listener });
    });
    return () => { stopped = true; };
  }, [attempt]);
  return <div className="settings-row">
    <div className="settings-copy">
      <div className="settings-label">Sources</div>
      <div className="settings-description" role="status">
        {status ? <>Windows notifications · {status.access}<br />Browser bridge · {status.listener}</> : 'Checking sources…'}
      </div>
    </div>
    <button type="button" className="settings-reset" disabled={!status} onClick={() => retry(n => n + 1)}>
      <RefreshCw size={14} /> Recheck
    </button>
  </div>;
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useSettingsStore(state => state.settings);
  const setSetting = useSettingsStore(state => state.setSetting);
  const resetSettings = useSettingsStore(state => state.resetSettings);
  const reopenOnboarding = useSettingsStore(state => state.reopenOnboarding);
  const notificationHistory = usePulseStore(state => state.notificationHistory);
  const [page, setPage] = useState<Page>('general');
  const [confirmReset, setConfirmReset] = useState(false);
  const set = <K extends keyof PulseSettings>(key: K, value: PulseSettings[K]) => setSetting(key, value);
  const setStartup = (enabled: boolean) => set('startWithWindows', enabled);
  const reset = () => {
    resetSettings();
    usePulseStore.getState().setNotificationsEnabled(true);
    usePulseStore.getState().setShowNotificationContent(false);
    usePulseStore.getState().setNotificationHistoryEnabled(false);
    if (!import.meta.env.DEV) void invoke('enable_autostart').catch((error) => console.warn('[Startup] Could not restore startup registration', error));
    setConfirmReset(false);
  };

  const pages: { id: Page; label: string; icon: typeof Activity }[] = [
    { id: 'general', label: 'General', icon: SlidersHorizontal },
    { id: 'appearance', label: 'Appearance', icon: Monitor },
    { id: 'activity', label: 'Activity', icon: Activity },
    { id: 'privacy', label: 'Privacy', icon: Shield },
  ];

  return <div className="settings-panel" onClick={(event) => event.stopPropagation()}>
    <aside className="settings-sidebar">
      <div className="settings-brand"><AudioLines size={21} aria-hidden="true" />Pulse</div>
      <nav className="settings-nav" aria-label="Settings pages">
        {pages.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>
          <Icon size={16} aria-hidden="true" />{label}
        </button>)}
      </nav>
      <span className="settings-caption">Control Center</span>
    </aside>
    <header className="settings-header">
      <h1>{pages.find(item => item.id === page)?.label}</h1>
      <button type="button" className="settings-close" aria-label="Close settings" onClick={onClose}><X size={18} /></button>
    </header>
    <main key={page} className="settings-content" tabIndex={0} aria-label={page + " settings"}>
      {page === 'general' && <div className="settings-general">
        <div className="settings-row">
          <div className="settings-copy">
            <div className="settings-label">Toggle Pulse</div>
            <div className="settings-description">Open the current activity or settings.</div>
          </div>
          <div className="settings-keys"><kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd></div>
        </div>
        {import.meta.env.DEV ? <div className="settings-row">
          <div className="settings-copy">
            <div className="settings-label">Start Pulse with Windows</div>
            <div className="settings-description">Unavailable in development.</div>
          </div>
        </div> : <Toggle label="Start Pulse with Windows" description="Open Pulse in the background after you sign in." checked={settings.startWithWindows} onChange={setStartup} />}
        <SourceStatus />
        <div className="settings-row">
          <div className="settings-copy">
            <div className="settings-label">Welcome tour</div>
            <div className="settings-description">Replay the introduction and setup guide.</div>
          </div>
          <button className="settings-reset" onClick={() => { reopenOnboarding(); onClose(); }}>Start tour</button>
        </div>
        <div className="settings-row">
          <div className="settings-copy">
            <div className="settings-label">Restore defaults</div>
            <div className="settings-description">Your onboarding status stays complete.</div>
          </div>
          <button className="settings-reset caution" onClick={() => setConfirmReset(true)}>Reset</button>
        </div>
      </div>}
      {page === 'appearance' && <>
        <Group title="Interaction">
          <Toggle label="Reveal idle Pulse on hover" description="Off over maximized apps. Use Ctrl+Alt+P or the tray anytime." checked={settings.hoverReveal} onChange={v => set('hoverReveal', v)} />
          <label className="settings-row">Notch width · {settings.musicWidth} px<input type="range" min="220" max="380" step="4" value={settings.musicWidth} onChange={event => set('musicWidth', Number(event.target.value))} /></label>
        </Group>
        <Group title="Position"><div className="settings-label">Position and notch width are remembered for each display selection.</div>
          <PositionControls value={settings.position} onChange={position => set('position', position)} />
          <button className="position-reset" type="button" onClick={() => { set('position', { ...settings.position, horizontal: 'center', verticalOffset: 2 }); set('musicWidth', DEFAULT_SETTINGS.musicWidth); }}><RotateCcw size={12} /> Reset to default</button>
        </Group>
      </>}
      {page === 'activity' && <>
        <Group title="Windows activity">
          <Toggle label="Bluetooth and headphones" description="Show device connection changes." checked={settings.bluetoothActivity} onChange={(v) => set('bluetoothActivity', v)} />
          <Toggle label="USB devices" description="Show device connection changes." checked={settings.usbActivity} onChange={(v) => set('usbActivity', v)} />
          <Toggle label="Screenshots" description="Show captures saved to the Screenshots folder." checked={settings.screenshotActivity} onChange={(v) => set('screenshotActivity', v)} />
        </Group>
        <Group title="Downloads"><Toggle label="Browser downloads" description="Show download progress from the Pulse browser extension." checked={settings.showDownloads} onChange={(v) => set('showDownloads', v)} />
          <Toggle label="Download speed" checked={settings.showDownloadSpeed} onChange={(v) => set('showDownloadSpeed', v)} />
          <Toggle label="Estimated time remaining" checked={settings.showDownloadETA} onChange={(v) => set('showDownloadETA', v)} />
        </Group>
        <Group title="Clipboard"><Toggle label="Clipboard activity" description="Show a temporary indicator when the clipboard changes." checked={settings.clipboardActivity} onChange={(v) => set('clipboardActivity', v)} />
          <Toggle label="Text preview" description="Temporarily show a sanitized text preview." checked={settings.clipboardPreview} onChange={(v) => set('clipboardPreview', v)} />
        </Group>
      </>}
      {page === 'privacy' && <>
        <Group title="Quiet hours">
          <Toggle label="Silence new notifications" description="During these local hours, Pulse skips incoming notifications and their history. Equal times disable the interval." checked={settings.quietHours} onChange={v => set('quietHours', v)} />
          {settings.quietHours && <div className="settings-row">
            <label>From <input type="time" value={settings.quietStart} onChange={e => e.target.value && set('quietStart', e.target.value)} /></label>
            <label>Until <input type="time" value={settings.quietEnd} onChange={e => e.target.value && set('quietEnd', e.target.value)} /></label>
          </div>}
          <SnoozeControl />
        </Group>
        <Group title="Notifications"><Toggle label="Show notifications" description="Surface incoming Windows notifications in Pulse." checked={settings.notificationsEnabled} onChange={(v) => { set('notificationsEnabled', v); usePulseStore.getState().setNotificationsEnabled(v); }} />
          <Toggle label="Show notification previews" description="Display notification text. Sensitive app content remains hidden." checked={settings.showNotificationPreview} onChange={(v) => { set('showNotificationPreview', v); usePulseStore.getState().setShowNotificationContent(v); }} />
          <Toggle label="Keep notification history" description="Save up to 50 recent notifications on this PC. Off by default; turning it off clears the history." checked={settings.notificationHistory} onChange={(v) => { set('notificationHistory', v); usePulseStore.getState().setNotificationHistoryEnabled(v); }} />
          <div className="settings-row"><div><div className="settings-label">Notification display time</div><div className="settings-description">How long a collapsed notification stays visible</div></div><select aria-label="Notification display time" value={settings.notificationDuration} onChange={(e) => set('notificationDuration', Number(e.target.value) as PulseSettings['notificationDuration'])}><option value={3000}>3 seconds</option><option value={4500}>4.5 seconds</option><option value={6000}>6 seconds</option></select></div>
        </Group>
        {settings.notificationHistory && <Group title={`Recent history (${notificationHistory.length})`}>
          <div className="flex items-center justify-between mb-2">
            <span className="settings-description">Stored locally on this PC</span>
            <button type="button" className="settings-reset" onClick={() => usePulseStore.getState().clearNotificationHistory()} disabled={notificationHistory.length === 0}><Trash2 size={12} /> Clear</button>
          </div>
          {notificationHistory.length === 0 ? <p className="settings-description">New notifications will appear here.</p> :
            <div className="max-h-40 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5">
              {notificationHistory.map(item => <article key={item.id} className="px-3 py-2">
                <div className="flex items-center justify-between gap-3"><NotificationIcon appName={item.appName} size={18} /><span className="text-[13px] flex-1 font-medium text-white/80 truncate">{item.appName}</span><time className="text-[12px] text-white/70 shrink-0">{new Date(item.timestamp).toLocaleString()}</time></div>
                <div className="text-[13px] text-white/60 truncate mt-0.5">{item.title}</div>
                {item.body && <div className="text-[12px] text-white/70 truncate">{item.body}</div>}
              </article>)}
            </div>}
        </Group>}
        <Group title="Indicators"><Toggle label="Camera and microphone indicator" description="Show a dot when Windows reports either device is in use." checked={settings.cameraMicIndicator} onChange={(v) => set('cameraMicIndicator', v)} /></Group>
        <p className="settings-note"><Bell size={13} /> Notification history stays on this PC and is off until you enable it.</p>
      </>}
    </main>
    {confirmReset && <div className="settings-confirm" role="alertdialog" aria-modal="true" aria-label="Reset settings"><div className="settings-confirm-box"><strong>Reset Pulse settings?</strong><p>This restores default preferences. Onboarding will stay complete.</p><div><button onClick={() => setConfirmReset(false)}>Cancel</button><button className="danger" onClick={reset}>Reset settings</button></div></div></div>}
  </div>;
}
