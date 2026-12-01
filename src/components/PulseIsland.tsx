import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { usePulseStore } from "../store/pulseStore";
import { getPresentationLayout } from "../layout/presentation";
import { PulseShell } from "./PulseIsland/PulseShell";
import { MusicContent } from "./MusicContent";
import { NotificationContent } from "./NotificationContent";
import { DownloadContent } from "./DownloadContent";
import { HardwareContent } from "./HardwareContent";
import { ClipboardContent } from "./ClipboardContent";
import { Bluetooth, Cable, Camera, Headphones } from "lucide-react";
import { SettingsPanel } from "./SettingsPanel";
import { useSetting } from "../settings/store";

import { useNotificationTimer } from '../hooks/useNotificationTimer';
import { pulseEngine } from '../engine';

interface PulseIslandProps {
  windowShown: boolean;
  revealToken: number;
}

type PulsePresentationState = 'visible' | 'retracting' | 'retracted' | 'returning';

export default function PulseIsland({ windowShown, revealToken }: PulseIslandProps) {
  useNotificationTimer();

  useEffect(() => {
    pulseEngine.start();
    return () => {
      pulseEngine.stop();
    };
  }, []);

  const mode = usePulseStore(state => state.mode);
  const media = usePulseStore(state => state.media);
  const notifications = usePulseStore(state => state.notifications);
  const downloads = usePulseStore(state => state.downloads);
  const completedDownload = usePulseStore(state => state.completedDownload);
  const hardwareAlert = usePulseStore(state => state.hardwareAlert);
  const clipboardData = usePulseStore(state => state.clipboardData);
  const systemActivity = usePulseStore(state => state.systemActivity);
  const setMode = usePulseStore(state => state.setMode);
  const clearNotifications = usePulseStore(state => state.clearNotifications);

  const sensitiveApps = usePulseStore(state => state.sensitiveApps);
  const showNotificationContent = usePulseStore(state => state.showNotificationContent);
  const privacy = usePulseStore(state => state.privacy);
  const privacyActive = privacy?.microphone_active || privacy?.camera_active;
  const cameraMicEnabled = useSetting('cameraMicIndicator') ?? true;
  const position = useSetting('position');
  const privacyIndicatorVisible = Boolean(privacyActive && cameraMicEnabled);
  const horizontalAlignment = position.horizontal === 'left' ? 'justify-start' : position.horizontal === 'right' ? 'justify-end' : 'justify-center';

  const privacyTitle = (() => {
    if (!privacyActive) return '';
    const parts: string[] = [];
    if (privacy.camera_active) parts.push('Camera');
    if (privacy.microphone_active) parts.push('Microphone');
    const apps = privacy.active_apps?.length ? ` (${privacy.active_apps.join(', ')})` : '';
    return `${parts.join(' & ')} in use${apps}`;
  })();

  const [isHovered, setIsHovered] = useState(false);
  const [edgeHovered, setEdgeHovered] = useState(false);
  const [presentationState, setPresentationState] = useState<PulsePresentationState>('visible');
  const nativeLayoutQueue = useRef<Promise<void>>(Promise.resolve());
  const nativeLayoutRevision = useRef(0);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<boolean>('pulse-proximity', event => {
      setPresentationState(event.payload ? 'retracting' : 'returning');
    }).then(stopListening => {
      if (disposed) stopListening();
      else unlisten = stopListening;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<boolean>('pulse-edge-hover', event => {
      if (!disposed) setEdgeHovered(event.payload);
    }).then(stopListening => {
      if (disposed) stopListening();
      else unlisten = stopListening;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const pulseRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const state = usePulseStore.getState();
        if (state.mode === 'expanded-music') {
          state.setMode(state.notifications.length > 0 ? 'notification' : (state.downloads.length > 0 ? 'download' : 'music'));
        }
        if (state.mode === 'expanded-notification') state.clearNotifications();
        if (state.mode === 'expanded-download') {
          state.setMode(state.notifications.length > 0 ? 'notification' : 'download');
        }
        if (state.mode === 'settings') state.setMode('idle');
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isExpanded = mode.startsWith('expanded-') || mode === 'settings';

  useEffect(() => {
    if (!isExpanded) {
      return;
    }

    let rafId: number;

    const handlePointerMove = (e: PointerEvent) => {
      if (!pulseRef.current) return;

      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!pulseRef.current) return;

        // Suppress collapse while any mouse button is held (e.g. dragging a slider)
        if (e.buttons !== 0) return;

        const rect = pulseRef.current.getBoundingClientRect();
        const pointerX = e.clientX;
        const pointerY = e.clientY;

        const dx = Math.max(rect.left - pointerX, 0, pointerX - rect.right);
        const dy = Math.max(rect.top - pointerY, 0, pointerY - rect.bottom);
        const distance = Math.sqrt(dx * dx + dy * dy);

        const COLLAPSE_DISTANCE = 100;

        if (distance > COLLAPSE_DISTANCE) {
          const state = usePulseStore.getState();
          if (state.mode === 'expanded-music') {
            state.setMode(state.notifications.length > 0 ? 'notification' : (state.downloads.length > 0 ? 'download' : 'music'));
          }
          if (state.mode === 'expanded-notification') state.clearNotifications();
          if (state.mode === 'expanded-download') {
            state.setMode(state.notifications.length > 0 ? 'notification' : 'download');
          }
          if (state.mode === 'settings') state.setMode('idle');
        }
      });
    };

    const handlePointerLeave = (e: PointerEvent) => {
      // If a button is held (dragging), do not collapse — pointer may leave window during drag
      if (e.buttons !== 0) return;
      const state = usePulseStore.getState();
      if (state.mode === 'expanded-music') {
        state.setMode(state.notifications.length > 0 ? 'notification' : (state.downloads.length > 0 ? 'download' : 'music'));
      }
      if (state.mode === 'expanded-notification') state.clearNotifications();
      if (state.mode === 'expanded-download') {
        state.setMode(state.notifications.length > 0 ? 'notification' : 'download');
      }
      if (state.mode === 'settings') state.setMode('idle');
    };

    window.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
      cancelAnimationFrame(rafId);
    };
  }, [isExpanded, mode]);

  const handleToggleExpand = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (mode === 'music') setMode('expanded-music');
    else if (mode === 'notification') setMode('expanded-notification');
    else if (mode === 'download') setMode('expanded-download');
    else if (mode === 'hardware-alert') setMode('expanded-hardware');
    else if (mode === 'clipboard') setMode('expanded-clipboard');
    else if (mode === 'expanded-music') setMode(notifications.length > 0 ? 'notification' : (downloads.length > 0 ? 'download' : 'music'));
    else if (mode === 'expanded-notification') setMode('notification');
    else if (mode === 'expanded-download') setMode('download');
    else if (mode === 'expanded-hardware') setMode('hardware-alert');
    else if (mode === 'expanded-clipboard') setMode('clipboard');
  };

  const handleShellKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.target !== e.currentTarget) return;
    e.preventDefault();
    if (mode === 'idle') setMode('settings');
    else handleToggleExpand(e);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setPresentationState('retracting');
    setTimeout(() => {
      setPresentationState('returning');
    }, 2800);
  };

  const currentNotification = notifications[0];
  const showPreview = currentNotification
    ? (showNotificationContent && !sensitiveApps.includes(currentNotification.appName))
    : false;

  const layout = getPresentationLayout(mode, notifications.length, downloads.length);
  const variants = layout.shell;
  const hasMediaToShow = media
    && media.playback_status !== 'Closed'
    && (!!media.title || media.playback_status === 'Playing');
  const mainStateVisible = (mode === 'idle' && (edgeHovered || privacyIndicatorVisible))
    || mode === 'music'
    || mode === 'expanded-music';

  useEffect(() => {
    const revision = ++nativeLayoutRevision.current;
    const applyLayout = async () => {
      try {
        await invoke('set_hit_region', layout.hitRegion);
        if (nativeLayoutRevision.current !== revision) return;
        await invoke('set_retraction_enabled', { enabled: layout.retractionEnabled });
      } catch (error) {
        console.warn('[Pulse Interaction] Could not apply presentation layout:', error);
      }
    };
    nativeLayoutQueue.current = nativeLayoutQueue.current.catch(() => {}).then(applyLayout);
    return () => {
      if (nativeLayoutRevision.current === revision) nativeLayoutRevision.current += 1;
    };
  }, [
    layout.hitRegion.width,
    layout.hitRegion.height,
    layout.hitRegion.pointerWidth,
    layout.hitRegion.pointerHeight,
    layout.hitRegion.pointerOffsetX,
    layout.hitRegion.pointerOffsetY,
    layout.retractionEnabled,
  ]);

  const handlePresentationAnimationComplete = () => {
    setPresentationState(state => {
      if (state === 'retracting') return 'retracted';
      if (state === 'returning') return 'visible';
      return state;
    });
  };

  return (
    <div className={`w-full h-full flex ${horizontalAlignment} items-start pt-0 pointer-events-none`}>
      <div ref={pulseRef} className="pointer-events-auto">
        <PulseShell
          width={variants.width}
          height={variants.height}
          borderRadius={variants.borderRadius}
          onClick={handleToggleExpand}
          onKeyDown={handleShellKeyDown}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onContextMenu={handleContextMenu}
          windowShown={windowShown}
          revealToken={revealToken}
          ambientVisible={mode !== 'idle' || edgeHovered || privacyIndicatorVisible}
          presentationState={presentationState}
          onPresentationAnimationComplete={handlePresentationAnimationComplete}
        >
          {/* Main State Layer - Always mounted underneath */}
          <div
            className="absolute inset-0 z-0 transition-opacity duration-300 pointer-events-none"
            aria-hidden={!mainStateVisible}
            inert={!mainStateVisible}
            style={{ opacity: mainStateVisible ? 1 : 0 }}
          >
            {hasMediaToShow ? (
              <div className="w-full h-full pointer-events-auto" role="region" aria-label={`Now playing: ${media.title || 'Media playing'}`}>
                <MusicContent media={media} mode={mode} isHovered={isHovered} />
              </div>
            ) : (
              <div className="w-full h-full relative">
                <div
                  className="flex items-center justify-center w-full h-full text-[13px] font-medium tracking-wide text-white/70 hover:text-white transition-colors pointer-events-auto cursor-pointer select-none"
                  role="button"
                  tabIndex={mode === 'idle' && !edgeHovered ? -1 : 0}
                  aria-label="Open Pulse settings"
                  onClick={(e) => { e.stopPropagation(); setMode('settings'); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      setMode('settings');
                    }
                  }}
                >
                  <span className="text-[11px] font-semibold tracking-wide">Pulse</span>
                  <span className="ml-2 rounded-md border border-white/10 bg-white/[0.035] px-1.5 py-0.5 text-[9px] font-medium tracking-normal text-white/45">Ctrl Alt P</span>
                  {privacyActive && cameraMicEnabled && (
                    <div className="flex items-center gap-1.5 ml-2 pointer-events-auto" title={privacyTitle}>
                      {privacy.camera_active && (
                        <motion.span
                          key="cam-dot"
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: [1, 1.25, 1], opacity: [1, 0.75, 1] }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                          className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)] flex-shrink-0"
                          aria-label="Camera active"
                        />
                      )}
                      {privacy.microphone_active && (
                        <motion.span
                          key="mic-dot"
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: [1, 1.25, 1], opacity: [1, 0.75, 1] }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                          className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)] flex-shrink-0"
                          aria-label="Microphone active"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Temporary Activity / Overlay Layer */}
          <div className="absolute inset-0 z-10 pointer-events-none">
            <AnimatePresence mode="sync" initial={false}>
              {(mode === "notification" || mode === "expanded-notification") && notifications.length > 0 && (
                <motion.div key="notification-container" className="absolute inset-0 w-full h-full pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18, ease: 'easeOut' }}>
                  <NotificationContent
                    notifications={notifications}
                    mode={mode}
                    showPreview={showPreview}
                    onClear={clearNotifications}
                  />
                </motion.div>
              )}

              {(mode === "download" || mode === "expanded-download") && (downloads.length > 0 || completedDownload) && (
                <motion.div key="download-container" className="absolute inset-0 w-full h-full pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18, ease: 'easeOut' }}>
                  <DownloadContent
                    downloads={completedDownload ? [completedDownload, ...downloads] : downloads}
                    mode={mode}
                  />
                </motion.div>
              )}

              {(mode === "hardware-alert" || mode === "expanded-hardware") && hardwareAlert && (
                <motion.div key="hardware-container" className="absolute inset-0 w-full h-full pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18, ease: 'easeOut' }}>
                  <HardwareContent
                    alert={hardwareAlert}
                    mode={mode}
                  />
                </motion.div>
              )}

              {(mode === "clipboard" || mode === "expanded-clipboard") && clipboardData && (
                <motion.div key="clipboard-container" className="absolute inset-0 w-full h-full pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18, ease: 'easeOut' }}>
                  <ClipboardContent
                    data={clipboardData}
                    mode={mode}
                  />
                </motion.div>
              )}

              {mode === 'system-activity' && systemActivity && (
                <motion.div key="system-activity" className="absolute inset-0 w-full h-full flex items-center justify-center gap-2.5 text-white/90 text-[13px] font-medium pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18 }} aria-live="polite">
                  {systemActivity.kind === 'bluetooth' && systemActivity.deviceClass === 'audio'
                    ? <Headphones size={16} className="text-white/75" />
                    : systemActivity.kind === 'bluetooth'
                      ? <Bluetooth size={16} className="text-white/75" />
                      : systemActivity.kind === 'usb'
                        ? <Cable size={16} className="text-white/65" />
                        : <Camera size={16} className="text-white/65" />}
                  <span className="truncate max-w-[245px]">
                    {systemActivity.kind === 'screenshot' ? 'Screenshot captured' : `${systemActivity.deviceName || (systemActivity.kind === 'bluetooth' ? 'Bluetooth device' : 'USB device')} ${systemActivity.action === 'disconnected' ? 'disconnected' : 'connected'}`}
                  </span>
                </motion.div>
              )}

              {mode === "settings" && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="w-full h-full"
                  style={{ pointerEvents: 'auto' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <SettingsPanel onClose={() => setMode('idle')} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Global Privacy Indicator for non-idle modes (music, notifications, downloads, etc.) */}
          {mode !== 'idle' && mode !== 'settings' && privacyActive && cameraMicEnabled && (
            <div
              className="absolute right-3.5 top-1/2 -translate-y-1/2 z-30 flex items-center gap-1.5 pointer-events-auto"
              title={privacyTitle}
            >
              {privacy.camera_active && (
                <motion.span
                  aria-label="Camera active"
                  animate={{ opacity: [1, 0.3, 1], scale: [1, 1.38, 1] }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)] flex-shrink-0"
                />
              )}
              {privacy.microphone_active && (
                <motion.span
                  aria-label="Microphone active"
                  animate={{ opacity: [1, 0.3, 1], scale: [1, 1.38, 1] }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut', delay: privacy.camera_active ? 0.16 : 0 }}
                  className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)] flex-shrink-0"
                />
              )}
            </div>
          )}
        </PulseShell>
      </div>
    </div>
  );
}
