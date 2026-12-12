import fs from 'fs';
import type { DeepBio, DeepBioV2 } from '@/lib/deepBio';
import { deepBioV1Path, deepBioV2Path } from './paths';

/**
 * Server-side access to the same deep bio files as /api/deep-bio. Used by
 * profile metadata and the selected daily mobile card.
 *
 * Cached per process. Files change only on deploy, so there is no
 * invalidation.
 */
const v1Cache = new Map<string, DeepBio | null>();
const v2Cache = new Map<string, DeepBioV2 | null>();

function readDeepBio<T>(id: string, filePath: (id: string) => string, cache: Map<string, T | null>): T | null {
  if (cache.has(id)) return cache.get(id) ?? null;
  let bio: T | null = null;
  try {
    // IDs are numeric strings; anything else can't be a file we own.
    if (/^\d{1,12}$/.test(id)) {
      bio = JSON.parse(fs.readFileSync(filePath(id), 'utf-8')) as T;
    }
  } catch {
    bio = null;
  }
  cache.set(id, bio);
  return bio;
}

export function getDeepBioV1ById(id: string): DeepBio | null {
  return readDeepBio(id, deepBioV1Path, v1Cache);
}

export function getDeepBioV2ById(id: string): DeepBioV2 | null {
  return readDeepBio(id, deepBioV2Path, v2Cache);
}
