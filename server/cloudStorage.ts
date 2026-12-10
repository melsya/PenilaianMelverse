import fs from 'fs';
import path from 'path';
import { put, get, head, BlobNotFoundError } from '@vercel/blob';
import { backupActiveDbToFile, getDbFilePath, replaceActiveDbFromBuffer } from './db.ts';

const CLOUD_DB_PATHNAME = 'melverse-db/melverse.db';

let detectedAccess: 'private' | 'public' = 'private';
let lastSyncedEtag = '';
let lastSyncedAt = '';
let lastSyncError = '';
let lastHeadCheckMs = 0;
let syncChain: Promise<void> = Promise.resolve();

export function hasCloudBlobSync(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim());
}

export function getCloudStorageStatus() {
  const isVercel = Boolean(process.env.VERCEL);
  const hasBlobToken = hasCloudBlobSync();
  const mode: 'cloud_blob' | 'local_disk' | 'ephemeral_tmp' = hasBlobToken
    ? 'cloud_blob'
    : isVercel
    ? 'ephemeral_tmp'
    : 'local_disk';

  return {
    isVercel,
    hasBlobToken,
    mode,
    lastSyncedAt,
    lastError: lastSyncError,
  };
}

function isAccessMismatchError(err: unknown): boolean {
  const msg = String((err as Error)?.message || '').toLowerCase();
  return msg.includes('public') && msg.includes('private');
}

async function readStreamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

async function fetchBlobWithAutoAccess(pathname: string) {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  const order: ('private' | 'public')[] = detectedAccess === 'private' ? ['private', 'public'] : ['public', 'private'];
  for (const access of order) {
    try {
      const res = await get(pathname, { access, useCache: false, token });
      if (res && res.statusCode === 200 && res.stream) {
        detectedAccess = access;
        const buf = await readStreamToBuffer(res.stream);
        return { buffer: buf, etag: res.blob.etag };
      }
      return null;
    } catch (err) {
      if (err instanceof BlobNotFoundError) return null;
      if (isAccessMismatchError(err)) continue;
      throw err;
    }
  }
  return null;
}

async function putBlobWithAutoAccess(pathname: string, body: Buffer) {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  const order: ('private' | 'public')[] = detectedAccess === 'private' ? ['private', 'public'] : ['public', 'private'];
  let lastErr: unknown;
  for (const access of order) {
    try {
      const result = await put(pathname, body, {
        access,
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: 'application/octet-stream',
        token,
      });
      detectedAccess = access;
      return result;
    } catch (err) {
      lastErr = err;
      if (isAccessMismatchError(err)) continue;
      throw err;
    }
  }
  throw lastErr;
}

export async function hydrateCloudDatabaseIfNeeded(): Promise<{ found: boolean }> {
  if (!hasCloudBlobSync()) return { found: false };
  try {
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    const meta = await head(CLOUD_DB_PATHNAME, { token }).catch((err) => {
      if (err instanceof BlobNotFoundError) return null;
      throw err;
    });
    if (!meta) return { found: false };

    const downloaded = await fetchBlobWithAutoAccess(CLOUD_DB_PATHNAME);
    if (!downloaded || downloaded.buffer.length < 4096) {
      return { found: false };
    }
    replaceActiveDbFromBuffer(downloaded.buffer);
    lastSyncedEtag = downloaded.etag || meta.etag || '';
    lastSyncedAt = new Date().toISOString();
    lastHeadCheckMs = Date.now();
    lastSyncError = '';
    return { found: true };
  } catch (err) {
    lastSyncError = (err as Error).message || 'Gagal sinkronisasi awal Vercel Blob';
    console.error('[CloudSync] Initial hydrate error:', lastSyncError);
    return { found: false };
  }
}

export async function refreshCloudDatabaseIfStale(): Promise<void> {
  if (!hasCloudBlobSync() || !process.env.VERCEL) return;
  const now = Date.now();
  if (now - lastHeadCheckMs < 4000) return;
  lastHeadCheckMs = now;

  try {
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    const meta = await head(CLOUD_DB_PATHNAME, { token }).catch((err) => {
      if (err instanceof BlobNotFoundError) return null;
      throw err;
    });
    if (!meta || !meta.etag || meta.etag === lastSyncedEtag) return;

    const downloaded = await fetchBlobWithAutoAccess(CLOUD_DB_PATHNAME);
    if (downloaded && downloaded.buffer.length >= 4096) {
      replaceActiveDbFromBuffer(downloaded.buffer);
      lastSyncedEtag = downloaded.etag || meta.etag;
      lastSyncedAt = new Date().toISOString();
      lastSyncError = '';
    }
  } catch (err) {
    lastSyncError = (err as Error).message || 'Gagal memeriksa pembaruan cloud';
  }
}

export function syncCloudDatabaseNow(): Promise<void> {
  if (!hasCloudBlobSync()) return Promise.resolve();

  const task = syncChain.then(async () => {
    const snapPath = path.join(path.dirname(getDbFilePath()), 'melverse-cloud-snap.db');
    try {
      await backupActiveDbToFile(snapPath);
      const buf = fs.readFileSync(snapPath);
      const uploaded = await putBlobWithAutoAccess(CLOUD_DB_PATHNAME, buf);
      const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
      const meta = await head(uploaded.url || CLOUD_DB_PATHNAME, { token }).catch(() => null);
      lastSyncedEtag = meta?.etag || lastSyncedEtag;
      lastSyncedAt = new Date().toISOString();
      lastHeadCheckMs = Date.now();
      lastSyncError = '';
    } catch (err) {
      lastSyncError = (err as Error).message || 'Gagal mengunggah snapshot database ke Vercel Blob';
      console.error('[CloudSync] Upload error:', lastSyncError);
    } finally {
      try {
        if (fs.existsSync(snapPath)) fs.unlinkSync(snapPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  });

  syncChain = task.catch(() => {});
  return task;
}
