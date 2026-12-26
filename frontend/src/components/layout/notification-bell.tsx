import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { NotificationList } from '@/components/common/notification-list';
import { Spinner } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import type { Notification, Page } from '@/types';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useQuery({ queryKey: ['notifications', 'count'], queryFn: () => api.get<{ count: number }>('/notifications/unread-count'), refetchInterval: 60_000 });
  const latest = useQuery({ queryKey: ['notifications', 'latest'], queryFn: () => api.get<Page<Notification>>('/notifications', { pageSize: 8 }), enabled: open });
  const count = unread.data?.count ?? 0;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}>
          <Bell />
          {count > 0 && <span className="absolute top-0.5 right-0.5 min-w-4.5 rounded-full bg-brand px-1 text-center text-[0.6875rem] leading-4.5 font-semibold text-brand-ink" data-testid="unread-count">{count > 99 ? '99+' : count}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 max-h-[70dvh] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border bg-surface shadow-lg">
          {latest.data ? <NotificationList items={latest.data.items} onOpen={() => setOpen(false)} /> : <Spinner />}
          <Link to="/notifications" onClick={() => setOpen(false)} className="sticky bottom-0 block border-t bg-surface p-3 text-center text-sm font-medium text-brand hover:underline">See all notifications</Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
