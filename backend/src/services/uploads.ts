import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Response } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import { pipeline } from 'node:stream/promises';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { badRequest, notFound } from '../utils/errors.js';
import { storage } from './storage.js';

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
});

export const singleFile = (field: string) => memoryUpload.single(field);

const ZIP = 'application/zip';
const OLE = 'application/x-cfb';

/** Allowed extensions, the type we serve them as, and the content signatures we accept for them. */
const ALLOWED: Record<string, { mime: string; signatures: string[] | 'text' }> = {
  png: { mime: 'image/png', signatures: ['image/png', 'image/apng'] },
  jpg: { mime: 'image/jpeg', signatures: ['image/jpeg'] },
  jpeg: { mime: 'image/jpeg', signatures: ['image/jpeg'] },
  gif: { mime: 'image/gif', signatures: ['image/gif'] },
  webp: { mime: 'image/webp', signatures: ['image/webp'] },
  pdf: { mime: 'application/pdf', signatures: ['application/pdf'] },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    signatures: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ZIP],
  },
  xlsx: {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    signatures: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ZIP],
  },
  pptx: {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    signatures: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', ZIP],
  },
  doc: { mime: 'application/msword', signatures: [OLE] },
  xls: { mime: 'application/vnd.ms-excel', signatures: [OLE] },
  zip: { mime: ZIP, signatures: [ZIP] },
  txt: { mime: 'text/plain', signatures: 'text' },
  md: { mime: 'text/plain', signatures: 'text' },
  csv: { mime: 'text/csv', signatures: 'text' },
  json: { mime: 'application/json', signatures: 'text' },
};

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);
const PREVIEWABLE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain']);

export const canPreview = (mimeType: string) => PREVIEWABLE.has(mimeType);

function cleanFileName(name: string) {
  const base = path.basename(name.replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is being removed
  return base.replace(/[\u0000-\u001f\u007f<>:"/|?*]/g, '_').slice(-150) || 'file';
}

/** Checks the extension and the real content, then stores the file under a random name. */
export async function storeUpload(file: Express.Multer.File | undefined, folder: 'files' | 'avatars' | 'logos') {
  if (!file || file.size === 0) throw badRequest('Choose a file to upload.', 'FILE_REQUIRED');
  // Browsers send UTF-8 names that the multipart parser reads as latin1.
  const fileName = cleanFileName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
  const extension = path.extname(fileName).slice(1).toLowerCase();
  const rule = ALLOWED[extension];
  if (!rule || (folder !== 'files' && !IMAGE_EXTENSIONS.has(extension))) {
    throw badRequest(folder === 'files' ? 'This type of file is not allowed.' : 'Choose a PNG, JPG, GIF or WebP image.', 'FILE_TYPE_NOT_ALLOWED');
  }
  const detected = await fileTypeFromBuffer(file.buffer);
  const contentMatches = rule.signatures === 'text' ? !detected && !file.buffer.includes(0) : Boolean(detected && rule.signatures.includes(detected.mime));
  if (!contentMatches) throw badRequest('The content of this file does not match its type.', 'FILE_CONTENT_MISMATCH');

  const storageKey = `${folder}/${randomUUID()}`;
  await storage.put(storageKey, file.buffer, rule.mime);
  return { storageKey, fileName, mimeType: rule.mime, sizeBytes: file.size };
}

/** Removes stored bytes after the database row is gone. A leftover file is harmless, so failures are only logged. */
export async function discardStored(keys: (string | null | undefined)[]) {
  for (const key of keys) {
    if (key) await storage.remove(key).catch((error) => logger.warn({ err: error, key }, 'Could not remove stored file'));
  }
}

export async function sendStored(res: Response, file: { storageKey: string; fileName: string; mimeType: string }, inline: boolean) {
  const stream = await storage.get(file.storageKey).catch(() => {
    throw notFound('File');
  });
  const disposition = inline && canPreview(file.mimeType) ? 'inline' : 'attachment';
  res.setHeader('Content-Type', file.mimeType === 'text/plain' ? 'text/plain; charset=utf-8' : file.mimeType);
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  // Even if a browser renders the file, it gets no scripts and no access to our origin.
  res.setHeader('Content-Security-Policy', file.mimeType === 'application/pdf' ? "default-src 'none'; object-src 'self'" : "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  await pipeline(stream, res).catch((error) => logger.debug({ err: error }, 'Download interrupted'));
}
