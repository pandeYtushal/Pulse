import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Bell, Cable, Monitor, RotateCcw, Settings, Shield, Trash2, X } from 'lucide-react';
import { useSettingsStore } from '../settings/store';
import { usePulseStore } from '../store/pulseStore';
import type { PulseSettings } from '../settings/types';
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
      <div className="min-w-0">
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
  return <section className="settings-group"><h3>{title}</h3>{children}</section>;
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
    void invoke('enable_autostart').catch((error) => console.warn('[Startup] Could not restore startup registration', error));
    setConfirmReset(false);
  };

  const pages: { id: Page; label: string; description: string; icon: typeof Settings }[] = [
    { id: 'general', label: 'General', description: 'Startup, shortcuts and defaults', icon: Settings },
    { id: 'appearance', label: 'Appearance', description: 'Choose where Pulse sits on your display', icon: Monitor },
    { id: 'activity', label: 'Activity', description: 'Choose which Windows events Pulse shows', icon: Cable },
    { id: 'privacy', label: 'Privacy', description: 'Notifications and local data', icon: Shield },
  ];
  const activePage = pages.find(item => item.id === page)!;

  return <div className="settings-panel" onClick={(event) => event.stopPropagation()}>
    <aside className="settings-sidebar">
      <div className="settings-brand">
        <span className="settings-brand-mark" aria-hidden="true">P</span>
        <span><strong>Pulse</strong><small>CONTROL CENTER</small></span>
      </div>
      <nav className="settings-nav" aria-label="Settings pages">
        {pages.map(({ id, label, icon: Icon }) => <button type="button" key={id} className={page === id ? 'active' : ''} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}><Icon size={16} />{label}</button>)}
      </nav>
      <div className="settings-sidebar-footer"><span className="settings-status-dot" />Pulse is running</div>
    </aside>
    <main className="settings-main">
      <header className="settings-header">
        <div><h1 className="settings-title">{activePage.label}</h1><p className="settings-caption">{activePage.description}</p></div>
        <button type="button" className="settings-close" aria-label="Close settings" onClick={onClose}><X size={16} /></button>
      </header>
      <div className="settings-content">
      {page === 'general' && <>
        <Group title="Startup"><Toggle label="Start Pulse with Windows" description="Open Pulse in the background after you sign in." checked={settings.startWithWindows} onChange={setStartup} /></Group>
        <Group title="Shortcut"><div className="settings-row"><div><div className="settings-label">Toggle Pulse</div><div className="settings-description">Show or hide the Pulse surface</div></div><kbd>Ctrl&nbsp; + &nbsp;Alt&nbsp; + &nbsp;P</kbd></div></Group>
        <Group title="Getting Started"><div className="settings-row"><div><div className="settings-label">Welcome tour</div><div className="settings-description">Replay the introductory walkthrough and setup guide.</div></div><button className="settings-reset" style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }} onClick={() => { reopenOnboarding(); onClose(); }}>Start Tour</button></div></Group>
        <Group title="Reset"><div className="settings-row"><div><div className="settings-label">Restore default settings</div><div className="settings-description">Your onboarding status stays complete.</div></div><button className="settings-reset" onClick={() => setConfirmReset(true)}><RotateCcw size={13} /> Reset</button></div></Group>
      </>}
      {page === 'appearance' && <>
        <Group title="Position"><div className="settings-label">Choose where Pulse appears on your screen.</div>
          <PositionControls value={settings.position} onChange={position => set('position', position)} />
          <button className="position-reset" type="button" onClick={() => set('position', { horizontal: 'center', verticalOffset: 2, display: 'active' })}><RotateCcw size={12} /> Reset to default</button>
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
                <div className="flex items-center justify-between gap-3"><span className="text-[11px] font-medium text-white/80 truncate">{item.appName}</span><time className="text-[10px] text-white/40 shrink-0">{new Date(item.timestamp).toLocaleString()}</time></div>
                <div className="text-[11px] text-white/60 truncate mt-0.5">{item.title}</div>
                {item.body && <div className="text-[10px] text-white/40 truncate">{item.body}</div>}
              </article>)}
            </div>}
        </Group>}
        <Group title="Indicators"><Toggle label="Camera and microphone indicator" description="Show a dot when Windows reports either device is in use." checked={settings.cameraMicIndicator} onChange={(v) => set('cameraMicIndicator', v)} /></Group>
        <p className="settings-note"><Bell size={13} /> Notification history stays on this PC and is off until you enable it.</p>
      </>}
      </div>
    </main>
    {confirmReset && <div className="settings-confirm" role="alertdialog" aria-modal="true" aria-label="Reset settings"><div className="settings-confirm-box"><strong>Reset Pulse settings?</strong><p>This restores default preferences. Onboarding will stay complete.</p><div><button onClick={() => setConfirmReset(false)}>Cancel</button><button className="danger" onClick={reset}>Reset settings</button></div></div></div>}
  </div>;
}
