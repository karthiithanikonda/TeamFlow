import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/api/client';

/** Shows server errors next to the field they belong to, and everything else above the form. */
export function applyServerError<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Path<T>[]) {
  const matched = error instanceof ApiError ? (error.details ?? []).filter(({ field }) => fields.includes(field as Path<T>)) : [];
  for (const { field, message } of matched) setError(field as Path<T>, { message });
  if (matched.length === 0) setError('root', { message: error instanceof Error ? error.message : 'Something went wrong.' });
}
