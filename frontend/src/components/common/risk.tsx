import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { Risk, RiskTask } from '@/types';
import { cn } from '@/utils/cn';
import { Avatar } from './bits';
import { EmptyState } from './states';

export function RiskMark({ risk, className }: { risk: Risk; className?: string }) {
  if (risk.level === 'none') return null;
  const text = risk.reasons.join('. ');
  return (
    <span title={text} className={cn('inline-flex items-center', risk.level === 'high' ? 'text-danger' : 'text-muted', className)}>
      <TriangleAlert className="size-3.5" aria-hidden />
      <span className="sr-only">{risk.level === 'high' ? 'At risk' : 'Watch'}: {text}</span>
    </span>
  );
}

export function RiskList({ risks }: { risks: RiskTask[] }) {
  if (risks.length === 0) return <EmptyState icon={ShieldCheck} title="No deadline at risk">Tasks show up here when they are late, blocked or short on time.</EmptyState>;
  return (
    <ul className="divide-y">
      {risks.map((task) => (
        <li key={task.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <RiskMark risk={task} className="mt-1" />
          <div className="min-w-0 flex-1">
            <Link to={`/tasks/${task.id}`} className="block truncate font-medium hover:underline"><span className="text-muted">{task.ref}</span> {task.title}</Link>
            <p className="text-[0.8125rem] text-muted">{task.reasons.join('. ')}</p>
          </div>
          <Avatar person={task.assignee} />
        </li>
      ))}
    </ul>
  );
}
