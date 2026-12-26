import { Download, Eye, FileText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, fileUrl } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useUser } from '@/context/session';
import { TASK_KEYS, useAction } from '@/hooks/use-action';
import type { FileItem } from '@/types';
import { formatBytes, timeAgo } from '@/utils/format';
import { EmptyState } from './states';

export function FileList({ files, canModerate, showSource, compact }: { files: FileItem[]; canModerate?: boolean; showSource?: boolean; compact?: boolean }) {
  const user = useUser();
  const [deleting, setDeleting] = useState<FileItem | null>(null);
  const remove = useAction((id: string) => api.delete(`/attachments/${id}`), { refresh: TASK_KEYS, success: 'File deleted', onSuccess: () => setDeleting(null) });
  if (files.length === 0) return compact ? null : <EmptyState icon={FileText} title="No files yet" />;
  return (
    <>
      <ul className="divide-y">
        {files.map((file) => (
          <li key={file.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <FileText className="size-5 shrink-0 text-muted" strokeWidth={1.5} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{file.fileName}</div>
              <div className="truncate text-[0.8125rem] text-muted">
                {formatBytes(file.sizeBytes)}, {file.uploadedBy?.name ?? 'former member'}, {timeAgo(file.createdAt)}
                {showSource && (file.task ? <>, <Link className="hover:underline" to={`/tasks/${file.task.id}`}>{file.task.ref}</Link></> : file.project && <>, <Link className="hover:underline" to={`/projects/${file.project.id}/files`}>{file.project.name}</Link></>)}
              </div>
            </div>
            {file.canPreview && <Button asChild variant="ghost" size="icon"><a href={fileUrl(file.id, true)} target="_blank" rel="noreferrer" aria-label={`Preview ${file.fileName}`}><Eye /></a></Button>}
            <Button asChild variant="ghost" size="icon"><a href={fileUrl(file.id)} download aria-label={`Download ${file.fileName}`}><Download /></a></Button>
            {(canModerate || file.uploadedBy?.id === user.id) && <Button variant="ghost" size="icon" aria-label={`Delete ${file.fileName}`} onClick={() => setDeleting(file)}><Trash2 /></Button>}
          </li>
        ))}
      </ul>
      <ConfirmDialog open={deleting !== null} onOpenChange={() => setDeleting(null)} title="Delete this file?" description={`${deleting?.fileName ?? ''} will be gone for everyone.`} action="Delete file" loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.id)} />
    </>
  );
}
