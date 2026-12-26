import { z } from 'zod';

/** Calendar day such as 2026-01-31. null clears the date. */
export const dayField = z.iso
  .date('Enter a valid date.')
  .transform((value) => new Date(`${value}T00:00:00Z`))
  .nullish();

export const longText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null));

export const searchField = z.string().trim().max(100).optional();
export const sortOrder = z.enum(['asc', 'desc']);
export const flag = z.enum(['true', 'false']).transform((value) => value === 'true');
