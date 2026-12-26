import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { PageHeader, Pagination, Panel } from '@/components/common/bits';
import { NotificationList } from '@/components/common/notification-list';
import { QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { useAction } from '@/hooks/use-action';
import { useFilters } from '@/hooks/use-filters';
import type { Notification, Page } from '@/types';

export function NotificationsPage() {
  const filters = useFilters('show');
  const query = useQuery({ queryKey: ['notifications', 'list', filters.show, filters.page], queryFn: () => api.get<Page<Notification>>('/notifications', { unread: filters.show === 'unread' || undefined, page: filters.page }) });
  const readAll = useAction(() => api.post('/notifications/read-all'), { refresh: ['notifications'], success: 'All notifications are marked as read' });
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Notifications"
        actions={<>
          <Select aria-label="Show" className="w-auto" value={filters.show} onChange={(event) => filters.set({ show: event.target.value })}><option value="">All</option><option value="unread">Unread</option></Select>
          <Button variant="outline" loading={readAll.isPending} onClick={() => readAll.mutate()}>Mark all as read</Button>
        </>}
      />
      <QueryView query={query}>
        {(data) => <><Panel className="overflow-hidden p-0 sm:p-0"><NotificationList items={data.items} /></Panel><Pagination {...data} onChange={(page) => filters.set({ page })} /></>}
      </QueryView>
    </div>
  );
}
