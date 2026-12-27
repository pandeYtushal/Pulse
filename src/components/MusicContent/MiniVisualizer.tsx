import { motion, useReducedMotion } from "framer-motion";

const heights = [12, 16, 19, 19, 16, 12, 7];
const pulse = [0.22, 0.84, 0.5, 1];

export function MiniVisualizer({ playbackStatus }: { playbackStatus: string }) {
  const reduced = useReducedMotion();
  const playing = playbackStatus === "Playing";
  if (playbackStatus === "Stopped" || playbackStatus === "Closed") return null;

  return (
    <span aria-hidden="true" className="flex items-center gap-[2px]">
      {heights.map((height, index) => (
        <motion.span
          key={index}
          className="w-[2px] rounded-full bg-[#e9e9ed]"
          style={{ height }}
          animate={{ scaleY: playing ? (reduced ? 0.75 : pulse) : 0.25 }}
          transition={playing && !reduced ? {
            duration: 0.52 + index * 0.09,
            delay: -index * 0.31,
            repeat: Infinity,
            repeatType: "reverse",
            ease: "easeInOut",
          } : { duration: reduced ? 0 : 0.18 }}
        />
      ))}
    </span>
  );
}
