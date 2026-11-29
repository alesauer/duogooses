import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export type MascotMood = 'happy' | 'celebrating' | 'encouraging' | 'thinking' | 'sleeping';

interface MascotProps {
  mood?: MascotMood;
  size?: 'sm' | 'md' | 'lg';
  speech?: string;
  className?: string;
}

/**
 * Original friendly Goose mascot (DuoGooses) — zero proprietary third-party assets.
 */
export function Mascot({ mood = 'happy', size = 'md', speech, className }: MascotProps) {
  const dims = {
    sm: 'h-14 w-14',
    md: 'h-20 w-20',
    lg: 'h-28 w-28',
  }[size];

  const animateProps =
    mood === 'celebrating'
      ? { y: [0, -8, 0], rotate: [0, -4, 4, 0] }
      : mood === 'happy'
        ? { y: [0, -3, 0] }
        : {};

  return (
    <div className={cn('inline-flex items-center gap-3', className)}>
      <motion.div
        animate={animateProps}
        transition={{ duration: mood === 'celebrating' ? 0.9 : 2.8, repeat: Infinity, ease: 'easeInOut' }}
        className={cn('shrink-0', dims)}
        aria-hidden="true"
      >
        <svg viewBox="0 0 128 128" fill="none" className="h-full w-full drop-shadow-sm">
          <rect width="128" height="128" rx="34" fill={mood === 'encouraging' ? '#1CB0F6' : '#58CC02'} />
          {/* Body / Head */}
          <path
            d="M36 78C36 56 48 40 64 40C80 40 92 56 92 78C92 98 80 108 64 108C48 108 36 98 36 78Z"
            fill="#FFFFFF"
          />
          {/* Golden Feather Tuft */}
          <path
            d="M50 38C51 27 60 24 64 31C68 23 78 26 78 38"
            stroke="#FFC800"
            strokeWidth="6"
            strokeLinecap="round"
          />
          {/* Celebration Wings */}
          {mood === 'celebrating' && (
            <>
              <path d="M26 76C18 64 22 54 34 62" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
              <path d="M102 76C110 64 106 54 94 62" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
            </>
          )}
          {/* Eyes */}
          {mood === 'sleeping' ? (
            <>
              <path d="M44 62C47 66 53 66 56 62" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
              <path d="M72 62C75 66 81 66 84 62" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="50" cy="61" r="6.5" fill="#1E293B" />
              <circle cx="78" cy="61" r="6.5" fill="#1E293B" />
              <circle cx="52" cy="59" r="2.2" fill="#FFFFFF" />
              <circle cx="80" cy="59" r="2.2" fill="#FFFFFF" />
            </>
          )}
          {/* Thinking brow */}
          {mood === 'thinking' && (
            <path d="M70 50L86 47" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
          )}
          {/* Rosy cheeks */}
          <ellipse cx="40" cy="73" rx="6" ry="3.5" fill="#FF6B6B" opacity="0.45" />
          <ellipse cx="88" cy="73" rx="6" ry="3.5" fill="#FF6B6B" opacity="0.45" />
          {/* Friendly Orange Beak */}
          <path
            d="M52 72C52 68 58 66 64 66C70 66 76 68 76 72C76 78 70 83 64 83C58 83 52 78 52 72Z"
            fill="#FF9600"
          />
          <path
            d={mood === 'encouraging' ? 'M57 76C61 74 67 74 71 76' : 'M57 73C60 77 68 77 71 73'}
            stroke="#B45309"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </motion.div>
      {speech && (
        <div className="relative rounded-2xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-xs">
          {speech}
        </div>
      )}
    </div>
  );
}
