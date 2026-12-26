import { X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Button } from './button';
import { Input } from './fields';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  wide?: boolean;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, title, description, wide, children }: DialogProps) {
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-black/45" />
        <Primitive.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn('fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-surface p-5 shadow-xl sm:p-6', wide ? 'max-w-2xl' : 'max-w-md')}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Primitive.Title className="text-lg font-semibold">{title}</Primitive.Title>
              {description && <Primitive.Description className="mt-1 text-sm text-muted">{description}</Primitive.Description>}
            </div>
            <Primitive.Close asChild>
              <Button variant="ghost" size="icon" className="-mt-1.5 -mr-2" aria-label="Close"><X /></Button>
            </Primitive.Close>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  loading?: boolean;
  /** Text the person has to type first. Used for deletions that cannot be undone. */
  typeToConfirm?: string;
  onConfirm: () => void;
}

export function ConfirmDialog({ open, onOpenChange, title, description, action, loading, typeToConfirm, onConfirm }: ConfirmProps) {
  const [typed, setTyped] = useState('');
  return (
    <Dialog open={open} onOpenChange={(next) => { setTyped(''); onOpenChange(next); }} title={title} description={description}>
      {typeToConfirm && (
        <label className="mb-4 block space-y-1.5 text-sm">
          <span>Type <strong>{typeToConfirm}</strong> to confirm</span>
          <Input value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus />
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="danger" loading={loading} disabled={typeToConfirm !== undefined && typed !== typeToConfirm} onClick={onConfirm}>{action}</Button>
      </div>
    </Dialog>
  );
}
