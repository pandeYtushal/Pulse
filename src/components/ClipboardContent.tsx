import { motion } from 'framer-motion';
import { Copy, FileText, Image as ImageIcon } from 'lucide-react';
import type { ClipboardData } from '../store/pulseStore';
import { pulseMotion } from '../utils/motion';

interface ClipboardContentProps {
  data: ClipboardData;
  mode: string;
}

export function ClipboardContent({ data, mode }: ClipboardContentProps) {
  const isExpanded = mode === 'expanded-clipboard';
  const isFiles = data.kind === 'file' || data.kind === 'multiple_files';
  const Icon = data.kind === 'image' ? ImageIcon : isFiles ? FileText : Copy;
  const label = data.kind === 'image'
    ? 'Image copied'
    : data.kind === 'multiple_files'
      ? `${data.fileCount ?? 0} files copied`
      : data.kind === 'file'
        ? 'File copied'
        : 'Copied';

  return (
    <motion.div
      layout
      className="flex w-full h-full box-border items-center cursor-default"
      animate={{
        padding: isExpanded ? '20px' : '0 16px',
        gap: isExpanded ? 14 : 8,
      }}
      transition={pulseMotion.spring}
    >
      <motion.div
        layout
        className="flex items-center justify-center rounded-md bg-white/5 text-[#bbd0fa] shrink-0"
        animate={{ width: isExpanded ? 44 : 20, height: isExpanded ? 44 : 20 }}
      >
        <Icon size={isExpanded ? 21 : 15} />
      </motion.div>
      <motion.div
        layout
        className={isExpanded ? "flex flex-col min-w-0" : "flex items-center gap-2 min-w-0"}
      >
        <motion.span className={`text-white font-semibold shrink-0 ${isExpanded ? 'text-[13px]' : 'text-[12px] truncate'}`}>
          {label}
        </motion.span>
        {data.preview && (
          <motion.span
            className={`max-w-full ${isExpanded ? 'mt-1 text-white/75 text-[12px] break-all line-clamp-3' : 'notch-detail truncate'}`}
            aria-label="Temporary clipboard preview"
          >
            “{data.preview}”
          </motion.span>
        )}
      </motion.div>
    </motion.div>
  );
}
