import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { usePulseStore } from "../store/pulseStore";
import { useMusicPull } from "../hooks/useMusicPull";
import { getPresentationLayout, MUSIC_HANDLE, PLAYER_HEIGHT } from "../layout/presentation";
import { PulseShell } from "./PulseIsland/PulseShell";
import { MusicContent } from "./MusicContent";
import { NotificationContent } from "./NotificationContent";
import { DownloadContent } from "./DownloadContent";
import { HardwareContent } from "./HardwareContent";
import { ClipboardContent } from "./ClipboardContent";
import { Bluetooth, Cable, Camera, Headphones } from "lucide-react";
import { SettingsPanel } from "./SettingsPanel";
import { useSetting } from "../settings/store";

import { dismissNotification, useNotificationTimer } from '../hooks/useNotificationTimer';
import { pulseEngine } from '../engine';

interface PulseIslandProps {
  windowShown: boolean;
  revealToken: number;
}

type PulsePresentationState = 'visible' | 'retracting' | 'retracted' | 'returning';

export default function PulseIsland({ windowShown, revealToken }: PulseIslandProps) {
  useNotificationTimer(windowShown);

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
  const clearNotifications = () => notifications.forEach(item => dismissNotification(item.id));

  const showNotificationContent = usePulseStore(state => state.showNotificationContent);
  const privacy = usePulseStore(state => state.privacy);
  const privacyActive = privacy?.microphone_active || privacy?.camera_active;
  const cameraMicEnabled = useSetting('cameraMicIndicator') ?? true;
  const hoverReveal = useSetting('hoverReveal');
  const musicWidth = useSetting('musicWidth');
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
        usePulseStore.getState().collapsePanel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isExpanded = mode.startsWith('expanded-') || mode === 'settings';

  useEffect(() => {
    if (isExpanded) pulseRef.current?.querySelector<HTMLElement>('[aria-label="Pulse status panel"]')?.focus({ preventScroll: true });
    if (!isExpanded || mode === 'settings' || mode === 'expanded-notification') {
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
          if (!pulseRef.current.matches(':has(:focus-visible)')) usePulseStore.getState().collapsePanel();
        }
      });
    };

    const handlePointerLeave = (e: PointerEvent) => {
      // If a button is held (dragging), do not collapse — pointer may leave window during drag
      if (e.buttons !== 0) return;
      if (!pulseRef.current?.matches(':has(:focus-visible)')) usePulseStore.getState().collapsePanel();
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
    else if (isExpanded) usePulseStore.getState().collapsePanel();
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
  const showPreview = showNotificationContent;

  const layout = getPresentationLayout(mode, notifications.length, downloads.length, musicWidth);
  const variants = layout.shell;
  const { pull, handlers } = useMusicPull(mode);
  const reduced = useReducedMotion();
  const pullingDown = mode === 'music' && !!pull;
  const showLine = mode === 'music' && (presentationState === 'retracting' || presentationState === 'retracted');
  // Prepare room before pointer capture. The hit area stays limited to the line.
  const nativeHeight = pullingDown || (mode === 'music' && edgeHovered) ? PLAYER_HEIGHT : layout.hitRegion.height;
  const hasMediaToShow = media
    && media.playback_status !== 'Closed'
    && (!!media.title || media.playback_status === 'Playing');
  const mainStateVisible = (mode === 'idle' && ((hoverReveal && edgeHovered) || privacyIndicatorVisible))
    || mode === 'music'
    || mode === 'expanded-music';

  useEffect(() => {
    const revision = ++nativeLayoutRevision.current;
    const applyLayout = async () => {
      try {
        if (nativeLayoutRevision.current !== revision) return;
        await invoke('set_hit_region', { ...layout.hitRegion, height: nativeHeight, passive: mode === 'idle' || mode === 'music', manualOnly: mode === 'idle' && !hoverReveal });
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
    mode, hoverReveal,
    layout.hitRegion.width,
    nativeHeight,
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
      <span className="sr-only" role="status">{mode === 'notification' ? currentNotification?.appName + ' notification' : mode === 'download' && completedDownload ? 'Download finished' : privacyIndicatorVisible ? privacyTitle : ''}</span>
      <div ref={pulseRef} {...handlers} className="relative pointer-events-auto">
        <div style={pull ? {
          height: pull.height, overflow: 'hidden', borderRadius: '0 0 16px 16px',
          pointerEvents: 'none',
        } : undefined}>
        <PulseShell
          width={variants.width}
          height={pullingDown ? PLAYER_HEIGHT : variants.height}
          borderRadius={variants.borderRadius}
          onClick={handleToggleExpand}
          onKeyDown={handleShellKeyDown}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onContextMenu={handleContextMenu}
          windowShown={windowShown}
          revealToken={revealToken}
          ambientVisible={mode !== 'idle' || (hoverReveal && edgeHovered) || privacyIndicatorVisible}
          presentationState={pull || (mode !== 'music' && mode.startsWith('expanded-')) ? 'visible' : presentationState}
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
                <MusicContent media={media} mode={pullingDown ? 'expanded-music' : mode} isHovered={isHovered} />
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
          <div
            className="absolute inset-0 z-10 pointer-events-none"
            style={{ right: privacyActive && cameraMicEnabled && mode !== 'settings' ? 32 : 0 }}
          >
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
                <motion.div key="system-activity" className="absolute inset-0 w-full h-full flex items-center px-4 gap-2 text-white/90 text-[12px] font-semibold [&>svg]:shrink-0 pointer-events-auto" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2, pointerEvents: 'none' }} transition={{ duration: 0.18 }} aria-live="polite">
                  {systemActivity.kind === 'bluetooth' && systemActivity.deviceClass === 'audio'
                    ? <Headphones size={16} className="text-white/75" />
                    : systemActivity.kind === 'bluetooth'
                      ? <Bluetooth size={16} className="text-white/75" />
                      : systemActivity.kind === 'usb'
                        ? <Cable size={16} className="text-white/65" />
                        : <Camera size={16} className="text-white/65" />}
                  {systemActivity.kind === 'screenshot' ? 'Screenshot captured' : <>
                    <span className="truncate">
                      {systemActivity.deviceName || (systemActivity.kind === 'bluetooth' ? 'Bluetooth device' : 'USB device')}
                    </span>
                    <span className="notch-detail shrink-0">
                      {systemActivity.action === 'disconnected' ? 'Disconnected' : 'Connected'}
                    </span>
                  </>}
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
                  <SettingsPanel onClose={() => usePulseStore.getState().collapsePanel()} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Temporary activities reserve space for privacy dots. Music has its own indicators. */}
          {mode !== 'idle' && mode !== 'settings' && mode !== 'expanded-music' && mode !== 'music' && privacyActive && cameraMicEnabled && (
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
        {(mode === 'music' || pull) && (
          <motion.button
            data-music-handle
            type="button"
            aria-label="Open music player"
            title="Click or pull down to open Pulse"
            tabIndex={mode === 'music' ? 0 : -1}
            onClick={() => { if (mode === 'music') setMode('expanded-music'); }}
            className="absolute left-1/2 z-40 cursor-pointer touch-none rounded-full"
            style={{
              width: MUSIC_HANDLE.width, height: MUSIC_HANDLE.height,
              marginLeft: -MUSIC_HANDLE.width / 2, top: (pull?.height ?? MUSIC_HANDLE.height) - MUSIC_HANDLE.height,
              backgroundColor: privacyIndicatorVisible ? '#6ee7b7' : pull && !pull.armed ? '#93959c' : '#bbd0fa',
            }}
            initial={false}
            animate={{ opacity: showLine || pull ? 1 : 0 }}
            transition={{ duration: reduced || pull ? 0 : 0.1 }}
          />
        )}
      </div>
    </div>
  );
}
