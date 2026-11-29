import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from '@/lib/utils';

interface ProgressBarProps {
  value: number;
  max?: number;
  color?: 'brand' | 'sky' | 'gold' | 'coral';
  label?: string;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  color = 'brand',
  label,
  className,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const fills = {
    brand: 'bg-[#58CC02]',
    sky: 'bg-[#1CB0F6]',
    gold: 'bg-[#FFC800]',
    coral: 'bg-[#FF6B6B]',
  };
  return (
    <ProgressPrimitive.Root
      value={pct}
      aria-label={label || 'Progresso'}
      className={cn(
        'relative h-3.5 w-full overflow-hidden rounded-full bg-slate-200/90',
        className,
      )}
    >
      <ProgressPrimitive.Indicator
        className={cn('h-full rounded-full transition-all duration-300', fills[color])}
        style={{ width: `${pct}%` }}
      />
    </ProgressPrimitive.Root>
  );
}
