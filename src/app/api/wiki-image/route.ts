import { NextRequest } from 'next/server';

/**
 * Thumbnail widths Wikimedia still renders. It now answers 400 Bad Request
 * for other widths (e.g. `/400px-`), which silently turned 21 celebrity
 * photos into initials. Every width here was checked to return 200.
 */
const WIKIMEDIA_THUMB_WIDTHS = [250, 330, 500, 960, 1280];

/** Round a `/thumb/.../NNNpx-name` width up to a width Wikimedia serves. */
function normalizeThumbWidth(target: URL): void {
  target.pathname = target.pathname.replace(/\/(\d+)px-([^/]+)$/, (_m, w, rest) => {
    const want = Number(w);
    const width =
      WIKIMEDIA_THUMB_WIDTHS.find((step) => step >= want) ??
      WIKIMEDIA_THUMB_WIDTHS[WIKIMEDIA_THUMB_WIDTHS.length - 1];
    return `/${width}px-${rest}`;
  });
}

/**
 * Proxy for Wikimedia images to avoid browser ORB (Opaque Response Blocking)
 * and hotlink rate-limits. Only allows upload.wikimedia.org URLs.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url');
  if (!url) return new Response('missing url', { status: 400 });

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return new Response('invalid url', { status: 400 });
  }
  if (target.hostname !== 'upload.wikimedia.org') {
    return new Response('forbidden host', { status: 403 });
  }
  if (target.pathname.startsWith('/wikipedia/commons/thumb/')) {
    normalizeThumbWidth(target);
  }

  const upstream = await fetch(target.toString(), {
    headers: {
      'User-Agent': 'sajubuja/1.0 (https://sajubuja.com; contact@sajubuja.com)',
      Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
    },
  });

  if (!upstream.ok || !upstream.body) {
    return new Response('upstream error', { status: upstream.status || 502 });
  }

  const contentType = upstream.headers.get('content-type') ?? 'image/jpeg';
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=604800, immutable',
    },
  });
}
