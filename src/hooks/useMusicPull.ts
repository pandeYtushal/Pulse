import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from 'react';
import { musicPull, musicRelease } from '../layout/presentation';
import { usePulseStore } from '../store/pulseStore';

interface Gesture {
  target: HTMLDivElement;
  id: number;
  start: number;
  startX: number;
  mode: string;
  moved: boolean;
}

export function useMusicPull(mode: string) {
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [pull, setPull] = useState<ReturnType<typeof musicPull> | null>(null);

  function cancel() {
    const active = gesture.current;
    gesture.current = null;
    if (active?.target.hasPointerCapture(active.id)) active.target.releasePointerCapture(active.id);
    setPull(null);
  }

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape);
      cancel();
    };
  }, [mode]);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const target = event.target as Element;
    const opening = mode === 'music' && target.closest('[data-music-handle]');
    const closing = mode === 'expanded-music' && target.closest('[data-push-player]') && !target.closest('button');
    if (!opening && !closing) return;
    gesture.current = { id: event.pointerId, target: event.currentTarget, start: event.screenY, startX: event.screenX, mode, moved: false };
    if (opening) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>, release = false) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    const store = usePulseStore.getState();
    if (store.mode !== active.mode) return cancel();
    const closing = active.mode === 'expanded-music';
    const distance = (event.screenY - active.start) * (closing ? -1 : 1);
    if (!active.moved && Math.hypot(distance, event.screenX - active.startX) >= 4) {
      active.moved = true;
      if (closing && !release) active.target.setPointerCapture(active.id);
    }
    const next = musicPull(distance, closing);
    if (!release) {
      if (active.moved) setPull(next);
      return;
    }

    suppressClick.current = active.moved || !closing;
    cancel();
    const action = musicRelease(distance, closing, active.moved);
    if (action === 'close') store.collapsePanel();
    if (action === 'open') store.setMode('expanded-music');
  }

  return {
    pull: gesture.current?.mode === mode ? pull : null,
    handlers: {
      onPointerDownCapture: start,
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => move(event),
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => move(event, true),
      onPointerCancel: cancel,
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => {
        if (gesture.current?.id === event.pointerId) cancel();
      },
      onClickCapture: (event: MouseEvent) => {
        if (suppressClick.current && event.detail !== 0) event.stopPropagation();
      },
    },
  };
}
