import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useRealtime } from '@/context/realtime';
import type { Person, Priority, ProjectStatus, TaskStatus } from '@/types';
import { cn } from '@/utils/cn';
import { label, PRIORITIES, STATUS_COLOR, TASK_STATUSES } from '@/utils/format';
import { Button } from '../ui/button';
import { Input } from '../ui/fields';

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export const Panel = ({ title, actions, className, children }: { title?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={cn('min-w-0 rounded-xl border bg-surface p-4 sm:p-5', className)}>
    {(title || actions) && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {actions}
      </div>
    )}
    {children}
  </section>
);

const initials = (name: string) => name.split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

export function Avatar({ person, size = 28, presence }: { person: Person | null; size?: number; presence?: boolean }) {
  const { online } = useRealtime();
  const style = { width: size, height: size, fontSize: size * 0.38 };
  return (
    <span className="relative inline-flex shrink-0" title={person?.name ?? 'Unassigned'}>
      {person?.hasAvatar ? (
        <img src={`/api/v1/users/${person.id}/avatar`} alt="" loading="lazy" style={style} className="rounded-full object-cover" />
      ) : (
        <span style={style} aria-hidden className={cn('grid place-items-center rounded-full font-semibold', person ? 'bg-brand-soft text-brand' : 'border border-dashed border-muted/60 text-muted')}>
          {person ? initials(person.name) : '?'}
        </span>
      )}
      {presence && person && (
        <span className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface', online.has(person.id) ? 'bg-(--status-done)' : 'bg-(--status-todo)')}>
          <span className="sr-only">{online.has(person.id) ? 'Online' : 'Offline'}</span>
        </span>
      )}
    </span>
  );
}

export const PersonLine = ({ person, detail, presence }: { person: Person | null; detail?: ReactNode; presence?: boolean }) => (
  <span className="flex min-w-0 items-center gap-2.5">
    <Avatar person={person} presence={presence} />
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium">{person?.name ?? 'Unassigned'}</span>
      {detail && <span className="block truncate text-[0.8125rem] text-muted">{detail}</span>}
    </span>
  </span>
);

export const StatusDot = ({ status }: { status: TaskStatus }) => <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[status] }} />;

export const StatusLabel = ({ status }: { status: TaskStatus }) => (
  <span className="inline-flex items-center gap-1.5 text-[0.8125rem] whitespace-nowrap">
    <StatusDot status={status} />
    {label(status)}
  </span>
);

/** Four bars, like a signal meter, so the level is readable without colour. */
export function PriorityMark({ priority, showLabel }: { priority: Priority; showLabel?: boolean }) {
  const level = PRIORITIES.indexOf(priority);
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.8125rem] whitespace-nowrap" title={`${label(priority)} priority`}>
      <span className="flex h-3 items-end gap-0.5" aria-hidden>
        {PRIORITIES.map((name, index) => (
          <span key={name} style={{ height: `${40 + index * 20}%` }} className={cn('w-[3px] rounded-sm', index > level ? 'bg-ink/15' : priority === 'CRITICAL' ? 'bg-(--status-blocked)' : 'bg-ink/70')} />
        ))}
      </span>
      <span className={showLabel ? undefined : 'sr-only'}>{label(priority)}</span>
    </span>
  );
}

export const Badge = ({ className, tone = 'neutral', ...props }: ComponentProps<'span'> & { tone?: 'neutral' | 'brand' | 'warn' | 'danger' }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
      { neutral: 'bg-ink/7 text-ink', brand: 'bg-brand-soft text-brand', warn: 'bg-warn-soft text-ink', danger: 'bg-danger-soft text-danger' }[tone],
      className,
    )}
    {...props}
  />
);

export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => <Badge tone={status === 'ACTIVE' ? 'brand' : status === 'ON_HOLD' ? 'warn' : 'neutral'}>{label(status)}</Badge>;

/** Where the work of a project stands: one band per status, in workflow order. */
export function FlowBar({ byStatus, legend }: { byStatus: Record<TaskStatus, number>; legend?: boolean }) {
  const order: TaskStatus[] = ['DONE', 'IN_REVIEW', 'IN_PROGRESS', 'BLOCKED', 'TODO'];
  const total = TASK_STATUSES.reduce((sum, status) => sum + byStatus[status], 0);
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-ink/7" role="img" aria-label={total ? order.map((status) => `${label(status)} ${byStatus[status]}`).join(', ') : 'No tasks yet'}>
        {order.map((status) => byStatus[status] > 0 && <span key={status} title={`${label(status)}: ${byStatus[status]}`} style={{ flexGrow: byStatus[status], background: STATUS_COLOR[status] }} />)}
      </div>
      {legend && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem]">
          {order.map((status) => (
            <li key={status} className="flex items-center gap-1.5">
              <StatusDot status={status} />
              <span className="text-muted">{label(status)}</span>
              <span className="font-medium tabular-nums">{byStatus[status]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const ProgressBar = ({ value, label: text }: { value: number; label: string }) => (
  <div className="flex items-center gap-3">
    <div role="progressbar" aria-label={text} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden rounded-full bg-ink/8">
      <div className="h-full rounded-full bg-(--status-done) transition-[width]" style={{ width: `${value}%` }} />
    </div>
    <span className="w-9 text-right text-[0.8125rem] font-medium tabular-nums">{value}%</span>
  </div>
);

export function Stat({ label: name, value, tone, hint }: { label: string; value: ReactNode; tone?: 'danger'; hint?: string }) {
  return (
    <div className="rounded-xl border bg-surface px-4 py-3.5">
      <div className="text-[0.8125rem] text-muted">{name}</div>
      <div className={cn('mt-0.5 text-2xl font-semibold tracking-tight tabular-nums', tone === 'danger' && Number(value) > 0 && 'text-danger')}>{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

export const SearchInput = ({ value, onChange, placeholder, className }: { value: string; onChange: (value: string) => void; placeholder: string; className?: string }) => (
  <div className={cn('relative w-full sm:w-64', className)}>
    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
    <Input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} className="pl-9" />
  </div>
);

export function Pagination({ page, pageCount, total, onChange }: { page: number; pageCount: number; total: number; onChange: (page: number) => void }) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
      <span>{total} results</span>
      <span className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft /></Button>
        <span className="tabular-nums">Page {page} of {pageCount}</span>
        <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= pageCount} onClick={() => onChange(page + 1)}><ChevronRight /></Button>
      </span>
    </nav>
  );
}

export const Table = ({ head, children }: { head: ReactNode[]; children: ReactNode }) => (
  <div className="overflow-x-auto rounded-xl border bg-surface">
    <table className="w-full text-left text-sm">
      <thead className="border-b text-[0.8125rem] text-muted">
        <tr>{head.map((cell, index) => <th key={index} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{cell}</th>)}</tr>
      </thead>
      <tbody className="divide-y [&_td]:px-4 [&_td]:py-3">{children}</tbody>
    </table>
  </div>
);
