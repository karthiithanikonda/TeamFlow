import { expect, it, vi } from 'vitest';

it('limits login attempts per address', async () => {
  vi.resetModules();
  process.env.AUTH_RATE_LIMIT_MAX = '3';
  const { post } = await import('../helpers.js');
  const attempt = () => post('/auth/login', { email: 'someone@example.com', password: 'wrong-password-1' });
  for (let i = 0; i < 3; i += 1) await attempt().expect(401);
  expect((await attempt().expect(429)).body.error.code).toBe('RATE_LIMITED');
  process.env.AUTH_RATE_LIMIT_MAX = '100000';
});
