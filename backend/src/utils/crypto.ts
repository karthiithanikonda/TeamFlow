import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import { env } from '../config/env.js';

export const randomToken = () => randomBytes(32).toString('base64url');

/** Tokens are high-entropy, so a fast hash is enough to make a leaked table useless. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** The CSRF token is derived from the session, so it needs no storage and dies with the session. */
export const csrfTokenFor = (sessionId: string) =>
  createHmac('sha256', env.SESSION_SECRET).update(`csrf:${sessionId}`).digest('base64url');

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });
export const verifyPassword = (hash: string, password: string) => argon2.verify(hash, password);
