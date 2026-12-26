import { Upload } from 'lucide-react';
import { useRef } from 'react';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { useAction } from '@/hooks/use-action';

const ALL = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.pptx,.zip,.txt,.md,.csv,.json';
export const IMAGES = '.png,.jpg,.jpeg,.gif,.webp';

export function UploadButton({ path, method = 'POST', refresh, label = 'Upload file', accept = ALL, onDone }: { path: string; method?: 'POST' | 'PUT'; refresh: string[]; label?: string; accept?: string; onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useAction((file: File) => api.upload(path, file, method), { refresh, success: 'File uploaded', onSuccess: onDone });
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload.mutate(file);
          event.target.value = '';
        }}
      />
      <Button variant="outline" size="sm" loading={upload.isPending} onClick={() => input.current?.click()}><Upload /> {label}</Button>
    </>
  );
}
