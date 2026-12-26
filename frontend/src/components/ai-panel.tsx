import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api/client';
import { useAction } from '@/hooks/use-action';
import type { AiAnswer } from '@/types';
import { Badge, Panel } from './common/bits';
import { Button } from './ui/button';
import { Input } from './ui/fields';

export const AnswerText = ({ answer }: { answer: AiAnswer }) => (
  <div className="rounded-lg bg-rail p-3.5 text-sm" aria-live="polite">
    <p className="whitespace-pre-line">{answer.text}</p>
    <div className="mt-2.5">{answer.source === 'ai' ? <Badge tone="brand">Written by AI, check before you rely on it</Badge> : <Badge>Written by fixed rules, no AI used</Badge>}</div>
  </div>
);

export function ProjectAssistant({ projectId }: { projectId: string }) {
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const status = useQuery({ queryKey: ['ai-status'], queryFn: () => api.get<{ configured: boolean }>('/ai/status'), staleTime: Infinity });
  const summary = useAction(() => api.post<AiAnswer>(`/ai/projects/${projectId}/summary`), { onSuccess: setAnswer });
  const ask = useAction((question: string) => api.post<AiAnswer>(`/ai/projects/${projectId}/ask`, { question }), { onSuccess: setAnswer });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = String(new FormData(event.currentTarget).get('question')).trim();
    if (question.length >= 3) ask.mutate(question);
  };
  return (
    <Panel title="Status report" actions={<Button variant="outline" size="sm" loading={summary.isPending} onClick={() => summary.mutate()}>Write a report</Button>}>
      <div className="space-y-3">
        {status.data?.configured && (
          <form onSubmit={submit} className="flex gap-2">
            <Input name="question" placeholder="Ask about this project" aria-label="Ask about this project" maxLength={500} />
            <Button type="submit" variant="outline" loading={ask.isPending}>Ask</Button>
          </form>
        )}
        {answer ? <AnswerText answer={answer} /> : <p className="text-sm text-muted">Get a short summary of progress, risks and next steps.</p>}
      </div>
    </Panel>
  );
}
