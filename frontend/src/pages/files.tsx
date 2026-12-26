import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { PageHeader, Pagination, Panel, SearchInput } from '@/components/common/bits';
import { FileList } from '@/components/common/file-list';
import { QueryView } from '@/components/common/states';
import { useOrg } from '@/context/session';
import { useDebounced } from '@/hooks/use-debounced';
import type { FileItem, Page } from '@/types';

export function FilesPage() {
  const org = useOrg();
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(text);
  const query = useQuery({ queryKey: ['files', org.id, search, page], queryFn: () => api.get<Page<FileItem>>('/attachments', { search, page }) });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Files" description="Documents from every project you can see. Upload new ones inside a project or task." />
      <SearchInput className="mb-4" value={text} onChange={(value) => { setText(value); setPage(1); }} placeholder="Search files" />
      <QueryView query={query}>{(data) => <><Panel><FileList files={data.items} showSource /></Panel><Pagination {...data} onChange={setPage} /></>}</QueryView>
    </div>
  );
}
