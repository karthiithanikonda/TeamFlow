import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

interface Options<Result> {
  /** Names of the queries to load again afterwards. */
  refresh?: string[];
  success?: string | ((result: Result) => string);
  onSuccess?: (result: Result) => void;
  /** Turn off when the form shows the error itself. */
  toastError?: boolean;
}

/** A write to the API with the feedback every button needs: pending state, success message, error message, fresh data. */
export function useAction<Input = void, Result = unknown>(run: (input: Input) => Promise<Result>, options: Options<Result> = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      for (const key of options.refresh ?? []) void client.invalidateQueries({ queryKey: [key] });
      if (options.success) toast.success(typeof options.success === 'function' ? options.success(result) : options.success);
      options.onSuccess?.(result);
    },
    onError: (error) => {
      if (options.toastError !== false) toast.error(error.message);
    },
  });
}

export const TASK_KEYS = ['tasks', 'task', 'board', 'files', 'dashboard', 'analytics', 'activity', 'projects', 'project', 'sprints'];
export const PROJECT_KEYS = ['projects', 'project', 'dashboard', 'analytics', 'activity', 'conversations'];
