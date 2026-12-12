/**
 * Chat media: photos and voice notes go to the public Supabase Storage bucket
 * `media` and are referenced by their public URL in the message body.
 *
 * DEMO SHORTCUT: the bucket is public and the anon key may write to it (see
 * supabase/schema.sql). Paths are unguessable (uuid) but not secret.
 */
import { NibiError } from '@shared/contracts';
import { uuid } from '@/lib/ids';
import { toNibiError } from './supabase';
import type { CloudCtx } from './supabase';

export const MEDIA_BUCKET = 'media';
/** Same limit as the bucket's `file_size_limit` in schema.sql. */
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

/** `audio/webm;codecs=opus` → `webm`; unknown types fall back by kind. */
export function extensionFor(type: string, kind: 'photo' | 'voice'): string {
  const base = type.split(';')[0]?.trim().toLowerCase() ?? '';
  return EXTENSIONS[base] ?? (kind === 'photo' ? 'jpg' : 'webm');
}

/** `<ns>/<user>/<kind>/<uuid>.<ext>`: grouped per deployment and user, never overwritten. */
export function mediaPath(ns: string, me: string, kind: 'photo' | 'voice', type: string, id = uuid()): string {
  return `${ns}/${me}/${kind}/${id}.${extensionFor(type, kind)}`;
}

export interface Media {
  upload(blob: Blob, kind: 'photo' | 'voice'): Promise<string>;
}

export function createMedia(ctx: CloudCtx, ns: string): Media {
  return {
    async upload(blob, kind) {
      ctx.requireOnline();
      const me = ctx.requireMe();
      if (blob.size === 0) throw new NibiError('unknown', 'The file is empty');
      if (blob.size > MEDIA_MAX_BYTES) throw new NibiError('unknown', 'The file is too large');

      const type = blob.type || (kind === 'photo' ? 'image/jpeg' : 'audio/webm');
      const path = mediaPath(ns, me, kind, type);
      const bucket = ctx.sb.storage.from(MEDIA_BUCKET);
      const { error } = await bucket.upload(path, blob, {
        contentType: type,
        // Content never changes under a path, so phones may cache it for good.
        cacheControl: '31536000',
        upsert: false,
      });
      if (error) {
        const message = (error as { message?: string }).message ?? '';
        if (/bucket not found/i.test(message)) {
          throw new NibiError('not_configured', 'The "media" bucket is missing: run supabase/schema.sql');
        }
        throw toNibiError(error);
      }
      return bucket.getPublicUrl(path).data.publicUrl;
    },
  };
}
