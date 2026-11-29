import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: string };
type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string };

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, ...props }, ref) => {
    const field = (
      <input
        ref={ref}
        className={cn(
          'min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 transition focus:border-[#58CC02] focus:bg-white focus:outline-none',
          className,
        )}
        {...props}
      />
    );
    if (!label) return field;
    return (
      <label className="block space-y-1">
        <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
          {label}
        </span>
        {field}
      </label>
    );
  },
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, ...props }, ref) => {
    const field = (
      <textarea
        ref={ref}
        className={cn(
          'w-full rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-4 py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 transition focus:border-[#58CC02] focus:bg-white focus:outline-none',
          className,
        )}
        {...props}
      />
    );
    if (!label) return field;
    return (
      <label className="block space-y-1">
        <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
          {label}
        </span>
        {field}
      </label>
    );
  },
);
Textarea.displayName = 'Textarea';
