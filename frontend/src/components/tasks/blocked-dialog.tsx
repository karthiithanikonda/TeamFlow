import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/fields';

export function BlockedDialog({ open, onCancel, onSubmit }: { open: boolean; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(String(new FormData(event.currentTarget).get('reason')).trim());
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()} title="What is blocking this task?" description="Project managers and leads are told right away.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Reason">{(props) => <Textarea name="reason" autoFocus maxLength={500} placeholder="For example: waiting for access to the server" {...props} />}</Field>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit">Report blocker</Button></div>
      </form>
    </Dialog>
  );
}
