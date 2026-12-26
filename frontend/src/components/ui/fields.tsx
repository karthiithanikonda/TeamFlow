import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

const control =
  'w-full rounded-md border bg-surface px-3 text-sm text-ink transition-colors hover:border-muted/50 focus-visible:border-brand focus-visible:outline-1 focus-visible:outline-offset-0 disabled:opacity-60 aria-invalid:border-danger';

export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input className={cn(control, 'h-9 file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium', className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'min-h-20 py-2', className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<'select'>) => <select className={cn(control, 'h-9 pr-8', className)} {...props} />;

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** Connects label, control, hint and error for screen readers. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={cn('text-[0.8125rem]', error ? 'text-danger' : 'text-muted')}>{note}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50', checked ? 'bg-brand' : 'bg-muted/40')}
    >
      <span className={cn('size-5 rounded-full bg-white shadow-sm transition-transform', checked && 'translate-x-4')} />
    </button>
  );
}
