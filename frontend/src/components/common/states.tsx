import { CircleAlert, LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cn } from '@/utils/cn';

export const Spinner = ({ className }: { className?: string }) => (
  <div role="status" className={cn('grid place-items-center py-12 text-muted', className)}>
    <LoaderCircle className="size-5 animate-spin" aria-hidden />
    <span className="sr-only">Loading</span>
  </div>
);
export const FullPageLoader = () => <Spinner className="min-h-dvh" />;

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-sm flex-col items-center gap-3 py-12 text-center">
      <CircleAlert className="size-6 text-danger" aria-hidden />
      <p>{error.message}</p>
      {onRetry && <Button variant="outline" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 py-12 text-center">
      <Icon className="mb-1 size-7 text-muted" strokeWidth={1.5} aria-hidden />
      <h3 className="font-medium">{title}</h3>
      {children && <p className="text-sm text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Loading, error and data for one query, so no page forgets a state. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Spinner />;
}
