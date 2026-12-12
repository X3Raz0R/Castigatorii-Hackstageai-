/** Photos and videos by shot id: on disk for good, the recent ones in memory. */
import { mkdirSync, readdirSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MediaPart } from '../../shared/v2.ts';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const TYPE = Object.fromEntries(Object.entries(EXT).map(([t, e]) => [e, t]));
const MEMORY_LIMIT = 300 * 1024 * 1024;

export interface Media {
  type: string;
  bytes: Buffer;
}

/** A file name no id can escape from: anything unusual becomes ~hex. */
const fileBase = (id: string, part: MediaPart): string =>
  `m-${id.replace(/[^A-Za-z0-9-]/g, (c) => `~${c.charCodeAt(0).toString(16)}`)}_${part}`;

export class MediaStore {
  private readonly dir: string;
  private readonly files = new Map<string, string>();
  private readonly memory = new Map<string, Media>();
  private used = 0;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'media');
    mkdirSync(this.dir, { recursive: true });
    for (const name of readdirSync(this.dir)) {
      const dot = name.lastIndexOf('.');
      if (dot > 0 && !name.endsWith('.tmp')) this.files.set(name.slice(0, dot), name);
    }
  }

  async put(id: string, part: MediaPart, contentType: string, bytes: Buffer): Promise<void> {
    const key = fileBase(id, part);
    const ext = EXT[contentType.split(';')[0].trim().toLowerCase()] ?? 'bin';
    this.remember(key, { type: TYPE[ext] ?? 'application/octet-stream', bytes });
    const name = `${key}.${ext}`;
    try {
      const tmp = join(this.dir, `${name}.${process.hrtime.bigint()}.tmp`);
      await writeFile(tmp, bytes);
      await rename(tmp, join(this.dir, name));
      this.files.set(key, name);
    } catch (err) {
      // Still served from memory: a full disk must not stop the demo.
      console.error('[relay] media not saved to disk', err);
    }
  }

  async get(id: string, part: MediaPart): Promise<Media | null> {
    const key = fileBase(id, part);
    const hot = this.memory.get(key);
    if (hot) return hot;
    const name = this.files.get(key);
    if (!name) return null;
    try {
      const media = {
        type: TYPE[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream',
        bytes: await readFile(join(this.dir, name)),
      };
      this.remember(key, media);
      return media;
    } catch {
      return null;
    }
  }

  private remember(key: string, media: Media): void {
    this.used -= this.memory.get(key)?.bytes.length ?? 0;
    this.memory.delete(key);
    this.memory.set(key, media);
    this.used += media.bytes.length;
    for (const [old, m] of this.memory) {
      if (this.used <= MEMORY_LIMIT || old === key) break;
      this.memory.delete(old);
      this.used -= m.bytes.length;
    }
  }
}
