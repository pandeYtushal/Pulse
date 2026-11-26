import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { pulseMotion } from "../../utils/motion";

interface MiniVisualizerProps {
  playbackStatus: string;
  wide?: boolean;
}

// Uneven timing and bar heights give playback a relaxed visual flow. These
// values are decorative and follow playback status; they are not audio samples.
const ambientBars = [
  { peak: 0.25, seconds: 1.72, delay: -0.43 }, { peak: 0.48, seconds: 2.04, delay: -1.21 },
  { peak: 0.33, seconds: 1.56, delay: -0.72 }, { peak: 0.71, seconds: 2.26, delay: -1.83 },
  { peak: 0.42, seconds: 1.83, delay: -0.19 }, { peak: 0.84, seconds: 2.38, delay: -1.04 },
  { peak: 0.37, seconds: 1.68, delay: -1.46 }, { peak: 0.58, seconds: 2.12, delay: -0.67 },
  { peak: 0.29, seconds: 1.91, delay: -1.58 }, { peak: 0.77, seconds: 2.31, delay: -0.88 },
  { peak: 0.46, seconds: 1.63, delay: -1.29 }, { peak: 0.66, seconds: 2.17, delay: -0.32 },
  { peak: 0.31, seconds: 1.78, delay: -1.11 }, { peak: 0.88, seconds: 2.42, delay: -1.94 },
  { peak: 0.43, seconds: 1.59, delay: -0.56 }, { peak: 0.62, seconds: 2.09, delay: -1.37 },
  { peak: 0.28, seconds: 1.86, delay: -0.98 }, { peak: 0.73, seconds: 2.29, delay: -1.72 },
  { peak: 0.39, seconds: 1.66, delay: -0.24 }, { peak: 0.55, seconds: 2.01, delay: -1.52 },
  { peak: 0.24, seconds: 1.74, delay: -0.81 },
];

export function MiniVisualizer({ playbackStatus, wide = false }: MiniVisualizerProps) {
  const isPlaying = playbackStatus === "Playing";
  const isStopped = playbackStatus === "Stopped" || playbackStatus === "Closed";
  const reducedMotion = useReducedMotion() ?? false;

  if (wide) {
    return (
      <AnimatePresence>
        {!isStopped && (
          <motion.div
            initial={{ opacity: 0, scaleX: 0.94 }}
            animate={{ opacity: 1, scaleX: 1 }}
            exit={{ opacity: 0, scaleX: 0.94 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex h-[30px] w-[220px] items-center justify-center"
            aria-hidden="true"
          >
            <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            <span className="relative flex h-full w-[212px] items-center justify-between">
              {ambientBars.map(({ peak, seconds, delay }, index) => {
                const rest = 0.1 + ((index * 7) % 5) * 0.025;
                const trough = Math.max(0.12, peak * (index % 3 === 0 ? 0.28 : 0.46));
                return (
                  <motion.span
                    key={index}
                    className={`block w-[2px] shrink-0 rounded-full origin-center ${[5, 10, 16].includes(index) ? 'bg-rose-200/80' : 'bg-white/65'}`}
                    style={{ height: `${Math.round(4 + peak * 15)}px` }}
                    animate={{
                      scaleY: isPlaying && !reducedMotion ? [rest, peak, trough, peak * 0.72, rest] : reducedMotion ? 0.3 : 0.16,
                      opacity: isPlaying && !reducedMotion ? [0.42, 0.8, 0.48, 0.68, 0.42] : reducedMotion ? 0.68 : 0.25,
                    }}
                    transition={{
                      duration: seconds,
                      delay: isPlaying ? delay : 0,
                      repeat: isPlaying && !reducedMotion ? Infinity : 0,
                      ease: 'easeInOut',
                    }}
                  />
                );
              })}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {!isStopped && (
        <motion.div
          initial={{ opacity: 0, width: 0 }}
          animate={{ opacity: 1, width: "auto" }}
          exit={{ opacity: 0, width: 0 }}
          transition={{ duration: pulseMotion.timing.normal }}
          className="flex items-end justify-between w-[22px] h-[12px] overflow-hidden"
        >
          {[0, 1, 2, 3, 4].map((bar) => {
            const activeVariants = [
              ["30%", "70%", "40%", "90%", "30%"],
              ["50%", "100%", "40%", "80%", "50%"],
              ["40%", "80%", "90%", "50%", "40%"],
              ["60%", "90%", "40%", "100%", "60%"],
              ["40%", "70%", "50%", "90%", "40%"],
            ];

            return (
              <motion.div
                key={bar}
                animate={{
                  height: isPlaying ? activeVariants[bar] : "20%",
                  opacity: isPlaying ? 0.68 : 0.32,
                }}
                transition={{
                  duration: isPlaying ? 0.8 : 0.4,
                  repeat: isPlaying ? Infinity : 0,
                  repeatType: "mirror",
                  ease: "easeInOut",
                  delay: isPlaying ? bar * 0.15 : 0,
                }}
                className="w-[2px] bg-white/80 rounded-full origin-bottom"
                style={{ minHeight: "15%" }}
              />
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
