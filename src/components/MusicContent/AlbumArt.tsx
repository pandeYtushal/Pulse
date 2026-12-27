import { matchesChromeIcon } from '../../utils/mediaPlayback';
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { Disc3 } from "lucide-react";
import { pulseMotion } from "../../utils/motion";

interface AlbumArtProps {
  src?: string;
  size: number;
  expanded?: boolean;
  chrome: boolean;
}

// Windows sometimes supplies Chrome's icon as the track thumbnail.
// Check only local Chrome artwork, once when the image loads.
function isChromeIcon(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(image, 0, 0, 16, 16);
  return matchesChromeIcon(ctx.getImageData(0, 0, 16, 16).data);
}

export function AlbumArt({ src, size, expanded = false, chrome }: AlbumArtProps) {
  const [icon, setIcon] = useState<string>();
  const [broken, setBroken] = useState<string>();
  const showArtwork = src && src !== broken && !(expanded && chrome && src === icon);
  const borderRadius = expanded ? 12 : 6;

  return (
    <motion.div
      layout
      className="relative flex-shrink-0 flex items-center justify-center bg-white/10 border border-white/10 overflow-hidden shadow-sm"
      animate={{
        width: size,
        height: size,
        borderRadius: borderRadius,
      }}
      transition={pulseMotion.spring}
    >
      <AnimatePresence mode="popLayout">
        <motion.div
          key={showArtwork ? (chrome ? "browser:" : "art:") + src : "empty"}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: pulseMotion.timing.normal, ease: "easeInOut" }}
          className="absolute inset-0 w-full h-full flex items-center justify-center"
        >
          {showArtwork ? (
            <img
              src={src}
              className="w-full h-full object-cover"
              alt=""
              onError={() => setBroken(src)}
              onLoad={event => {
                if (chrome && src.startsWith("data:") && isChromeIcon(event.currentTarget)) setIcon(src);
              }}
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#39465d] to-[#202127]">
              <Disc3 size={size * 0.62} strokeWidth={1.4} className="text-[#bbd0fa]" aria-hidden="true" />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
