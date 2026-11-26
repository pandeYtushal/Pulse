import { motion, useAnimationControls, useReducedMotion } from "framer-motion";
import React from "react";
import { useEffect } from "react";

interface PulseShellProps {
  children: React.ReactNode;
  width: number | string;
  height: number | string;
  borderRadius: number | string;
  onClick?: (e: React.MouseEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  windowShown: boolean;
  revealToken: number;
  ambientVisible: boolean;
  visualizerOnly?: boolean;
  presentationState: 'visible' | 'retracting' | 'retracted' | 'returning';
  onPresentationAnimationComplete: () => void;
}

export function PulseShell({ children, width, height, borderRadius, onClick, onKeyDown, onMouseEnter, onMouseLeave, windowShown, revealToken, ambientVisible, visualizerOnly = false, presentationState, onPresentationAnimationComplete }: PulseShellProps) {
  const controls = useAnimationControls();
  const reduceMotion = useReducedMotion() ?? false;
  const collapsedMask = "inset(0 48% 100% 48% round 50%)";
  const finalRadius = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius;
  const isRetracted = presentationState === 'retracting' || presentationState === 'retracted';
  // Keep the retraction travel stable if the content mode changes mid-motion.
  const retractDistance = 38;

  const shellAnimation = {
    width,
    height,
    borderRadius,
    y: presentationState === 'retracting'
      ? [0, -retractDistance - 1.5, -retractDistance]
      : presentationState === 'returning'
        ? [-retractDistance, 1.5, 0]
        : isRetracted ? -retractDistance : 0,
    scaleY: presentationState === 'retracting'
      ? [1, 0.86, 0.88]
      : presentationState === 'returning'
        ? [0.88, 1.015, 1]
        : isRetracted ? 0.88 : 1,
    opacity: ambientVisible ? (isRetracted ? 0.92 : 1) : 0,
  };

  useEffect(() => {
    if (!windowShown) {
      controls.stop();
      controls.set({ clipPath: collapsedMask, scaleY: 0.04, transformOrigin: 'top center' });
      return;
    }

    controls.stop();
    if (reduceMotion) {
      controls.set({ clipPath: `inset(0 0 0 0 round ${finalRadius})`, scaleY: 1, transformOrigin: 'top center' });
      return;
    }

    controls.set({ clipPath: collapsedMask, scaleY: 0.04, transformOrigin: 'top center' });
    void controls.start({
      clipPath: [
        collapsedMask,
        'inset(0 38% 68% 38% round 50%)',
        `inset(0 -1% -1% -1% round ${finalRadius})`,
        `inset(0 0 0 0 round ${finalRadius})`,
      ],
      scaleY: [0.04, 0.48, 1.012, 1],
      transition: {
        duration: 0.58,
        ease: [0.22, 1, 0.36, 1],
        times: [0, 0.3, 0.82, 1],
      },
    });
  }, [controls, finalRadius, reduceMotion, revealToken, windowShown]);

  return (
    <motion.div
      layout
      initial={false}
      animate={shellAnimation}
      onAnimationComplete={onPresentationAnimationComplete}
      transition={{
        width: { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] },
        height: { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] },
        borderRadius: { duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] },
        y: {
          duration: reduceMotion ? 0 : presentationState === 'retracting' ? 0.24 : 0.29,
          ease: presentationState === 'retracting' ? [0.22, 0.88, 0.25, 1] : [0.16, 1, 0.3, 1],
          times: [0, 0.82, 1],
        },
        scaleY: {
          duration: reduceMotion ? 0 : presentationState === 'retracting' ? 0.24 : 0.29,
          ease: [0.22, 0.88, 0.25, 1],
          times: [0, 0.82, 1],
        },
        opacity: { duration: reduceMotion ? 0 : 0.16, ease: 'easeOut' },
      }}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="pointer-events-auto relative overflow-hidden text-white flex flex-col cursor-pointer"
      role={visualizerOnly ? 'button' : 'region'}
      aria-label={visualizerOnly ? 'Now playing visualizer. Activate to open media controls.' : 'Pulse status panel'}
      aria-hidden={!ambientVisible}
      tabIndex={ambientVisible ? 0 : -1}
      style={{ transformOrigin: 'top center', pointerEvents: ambientVisible ? 'auto' : 'none' }}
    >
      <motion.div
        initial={{ clipPath: collapsedMask, scaleY: 0.04, transformOrigin: 'top center' }}
        animate={controls}
        className="absolute inset-0 box-border h-full w-full"
        style={{
          transformOrigin: 'top center',
          borderRadius,
          backgroundColor: visualizerOnly ? 'transparent' : 'rgba(18, 18, 20, 0.94)',
          border: visualizerOnly ? '1px solid transparent' : '1px solid rgba(255, 255, 255, 0.06)',
          backdropFilter: visualizerOnly ? 'none' : 'blur(4px)',
          boxShadow: visualizerOnly ? 'none' : '0 4px 18px rgba(0,0,0,0.18)',
          transition: 'border-radius 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <motion.div
          className="absolute inset-0"
          animate={{ opacity: isRetracted ? 0.16 : 1, scaleY: isRetracted ? 0.72 : 1 }}
          transition={{ duration: isRetracted ? 0.14 : 0.18, ease: [0.22, 0.88, 0.25, 1] }}
          style={{ transformOrigin: 'top center', pointerEvents: isRetracted ? 'none' : 'auto' }}
        >
          {children}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
