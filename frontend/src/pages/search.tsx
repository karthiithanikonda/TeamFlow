import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { File, FolderKanban, ListTodo, MessageSquare, SearchX, User, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { PageHeader, Pagination, Panel } from '@/components/common/bits';
import { EmptyState, QueryView } from '@/components/common/states';
import { Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import { useFilters } from '@/hooks/use-filters';
import type { Page } from '@/types';
import { cn } from '@/utils/cn';

type Kind = 'projects' | 'tasks' | 'people' | 'teams' | 'comments' | 'files';
interface Hit { type: Kind; id: string; title: string; subtitle: string | null; link: string }
type Result = Page<Hit> & { counts: Record<Kind, number> };
const KINDS: Record<Kind, { name: string; icon: LucideIcon }> = {
  projects: { name: 'Projects', icon: FolderKanban }, tasks: { name: 'Tasks', icon: ListTodo }, people: { name: 'People', icon: User }, teams: { name: 'Teams', icon: Users }, comments: { name: 'Comments', icon: MessageSquare }, files: { name: 'Files', icon: File },
};

export function SearchPage() {
  const org = useOrg();
  const filters = useFilters('q', 'type', 'sort');
  const query = useQuery({
    queryKey: ['search', org.id, filters.q, filters.type, filters.sort, filters.page],
    queryFn: () => api.get<Result>('/search', { q: filters.q, type: filters.type, sort: filters.sort, page: filters.page }),
    enabled: filters.q.length >= 2,
    placeholderData: keepPreviousData,
  });
  if (filters.q.length < 2) return <EmptyState icon={SearchX} title="Type at least 2 characters to search" />;
  return (
    <div className="max-w-3xl">
      <PageHeader title={`Results for “${filters.q}”`} actions={<Select aria-label="Sort by" className="w-auto" value={filters.sort} onChange={(event) => filters.set({ sort: event.target.value })}><option value="">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title</option></Select>} />
      <QueryView query={query}>
        {(data) => (
          <>
            <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Type of result">
              {(['', ...Object.keys(KINDS)] as ('' | Kind)[]).map((kind) => (
                <button key={kind} type="button" aria-pressed={filters.type === kind} onClick={() => filters.set({ type: kind })} className={cn('rounded-full border px-3 py-1 text-sm', filters.type === kind ? 'border-brand bg-brand-soft text-brand' : 'bg-surface hover:bg-rail')}>
                  {kind ? `${KINDS[kind].name} ${data.counts[kind]}` : 'Overview'}
                </button>
              ))}
            </div>
            <Panel>
              {data.items.length === 0 ? <EmptyState icon={SearchX} title="Nothing found">Try another word. You only see results you have access to.</EmptyState> : (
                <ul className="divide-y">
                  {data.items.map((hit) => {
                    const { icon: Icon, name } = KINDS[hit.type];
                    return (
                      <li key={`${hit.type}${hit.id}`}>
                        <Link to={hit.link} className="-mx-2 flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-ink/4">
                          <Icon className="mt-1 size-4 shrink-0 text-muted" aria-label={name} />
                          <span className="min-w-0"><span className="block truncate font-medium">{hit.title}</span>{hit.subtitle && <span className="block truncate text-sm text-muted">{hit.subtitle}</span>}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            <Pagination {...data} onChange={(page) => filters.set({ page })} />
          </>
        )}
      </QueryView>
    </div>
  );
}
