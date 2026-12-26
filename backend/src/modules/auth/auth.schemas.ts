import { z } from 'zod';

export const emailField = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254));

export const passwordField = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use at most 128 characters.')
  .regex(/[a-zA-Z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.');

export const registerBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email: emailField,
  password: passwordField,
});
export const loginBody = z.object({ email: emailField, password: z.string().min(1, 'Enter your password.').max(128) });
export const forgotBody = z.object({ email: emailField });
export const resetBody = z.object({ token: z.string().min(20).max(200), password: passwordField });
export const verifyBody = z.object({ token: z.string().min(20).max(200) });
export const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordField });
