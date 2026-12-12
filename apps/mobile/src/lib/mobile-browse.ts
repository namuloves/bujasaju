import type { MobilePersonListItem } from '@bujasaju/saju/types';
import { API_BASE } from './mobile-api';

const previewLimit = 24;
const previews = new Map<string, MobilePersonListItem>();

export function rememberBrowsePreview(person: MobilePersonListItem) {
  previews.delete(person.id);
  previews.set(person.id, person);
  if (previews.size > previewLimit) {
    const oldestId = previews.keys().next().value;
    if (oldestId !== undefined) previews.delete(oldestId);
  }
}

export function readBrowsePreview(id: string) {
  return previews.get(id);
}

export async function fetchBrowse<T>(path: string, request: AbortController): Promise<T | null> {
  const timeout = setTimeout(() => request.abort(), 12_000);
  try {
    const response = await fetch(`${API_BASE}${path}`, { signal: request.signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Request failed');
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}
