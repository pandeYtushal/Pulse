import { motion, useReducedMotion } from 'framer-motion';
import { Check, PlugZap, TriangleAlert, Unplug } from 'lucide-react';
import type { HardwareAlert } from '../store/pulseStore';
import { batteryDisplay } from '../utils/batteryDisplay';

interface HardwareContentProps {
  alert: HardwareAlert;
  mode: string;
}

const indicators = {
  full: { icon: Check, color: 'text-emerald-300' },
  plugged: { icon: PlugZap, color: 'text-emerald-300' },
  low: { icon: TriangleAlert, color: 'text-rose-300' },
  battery: { icon: Unplug, color: 'text-[#bbd0fa]' },
};

export function HardwareContent({ alert, mode }: HardwareContentProps) {
  const expanded = mode === 'expanded-hardware';
  const reduced = useReducedMotion();
  const { percentage, isCharging } = alert.data;
  const { state, label, detail } = batteryDisplay(percentage, isCharging);
  const { icon: Icon, color } = indicators[state];

  return (
    <div
      role="status"
      aria-atomic="true"
      className={expanded
        ? 'flex h-full flex-col justify-center gap-2 px-5'
        : 'flex h-full items-center px-3'}
    >
      <div className="flex w-full items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Icon aria-hidden="true" size={expanded ? 22 : 16} className={color + ' shrink-0'} />
          <span className={expanded ? 'font-semibold text-base' : 'text-[12px] font-semibold truncate'}>
            {label}
          </span>
        </div>
        <div className={'flex shrink-0 items-center gap-1.5 font-semibold tabular-nums ' + color}>
          <span className={expanded ? 'text-xl' : 'text-[12px]'}>{percentage}%</span>
          <svg aria-hidden="true" width={expanded ? 36 : 26} viewBox="0 0 28 14" fill="currentColor">
            <rect x=".75" y=".75" width="23.5" height="12.5" rx="3.5" stroke="currentColor" strokeWidth="1.5" fill="none" opacity=".7" />
            <rect x="26" y="5" width="2" height="4" rx="1" opacity=".7" />
            <motion.rect
              x="3" y="3" height="8" rx="1.5"
              initial={reduced ? false : { width: 0 }}
              animate={{ width: 19 * percentage / 100 }}
              transition={{ duration: reduced ? 0 : 0.36, ease: 'easeOut' }}
            />
          </svg>
        </div>
      </div>
      {expanded && <p className="text-left text-[13px] text-white/70">{detail}</p>}
    </div>
  );
}
