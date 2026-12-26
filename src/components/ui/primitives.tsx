import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#5145F5] text-white hover:bg-[#4338CA] active:bg-[#3730A3] shadow-sm shadow-[#5145F5]/20 dark:bg-[#5145F5] dark:hover:bg-[#6358FF]',
      secondary:
        'bg-slate-900 text-white hover:bg-slate-800 dark:bg-[#1E2B4A] dark:text-slate-100 dark:hover:bg-[#27365C] dark:border dark:border-[#2A3A61]',
      outline:
        'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-[#2A3A61] dark:bg-[#111A30] dark:text-slate-200 dark:hover:bg-[#182442] dark:hover:text-white',
      ghost:
        'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A1AFC5] dark:hover:bg-[#1A2644] dark:hover:text-white',
      danger: 'bg-[#E5484D] text-white hover:bg-[#DC2626] active:bg-[#B91C1C]',
      success: 'bg-[#10B981] text-white hover:bg-[#059669] active:bg-[#047857]',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
      md: 'h-10 px-4 text-sm rounded-xl gap-2',
      lg: 'h-11 px-5 text-sm rounded-xl gap-2',
      icon: 'h-9 w-9 rounded-lg p-0',
    };
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#5145F5] focus:outline-none focus:ring-2 focus:ring-[#5145F5]/20 disabled:opacity-50 dark:border-[#243252] dark:bg-[#0B1228] dark:text-slate-100 dark:placeholder:text-[#6E7FA0]',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#5145F5] focus:outline-none focus:ring-2 focus:ring-[#5145F5]/20 disabled:opacity-50 dark:border-[#243252] dark:bg-[#0B1228] dark:text-slate-100 dark:placeholder:text-[#6E7FA0]',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Label: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({
  className,
  ...props
}) => (
  <label
    className={cn('block text-xs font-semibold text-slate-700 dark:text-[#CBD5E1] mb-1.5', className)}
    {...props}
  />
);

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 transition-colors focus:border-[#5145F5] focus:outline-none focus:ring-2 focus:ring-[#5145F5]/20 dark:border-[#243252] dark:bg-[#0B1228] dark:text-slate-100 [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-[#111A30] dark:[&>option]:text-slate-100 cursor-pointer',
      className
    )}
    {...props}
  />
));
Select.displayName = 'Select';

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'rounded-2xl border border-slate-200/80 bg-white cp-card dark:border-[#1E2B4A] dark:bg-[#111A30]',
      className
    )}
    {...props}
  />
);
