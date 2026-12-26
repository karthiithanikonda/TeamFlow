import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/config/db.js';
import { runCleanup } from '../../src/jobs/cleanup.js';
import { devInbox } from '../../src/services/email.js';
import { app, Client, createOrg, PASSWORD, post, resetDatabase, signUp, tokenFor } from '../helpers.js';

beforeAll(resetDatabase);

describe('registration and login', () => {
  it('registers with a hashed password and an HTTP-only cookie', async () => {
    const response = await post('/auth/register', { name: 'Asha Rao', email: 'Asha@Example.com', password: PASSWORD }).expect(201);
    expect(response.get('Set-Cookie')![0]).toMatch(/HttpOnly; SameSite=Lax/);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    const user = await db.user.findUniqueOrThrow({ where: { email: 'asha@example.com' }, include: { sessions: true } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(response.get('Set-Cookie')![0]).not.toContain(user.sessions[0]!.tokenHash);
  });

  it.each([
    [{ name: 'A B', email: 'nope', password: PASSWORD }, 400],
    [{ name: 'A B', email: 'weak@example.com', password: 'short1' }, 400],
    [{ name: 'A B', email: 'weak@example.com', password: 'onlyletterspassword' }, 400],
    [{ name: 'A B', email: 'asha@example.com', password: PASSWORD }, 409],
  ])('refuses %o', async (body, status) => void (await post('/auth/register', body).expect(status)));

  it('gives the same answer for a wrong password and an unknown address', async () => {
    const wrong = await post('/auth/login', { email: 'asha@example.com', password: 'wrong-password-1' }).expect(401);
    const unknown = await post('/auth/login', { email: 'nobody@example.com', password: 'wrong-password-1' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('locks the account after five wrong passwords', async () => {
    const user = await signUp('Locked User');
    for (let i = 0; i < 5; i += 1) await post('/auth/login', { email: user.email, password: 'wrong-password-1' }).expect(401);
    const response = await post('/auth/login', { email: user.email, password: PASSWORD }).expect(429);
    expect(response.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('ends the session on logout', async () => {
    const user = await signUp('Logout User');
    await user.get('/auth/me').expect(200);
    await user.post('/auth/logout').expect(200);
    await user.get('/auth/me').expect(401);
  });
});

describe('sessions', () => {
  it('rejects missing, invalid and expired sessions', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app).get('/api/v1/auth/me').set('Cookie', 'tf_session=made-up').expect(401);
    const user = await signUp('Expired User');
    await db.userSession.updateMany({ where: { userId: user.userId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await user.get('/auth/me').expect(401);
    await runCleanup();
    expect(await db.userSession.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('refuses writes without the CSRF token or from another site', async () => {
    const user = await signUp('Csrf User');
    const send = () => request(app).patch('/api/v1/users/me').set('Cookie', user.cookie).send({ name: 'Changed' });
    expect((await send().expect(403)).body.error.code).toBe('BAD_CSRF_TOKEN');
    const other = await send().set('X-CSRF-Token', user.csrf).set('Origin', 'https://evil.example').expect(403);
    expect(other.body.error.code).toBe('BAD_ORIGIN');
    await send().set('X-CSRF-Token', user.csrf).set('Origin', 'http://localhost:5173').expect(200);
  });

  it('logs out other devices when the password changes', async () => {
    const first = await signUp('Two Devices');
    const second = new Client(first.email).absorb(await post('/auth/login', { email: first.email, password: PASSWORD }).expect(200));
    await second.post('/auth/change-password', { currentPassword: 'wrong-password-1', newPassword: 'another-pass-77' }).expect(400);
    await second.post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'another-pass-77' }).expect(200);
    await second.get('/auth/me').expect(200);
    await first.get('/auth/me').expect(401);
  });

  it('cannot log out a device of someone else', async () => {
    const [a, b] = [await signUp('Session A'), await signUp('Session B')];
    const sessionId = (await b.get('/auth/sessions').expect(200)).body.data[0].id;
    expect((await a.delete(`/auth/sessions/${sessionId}`).expect(200)).body.data.revoked).toBe(0);
    await b.get('/auth/me').expect(200);
  });
});

describe('email links', () => {
  it('needs a confirmed address before creating an organization', async () => {
    const user = await signUp('Unverified User', { verified: false });
    expect((await user.post('/organizations', { name: 'Too Early' }).expect(403)).body.error.code).toBe('EMAIL_NOT_VERIFIED');
    await post('/auth/verify-email', { token: tokenFor(user.email, 'verify-email') }).expect(200);
    await createOrg(user, 'Right Time');
  });

  it('resets a password once and ends every session', async () => {
    const user = await signUp('Reset User');
    await post('/auth/forgot-password', { email: user.email }).expect(200);
    const token = tokenFor(user.email, 'reset-password');
    await post('/auth/reset-password', { token, password: 'brand-new-pass-1' }).expect(200);
    await post('/auth/reset-password', { token, password: 'brand-new-pass-2' }).expect(400);
    await user.get('/auth/me').expect(401);
    await post('/auth/login', { email: user.email, password: 'brand-new-pass-1' }).expect(200);
  });

  it('refuses expired tokens', async () => {
    const user = await signUp('Late User', { verified: false });
    await post('/auth/forgot-password', { email: user.email }).expect(200);
    const past = { expiresAt: new Date(Date.now() - 1000) };
    await db.passwordResetToken.updateMany({ data: past });
    await db.emailVerificationToken.updateMany({ data: past });
    await post('/auth/reset-password', { token: tokenFor(user.email, 'reset-password'), password: 'brand-new-pass-1' }).expect(400);
    await post('/auth/verify-email', { token: tokenFor(user.email, 'verify-email') }).expect(400);
  });

  it('does not reveal whether an address has an account', async () => {
    const before = devInbox.length;
    const unknown = await post('/auth/forgot-password', { email: 'ghost@example.com' }).expect(200);
    const known = await post('/auth/forgot-password', { email: 'asha@example.com' }).expect(200);
    expect(unknown.body).toEqual(known.body);
    expect(devInbox.length).toBe(before + 1);
  });
});
