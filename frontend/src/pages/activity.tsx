import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { ActivityList } from '@/components/common/activity-list';
import { PageHeader, Pagination, Panel } from '@/components/common/bits';
import { QueryView } from '@/components/common/states';
import { Input, Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import { useFilters } from '@/hooks/use-filters';
import type { Activity, Page } from '@/types';

const TYPES = ['Organization', 'Member', 'Invitation', 'Team', 'Project', 'Task', 'Sprint'];

export function ActivityPage() {
  const org = useOrg();
  const filters = useFilters('type', 'from', 'to');
  const params = { entityType: filters.type, from: filters.from, to: filters.to, page: filters.page, pageSize: 30 };
  const query = useQuery({ queryKey: ['activity', org.id, params], queryFn: () => api.get<Page<Activity>>('/activity', params) });
  return (
    <div className="max-w-3xl">
      <PageHeader title="Activity" description="Who changed what, and when. Nobody can edit this history." />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select aria-label="Type" className="w-auto" value={filters.type} onChange={(event) => filters.set({ type: event.target.value })}><option value="">Everything</option>{TYPES.map((type) => <option key={type}>{type}</option>)}</Select>
        <Input type="date" aria-label="From" className="w-auto" value={filters.from} onChange={(event) => filters.set({ from: event.target.value })} />
        <Input type="date" aria-label="To" className="w-auto" value={filters.to} onChange={(event) => filters.set({ to: event.target.value })} />
      </div>
      <QueryView query={query}>{(data) => <><Panel><ActivityList items={data.items} /></Panel><Pagination {...data} onChange={(page) => filters.set({ page })} /></>}</QueryView>
    </div>
  );
}
