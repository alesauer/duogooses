import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'btn-tactile inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-extrabold tracking-wide transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#1CB0F6] disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none',
  {
    variants: {
      variant: {
        brand:
          'bg-[#58CC02] text-white shadow-[0_4px_0_#46A302] hover:bg-[#52BE02] active:shadow-[0_1px_0_#46A302]',
        sky: 'bg-[#1CB0F6] text-white shadow-[0_4px_0_#148BC4] hover:bg-[#17A2E5] active:shadow-[0_1px_0_#148BC4]',
        gold: 'bg-[#FFC800] text-slate-900 shadow-[0_4px_0_#D9A700] hover:bg-[#F5BF00] active:shadow-[0_1px_0_#D9A700]',
        coral:
          'bg-[#FF6B6B] text-white shadow-[0_4px_0_#DC4C4C] hover:bg-[#F65E5E] active:shadow-[0_1px_0_#DC4C4C]',
        outline:
          'border-2 border-slate-200 bg-white text-slate-800 shadow-[0_3px_0_#E2E8F0] hover:bg-slate-50 active:shadow-none',
        ghost: 'bg-transparent text-slate-700 hover:bg-slate-100',
      },
      size: {
        sm: 'min-h-9 rounded-xl px-3.5 py-1.5 text-xs',
        md: 'min-h-11 px-5 py-2.5 text-sm',
        lg: 'min-h-13 rounded-2xl px-6 py-3.5 text-base',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'brand',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
