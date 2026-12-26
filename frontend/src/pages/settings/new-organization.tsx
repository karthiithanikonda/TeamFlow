import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/api/client';
import { PageHeader, Panel } from '@/components/common/bits';
import { FormError } from '@/components/common/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/fields';
import { useSession, useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';

export function NewOrganizationPage() {
  const { refresh, switchOrg, session } = useSession();
  const user = useUser();
  const navigate = useNavigate();
  const create = useAction((body: object) => api.post<{ id: string }>('/organizations', body), {
    toastError: false,
    success: 'Your workspace is ready',
    onSuccess: ({ id }) => void refresh().then(() => { switchOrg(id); void navigate('/dashboard'); }),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <div className="max-w-xl">
      <PageHeader title="Create an organization" description={session?.organizations.length ? 'It gets its own people, projects and data.' : 'This is your company’s workspace. If a colleague invited you, open the link in their email instead.'} />
      <Panel>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={create.error?.message} />
          <Field label="Name">{(props) => <Input name="name" required minLength={2} maxLength={80} placeholder="ABC Technologies" autoFocus {...props} />}</Field>
          <Field label="Industry">{(props) => <Input name="industry" maxLength={80} {...props} />}</Field>
          <Field label="Website">{(props) => <Input name="website" type="url" placeholder="https://" {...props} />}</Field>
          <Field label="Description">{(props) => <Textarea name="description" maxLength={500} {...props} />}</Field>
          <Button type="submit" loading={create.isPending} disabled={!user.emailVerified}>Create organization</Button>
          {!user.emailVerified && <p className="text-sm text-muted">Confirm your email address first.</p>}
        </form>
      </Panel>
    </div>
  );
}
