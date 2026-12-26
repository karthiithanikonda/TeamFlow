import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { api } from '@/api/client';
import { PageHeader } from '@/components/common/bits';
import { EmptyState, QueryView } from '@/components/common/states';
import { formatDateTime } from '@/utils/format';

interface DevEmail { to: string; subject: string; text: string; sentAt: string; link?: { label: string; url: string } }

/** Shows emails that a mail server would have sent. The API behind it exists only outside production. */
export function DevInboxPage() {
  const query = useQuery({ queryKey: ['dev-inbox'], queryFn: () => api.get<DevEmail[]>('/dev/emails'), refetchInterval: 3000 });
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader title="Development inbox" description="No mail server is configured, so emails land here instead. This page does not exist in production." />
      <QueryView query={query}>
        {(emails) => emails.length === 0 ? <EmptyState icon={Inbox} title="No emails yet">Create an account or invite someone.</EmptyState> : (
          <ul className="space-y-3">
            {emails.map((email, index) => (
              <li key={index} className="rounded-xl border bg-surface p-4">
                <div className="text-[0.8125rem] text-muted">To {email.to}, {formatDateTime(email.sentAt)}</div>
                <h2 className="font-medium">{email.subject}</h2>
                <p className="mt-1 text-sm whitespace-pre-line">{email.text}</p>
                {email.link && <a href={email.link.url} className="mt-2 inline-block text-sm font-medium text-brand underline">{email.link.label}</a>}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </div>
  );
}
