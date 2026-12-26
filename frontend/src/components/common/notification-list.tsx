import { BellOff } from 'lucide-react';
import { useNavigate } from 'react-router';
import { api } from '@/api/client';
import { useAction } from '@/hooks/use-action';
import type { Notification } from '@/types';
import { useSession } from '@/context/session';
import { cn } from '@/utils/cn';
import { timeAgo } from '@/utils/format';
import { EmptyState } from './states';

export function NotificationList({ items, onOpen }: { items: Notification[]; onOpen?: () => void }) {
  const navigate = useNavigate();
  const { org, switchOrg, session } = useSession();
  const markRead = useAction((id: string) => api.post(`/notifications/${id}/read`), { refresh: ['notifications'] });
  if (items.length === 0) return <EmptyState icon={BellOff} title="Nothing new">Assignments, mentions and deadlines will show up here.</EmptyState>;

  const open = (item: Notification) => {
    if (!item.readAt) markRead.mutate(item.id);
    // The link may belong to another of the person's organizations.
    if (item.organizationId && item.organizationId !== org?.id && session?.organizations.some(({ id }) => id === item.organizationId)) switchOrg(item.organizationId);
    if (item.link) void navigate(item.link);
    onOpen?.();
  };
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => open(item)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-ink/4">
            <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', item.readAt ? 'bg-transparent' : 'bg-brand')} />
            <span className="min-w-0 flex-1">
              <span className={cn('block text-sm', !item.readAt && 'font-medium')}>{item.title}{!item.readAt && <span className="sr-only"> (unread)</span>}</span>
              {item.body && <span className="block truncate text-[0.8125rem] text-muted">{item.body}</span>}
              <span className="text-xs text-muted">{timeAgo(item.createdAt)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
