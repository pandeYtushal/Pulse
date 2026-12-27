import { invoke } from "@tauri-apps/api/core";
import { playbackTicks } from "../../utils/mediaPlayback";
import { useState, useEffect, useRef } from "react";

import { MediaState } from "../../store/pulseStore";

interface ProgressProps {
  media: MediaState;
}

function formatTime(ticks: number) {
  const seconds = Math.floor(ticks / 10000000);
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function Progress({ media }: ProgressProps) {
  const dragging = useRef(false);
  const request = useRef(0);
  const [draft, setDraft] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const playing = media.playback_status === "Playing";
  const enabled = !!media.source_id && media.can_seek && media.duration > 0;

  useEffect(() => {
    if (!playing || !media.duration) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [playing, media.duration]);

  const current = playbackTicks(media.position, media.duration, playing ? now - media.timestamp : 0);
  const value = draft ?? current;
  const ticksPerSecond = 10_000_000;
  const seek = async (ticks: number) => {
    if (!enabled) return;
    const id = ++request.current;
    setFailed(false);
    try {
      await invoke("media_seek", { position: Math.round(ticks), sourceId: media.source_id, title: media.title ?? "" });
    } catch {
      if (id === request.current) setFailed(true);
    }
  };

  return (
    <div className="w-full" onClick={event => event.stopPropagation()}>
      <input
        type="range"
        className="pulse-timeline"
        style={{ "--played": (media.duration ? 100 * value / media.duration : 0) + "%" } as React.CSSProperties}
        aria-label="Playback position"
        aria-valuetext={formatTime(value) + " of " + formatTime(media.duration)}
        min={0}
        max={media.duration / ticksPerSecond}
        step={1}
        value={value / ticksPerSecond}
        disabled={!enabled}
        onPointerDown={event => {
          if (event.button !== 0) return;
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onChange={event => {
          const ticks = event.currentTarget.valueAsNumber * ticksPerSecond;
          if (dragging.current) setDraft(ticks);
          else void seek(ticks);
        }}
        onPointerUp={event => {
          if (!dragging.current) return;
          dragging.current = false;
          setDraft(null);
          void seek(event.currentTarget.valueAsNumber * ticksPerSecond);
        }}
        onLostPointerCapture={() => { dragging.current = false; setDraft(null); }}
      />
      <div className="flex justify-between text-[12px] text-white/70 tabular-nums">
        <span>{formatTime(value)}</span>
        <span role="status">{!enabled ? "Seek unavailable" : failed ? "Could not seek" : ""}</span>
        <span>-{formatTime(media.duration - value)}</span>
      </div>
    </div>
  );
}
