import { readFile } from 'node:fs/promises';
import { NextResponse, type NextRequest } from 'next/server';
import { rateLimit, getIp } from '@/lib/rateLimit';
import { deepBioV1Path, deepBioV2Path } from '@/lib/data/paths';
import { isSearchCrawlerIp } from '@/lib/searchCrawlers';
import type { DeepBio } from '@/lib/deepBio';
import { buildMatchBioPreview } from '@/lib/matchBioPreview';
import {
  UNLOCK_COOKIE,
  VIEWS_COOKIE,
  VIEWS_MAX_AGE,
  evaluateAccess,
  parseViewedIds,
  serializeViewedIds,
} from '@/lib/paywall';

/**
 * POST opens a reading and records it in the browser's meter. It prefers v2.
 * GET ?preview=match serves only the information used by Match result cards
 * and summaries. HEAD and GET never use a free view.
 */

export const runtime = 'nodejs';

/** Rate limit shared by reads, Match previews, and existence checks. */
const MAX_PER_WINDOW = 60;
const WINDOW_SECONDS = 60;

/**
 * IDs are used to build a filesystem path, so they must be validated, not
 * trusted. Only digits are allowed — every person ID in the dataset is a
 * numeric string. This makes `../` traversal impossible by construction
 * rather than by sanitising after the fact.
 */
const ID_RE = /^\d{1,12}$/;
const PRIVATE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex',
};

/**
 * Per-IP limit, skipped for search engine crawlers (by published IP range,
 * never by UA; see lib/searchCrawlers.ts). robots.txt lets them fetch this
 * route to render profile pages, and a crawler working through thousands of
 * profiles from a few IPs would otherwise get 429s instead of the bio.
 */
async function withinLimit(req: NextRequest): Promise<boolean> {
  const ip = getIp(req);
  if (isSearchCrawlerIp(ip)) return true;
  const { allowed } = await rateLimit('deep-bio', ip, MAX_PER_WINDOW, WINDOW_SECONDS);
  return allowed;
}

async function loadBio(id: string, wantV2: boolean): Promise<string | null> {
  try {
    return await readFile(wantV2 ? deepBioV2Path(id) : deepBioV1Path(id), 'utf8');
  } catch {
    return null;
  }
}

async function validateRequest(req: NextRequest, id: string) {
  if (!ID_RE.test(id)) {
    return Response.json({ error: 'invalid_id' }, { status: 400 });
  }

  if (!(await withinLimit(req))) {
    return Response.json({ error: 'too_many_requests' }, { status: 429 });
  }
}

function getAccessState(req: NextRequest) {
  return {
    viewedIds: parseViewedIds(req.cookies.get(VIEWS_COOKIE)?.value),
    unlocked: req.cookies.get(UNLOCK_COOKIE)?.value === '1',
  };
}

function excerpt(text: string | undefined) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  return trimmed.length > 240 ? `${trimmed.slice(0, 240).trimEnd()}…` : trimmed;
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const invalid = await validateRequest(req, id);
  if (invalid) return invalid;

  const raw = (await loadBio(id, true)) ?? (await loadBio(id, false));
  if (raw === null) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }

  const state = getAccessState(req);
  const { allowed, nextViewedIds } = evaluateAccess({ profileId: id, ...state });
  if (!allowed) {
    const bio = JSON.parse(raw) as DeepBio;
    const milestone = bio.careerTimeline?.find((event) => event.event?.trim() || event.eventKo?.trim());
    return Response.json(
      {
        error: 'reading_locked',
        preview: {
          excerpt: excerpt(bio.personalTraits?.knownFor || bio.childhood?.earlyLife || milestone?.event),
          excerptKo: excerpt(bio.personalTraits?.knownForKo || bio.childhood?.earlyLifeKo || milestone?.eventKo),
        },
      },
      { status: 403, headers: PRIVATE_HEADERS },
    );
  }

  const response = new NextResponse(raw, { headers: PRIVATE_HEADERS });
  if (nextViewedIds.length > state.viewedIds.length) {
    response.cookies.set(VIEWS_COOKIE, serializeViewedIds(nextViewedIds), {
      path: '/',
      maxAge: VIEWS_MAX_AGE,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
  }
  return response;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const invalid = await validateRequest(req, id);
  if (invalid) return invalid;

  if (req.nextUrl.searchParams.get('preview') === 'match') {
    const v2 = await loadBio(id, true);
    const raw = v2 ?? (await loadBio(id, false));
    if (raw === null) return Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json(buildMatchBioPreview(raw, v2 !== null), {
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
        'X-Robots-Tag': 'noindex',
      },
    });
  }

  const { viewedIds, unlocked } = getAccessState(req);
  if (!unlocked && !viewedIds.includes(id)) {
    return Response.json({ error: 'reading_locked' }, { status: 403, headers: PRIVATE_HEADERS });
  }
  const wantV2 = req.nextUrl.searchParams.get('v') === '2';
  const raw = await loadBio(id, wantV2);
  if (raw === null) {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }

  return new Response(raw, { headers: PRIVATE_HEADERS });
}

/** Existence check without transferring the body (deepBio.ts:hasDeepBio). */
export async function HEAD(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return new Response(null, { status: 400 });

  if (!(await withinLimit(req))) return new Response(null, { status: 429 });

  const wantV2 = req.nextUrl.searchParams.get('v') === '2';
  const raw = await loadBio(id, wantV2);
  return new Response(null, { status: raw === null ? 404 : 200 });
}
