import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { PageHeader, StatusDot } from '@/components/common/bits';
import { QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import type { Page, Project, Task } from '@/types';
import { cn } from '@/utils/cn';
import { formatDay, inputDay, isOverdue, localDay } from '@/utils/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The weeks of a month, Monday first, including the days that fill up the first and last week. */
export function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, index) => localDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)));
}

export function CalendarPage() {
  const org = useOrg();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [assigneeId, setAssigneeId] = useState('me');
  const [projectId, setProjectId] = useState('');
  const days = monthGrid(month.getFullYear(), month.getMonth());
  const params = { dueFrom: days[0], dueTo: days.at(-1), assigneeId, projectId, sort: 'dueDate', order: 'asc', pageSize: 100 };
  const query = useQuery({ queryKey: ['tasks', org.id, 'calendar', params], queryFn: () => api.get<Page<Task>>('/tasks', params) });
  const projects = useQuery({ queryKey: ['projects', org.id, 'options'], queryFn: () => api.get<Page<Project>>('/projects', { pageSize: 100, sort: 'name', order: 'asc' }) });
  const shift = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  const today = localDay();
  return (
    <>
      <PageHeader
        title={new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(month)}
        description="Task deadlines"
        actions={<>
          <Select aria-label="Whose tasks" className="w-auto" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}><option value="me">My tasks</option><option value="">All tasks</option></Select>
          <Select aria-label="Project" className="w-auto max-w-44" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">All projects</option>{projects.data?.items.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</Select>
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft /></Button>
          <Button variant="outline" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</Button>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight /></Button>
        </>}
      />
      <QueryView query={query}>
        {(data) => (
          <>
            {data.total > data.items.length && <p className="mb-3 text-sm text-muted">Showing the first {data.items.length} of {data.total} deadlines. Choose a project to see all of them.</p>}
            {/* On phones only the days that have a deadline are listed. */}
            <div className="overflow-hidden rounded-xl border bg-surface md:grid md:grid-cols-7">
              {WEEKDAYS.map((name) => <div key={name} className="border-b px-2.5 py-2 text-[0.8125rem] text-muted max-md:hidden">{name}</div>)}
              {days.map((day, index) => {
                const tasks = data.items.filter((task) => inputDay(task.dueDate) === day);
                const outside = Number(day.slice(5, 7)) !== month.getMonth() + 1;
                return (
                  <div key={day} className={cn('min-h-28 min-w-0 border-b p-1.5 md:border-r', index % 7 === 6 && 'md:border-r-0', outside && 'bg-rail/60 text-muted', tasks.length === 0 && 'max-md:hidden', 'max-md:min-h-0 max-md:p-3')}>
                    <time dateTime={day} className={cn('mb-1 inline-grid h-6 min-w-6 place-items-center rounded-full px-1 text-[0.8125rem] tabular-nums', day === today && 'bg-brand font-semibold text-brand-ink')}><span className="md:hidden">{formatDay(day, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="max-md:hidden">{Number(day.slice(8))}</span></time>
                    <ul className="space-y-0.5">
                      {tasks.map((task) => <li key={task.id}><Link to={`/tasks/${task.id}`} title={`${task.ref} ${task.title}`} className={cn('flex items-center gap-1.5 rounded px-1 py-0.5 text-[0.8125rem] hover:bg-ink/6', isOverdue(task) && 'text-danger', task.status === 'DONE' && 'text-muted line-through')}><StatusDot status={task.status} /><span className="truncate">{task.title}</span></Link></li>)}
                    </ul>
                  </div>
                );
              })}
              {data.items.length === 0 && <p className="p-6 text-center text-sm text-muted md:hidden">No deadlines this month.</p>}
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}
