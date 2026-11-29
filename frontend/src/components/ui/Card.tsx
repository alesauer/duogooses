import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-3xl border-2 border-slate-200/90 bg-white p-5 shadow-[0_3px_0_rgba(148,163,184,0.22)]',
        className,
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: 'neutral' | 'brand' | 'sky' | 'gold' | 'coral' | 'purple';
}) {
  const tones = {
    neutral: 'bg-slate-100 text-slate-700 border-slate-200',
    brand: 'bg-[#58CC02]/15 text-[#2E7200] border-[#58CC02]/30',
    sky: 'bg-[#1CB0F6]/15 text-[#0C6E9E] border-[#1CB0F6]/30',
    gold: 'bg-[#FFC800]/20 text-[#855C00] border-[#FFC800]/40',
    coral: 'bg-[#FF6B6B]/15 text-[#B42323] border-[#FF6B6B]/30',
    purple: 'bg-violet-100 text-violet-800 border-violet-200',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-extrabold',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
