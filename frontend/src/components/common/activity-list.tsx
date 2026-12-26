import { History } from 'lucide-react';
import { Link } from 'react-router';
import type { Activity } from '@/types';
import { activityChanges, describeActivity } from '@/utils/activity';
import { formatDateTime } from '@/utils/format';
import { Avatar } from './bits';
import { EmptyState } from './states';

const linkFor = (entry: Activity) => {
  if (entry.action.endsWith('.deleted') || !entry.entityId) return null;
  if (entry.entityType === 'Task') return `/tasks/${entry.entityId}`;
  if (entry.entityType === 'Project') return `/projects/${entry.entityId}`;
  if (entry.entityType === 'Sprint') return `/projects/${entry.projectId}/sprints/${entry.entityId}`;
  return null;
};

export function ActivityList({ items, hideLabel }: { items: Activity[]; hideLabel?: boolean }) {
  if (items.length === 0) return <EmptyState icon={History} title="No activity yet" />;
  return (
    <ol className="divide-y">
      {items.map((entry) => {
        const link = linkFor(entry);
        const changes = activityChanges(entry);
        return (
          <li key={entry.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <Avatar person={entry.actor} />
            <div className="min-w-0 text-sm">
              <p>
                <span className="font-medium">{entry.actor?.name ?? 'Former member'}</span> {describeActivity(entry)}{' '}
                {!hideLabel && entry.entityLabel && entry.action !== 'member.joined' && (link ? <Link to={link} className="font-medium hover:underline">{entry.entityLabel}</Link> : <span className="font-medium">{entry.entityLabel}</span>)}
              </p>
              {changes.map((change) => <p key={change} className="break-words text-muted">{change}</p>)}
              <time dateTime={entry.createdAt} className="text-xs text-muted">{formatDateTime(entry.createdAt)}</time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
