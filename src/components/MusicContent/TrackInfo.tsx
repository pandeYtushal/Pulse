import { motion, AnimatePresence } from "framer-motion";
import { pulseMotion } from "../../utils/motion";

interface TrackInfoProps {
  title: string;
  artist: string;
  expanded?: boolean;
}

export function TrackInfo({ title, artist, expanded = false }: TrackInfoProps) {
  return (
    <div className="flex flex-col justify-center flex-1 min-w-0 relative overflow-hidden">
      <AnimatePresence mode="popLayout">
        <motion.div
          key={title + artist}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: pulseMotion.timing.normal, ease: pulseMotion.contentTransition.ease }}
          className={expanded ? "flex flex-col min-w-0 w-full" : "flex items-baseline gap-[9px] min-w-0 w-full"}
        >
          {expanded ? (
            <>
              <strong className="truncate text-[17px] font-semibold leading-[22px]">{title || "Unknown Title"}</strong>
              <span className="truncate text-[13px] leading-[18px] text-white/75">{artist || "Unknown Artist"}</span>
            </>
          ) : (
            <>
              <strong className="truncate text-[12px] font-semibold leading-[17px]" style={{ maxWidth: artist ? "64%" : "100%" }}>
                {title || "Unknown Title"}
              </strong>
              {artist && <span className="min-w-0 flex-1 truncate notch-detail">{artist}</span>}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
