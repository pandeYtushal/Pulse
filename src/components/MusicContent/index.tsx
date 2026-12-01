import { motion, AnimatePresence } from "framer-motion";
import { Play, Pause, SkipBack, SkipForward, Settings } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { AlbumArt } from "./AlbumArt";
import { TrackInfo } from "./TrackInfo";
import { MiniVisualizer } from "./MiniVisualizer";
import { Progress } from "./Progress";
import { MediaState, usePulseStore } from "../../store/pulseStore";
import { useSetting } from "../../settings/store";
import { pulseMotion } from "../../utils/motion";
import { getMediaPlaybackPhase } from "../../utils/mediaPlayback";

interface MusicContentProps {
  media: MediaState;
  mode: string;
  isHovered?: boolean;
}

export function MusicContent({ media, mode, isHovered = false }: MusicContentProps) {
  const isExpanded = mode === "expanded-music";
  const privacy = usePulseStore(state => state.privacy);
  const setMode = usePulseStore(state => state.setMode);
  const privacyActive = privacy?.microphone_active || privacy?.camera_active;
  const cameraMicEnabled = useSetting('cameraMicIndicator');
  const playbackPhase = getMediaPlaybackPhase(media.playback_status);
  const playbackLabel = {
    playing: 'Playing',
    paused: 'Paused',
    stopped: 'Stopped',
    closed: 'Session closed',
    unavailable: 'Status unavailable',
  }[playbackPhase];

  // MusicContent renders the compact pill while resting and expands to the
  // complete playback center when opened.

  const privacyTitle = (() => {
    if (!privacyActive) return '';
    const parts: string[] = [];
    if (privacy.camera_active) parts.push('Camera');
    if (privacy.microphone_active) parts.push('Microphone');
    const apps = privacy.active_apps?.length ? ` (${privacy.active_apps.join(', ')})` : '';
    return `${parts.join(' & ')} in use${apps}`;
  })();

  const handlePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await invoke("media_toggle");
    } catch (err) {
      console.error("[Pulse Media] Toggle failed:", err);
    }
  };

  const handleNext = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await invoke("media_next");
  };

  const handlePrev = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await invoke("media_prev");
  };

  return (
    <motion.div
      layout
      className="flex w-full h-full relative box-border"
      animate={{
        flexDirection: isExpanded ? "column" : "row",
        alignItems: isExpanded ? "center" : "center",
        justifyContent: isExpanded ? "flex-start" : "space-between",
        padding: isExpanded ? "16px" : "0 10px 0 8px",
        gap: isExpanded ? "10px" : "8px",
      }}
      transition={pulseMotion.spring}
    >
      <motion.div layout className="flex items-center gap-[8px] w-full flex-1 min-w-0" style={{ justifyContent: isExpanded ? "center" : "flex-start" }}>
        {isExpanded && (
          <motion.button
            type="button"
            aria-label="Open Pulse settings"
            title="Settings"
            onClick={(e) => { e.stopPropagation(); setMode('settings'); }}
            className="absolute right-4 top-3 z-10 flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white/85"
          >
            <Settings size={15} aria-hidden="true" />
          </motion.button>
        )}
        <AlbumArt src={media.album_art} size={isExpanded ? 56 : 22} expanded={isExpanded} />

        {!isExpanded && (
          <div className="flex-1 min-w-0 flex items-center h-full">
                <TrackInfo title={media.title || (media.playback_status === 'Playing' ? 'Media playing' : '')} artist={media.artist || ""} expanded={false} />
          </div>
        )}
      </motion.div>

      {isExpanded && (
        <motion.div layout className="w-full text-center">
          <TrackInfo title={media.title || (media.playback_status === 'Playing' ? 'Media playing' : '')} artist={media.artist || ""} expanded={true} />
          <span className="mt-1 inline-block text-[9px] font-medium uppercase tracking-[0.16em] text-white/40" aria-live="polite">
            {playbackLabel}
          </span>
        </motion.div>
      )}

      {!isExpanded && (
        <motion.div layout className="flex-shrink-0 flex items-center gap-2 pr-1">
          <motion.button
            type="button"
            aria-label={media.playback_status === "Playing" ? "Pause playback" : "Start playback"}
            onClick={handlePlayPause}
            className={`w-[22px] h-4 flex items-center justify-end overflow-hidden cursor-pointer transition-opacity ${isHovered ? 'opacity-100' : 'opacity-85'}`}
          >
            <MiniVisualizer playbackStatus={media.playback_status} />
          </motion.button>

          <AnimatePresence>
            {privacyActive && cameraMicEnabled && (
              <div className="flex items-center gap-1.5 ml-1 pointer-events-auto" title={privacyTitle}>
                {privacy.camera_active && (
                  <motion.span
                    key="music-cam-dot"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: [1, 1.25, 1], opacity: [1, 0.75, 1] }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                    className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] flex-shrink-0"
                    aria-label="Camera active"
                  />
                )}
                {privacy.microphone_active && (
                  <motion.span
                    key="music-mic-dot"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: [1, 1.25, 1], opacity: [1, 0.75, 1] }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                    className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] flex-shrink-0"
                    aria-label="Microphone active"
                  />
                )}
              </div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 3 }}
            transition={{ duration: pulseMotion.timing.normal, ease: pulseMotion.contentTransition.ease }}
            className="flex flex-col w-full gap-2 mt-auto"
          >
            <Progress media={media} />

            <div className="flex items-center justify-center gap-7">
              <motion.button
                type="button"
                aria-label="Previous track"
                disabled={!media.can_skip_previous}
                onClick={handlePrev}
                className={`flex items-center justify-center w-9 h-9 rounded transition-colors disabled:cursor-not-allowed ${media.can_skip_previous ? 'text-white/60 hover:text-white hover:bg-white/10' : 'text-white/20'}`}
              >
                <SkipBack size={20} aria-hidden="true" />
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.9 }}
                type="button"
                aria-label={media.playback_status === "Playing" ? "Pause playback" : "Start playback"}
                aria-pressed={media.playback_status === "Playing"}
                onClick={handlePlayPause}
                className={`flex items-center justify-center w-10 h-10 rounded-full bg-[#e55249] text-[#190d0c] transition-colors ${media.can_play || media.can_pause ? 'hover:bg-[#f06b61]' : 'opacity-50'}`}
              >
                {media.playback_status === "Playing" ? (
                  <Pause size={20} className="fill-current" aria-hidden="true" />
                ) : (
                  <Play size={20} className="fill-current ml-0.5" aria-hidden="true" />
                )}
              </motion.button>
              <motion.button
                type="button"
                aria-label="Next track"
                disabled={!media.can_skip_next}
                onClick={handleNext}
                className={`flex items-center justify-center w-9 h-9 rounded transition-colors disabled:cursor-not-allowed ${media.can_skip_next ? 'text-white/60 hover:text-white hover:bg-white/10' : 'text-white/20'}`}
              >
                <SkipForward size={20} aria-hidden="true" />
              </motion.button>
            </div>

            <AnimatePresence>
              {privacyActive && cameraMicEnabled && (
                <div
                  className="absolute right-5 bottom-5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 backdrop-blur-md"
                  title={privacyTitle}
                >
                  {privacy.camera_active && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse" />
                  )}
                  {privacy.microphone_active && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse" />
                  )}
                  <span className="text-[10px] text-white/70 font-medium">
                    {privacy.camera_active && privacy.microphone_active
                      ? 'Cam & Mic'
                      : privacy.camera_active
                        ? 'Camera'
                        : 'Mic'}
                  </span>
                </div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

