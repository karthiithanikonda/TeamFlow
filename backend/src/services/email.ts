import nodemailer from 'nodemailer';
import { devInboxEnabled, env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Main button of the email. */
  link?: { label: string; url: string };
}

export interface DevEmail extends EmailMessage {
  sentAt: string;
}

/** Latest emails when no mail server is configured. Shown on the developer inbox page, never in production. */
export const devInbox: DevEmail[] = [];

const transport = env.EMAIL_DRIVER === 'smtp' ? nodemailer.createTransport(env.SMTP_URL) : null;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export async function deliverEmail(message: EmailMessage) {
  if (!transport) {
    if (devInboxEnabled) {
      devInbox.unshift({ ...message, sentAt: new Date().toISOString() });
      devInbox.length = Math.min(devInbox.length, 100);
      logger.info({ to: message.to, subject: message.subject, link: message.link?.url }, 'Email (development inbox)');
    } else {
      // Links hold secrets, so a production server without a mail service must not log them.
      logger.warn({ subject: message.subject }, 'Email not sent: EMAIL_DRIVER is not configured');
    }
    return;
  }
  const button = message.link
    ? `<p><a href="${escapeHtml(message.link.url)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#0f5c4d;color:#fff;text-decoration:none">${escapeHtml(message.link.label)}</a></p>`
    : '';
  await transport.sendMail({
    from: env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.link ? `${message.text}\n\n${message.link.label}: ${message.link.url}` : message.text,
    html: `<div style="font-family:sans-serif;line-height:1.5;color:#1b2523"><p>${escapeHtml(message.text).replace(/\n/g, '<br>')}</p>${button}</div>`,
  });
}
