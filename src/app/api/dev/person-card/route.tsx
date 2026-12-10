import fs from 'fs';
import path from 'path';
import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import type { EnrichedPerson } from '@/lib/saju/types';
import { INTERNAL_COOKIE, isInternalAllowed } from '@/lib/dev/gate';
import {
  companyLabel,
  getPersonForCard,
  mmDdLabel,
  natKo,
  photoDataUrl,
  pillarsFor,
  worthKo,
  worthUsd,
  type PillarView,
} from '@/lib/dev/birthdayCards';

/**
 * GET /api/dev/person-card?id=111[&title=갑자 일주 부자][&bio=…|0][&nophoto=1] → 1080×1350 PNG (4:5)
 *
 * Second layout for the single-person card, cloned from the `id=` card in
 * /api/dev/birthday-card (which stays as it is). Made to read at feed size on
 * a phone: fewer and larger pieces, a 4:5 canvas for Threads and Instagram,
 * and font weights 400/500 only.
 *
 * title replaces the small top label. Default: "M월 D일 태어난 부자".
 * bio replaces the short bio (bioKo, cut to about 3 lines); bio=0 hides it.
 * Same gate as the other /api/dev tools (lib/dev/gate.ts).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const W = 1080;
const H = 1350;
const PAD = 72;
const FONT = 'NotoSansKR';

const INK = '#111827';
const MUTED = '#6b7280';
const FAINT = '#9ca3af';
const ACCENT = '#4f46e5';

function font(file: string): Buffer {
  return fs.readFileSync(path.join(process.cwd(), 'public', 'fonts', file));
}

function initials(p: EnrichedPerson): string {
  const src = p.nameKo || p.name;
  return src.trim().slice(0, 1).toUpperCase();
}

/** Shrink the name as it gets longer so it stays on one or two lines. */
function nameSize(name: string): number {
  const len = name.replace(/\s/g, '').length;
  if (len <= 4) return 64;
  if (len <= 7) return 58;
  if (len <= 10) return 52;
  return 46;
}

/**
 * About 3 lines of the Korean bio: whole sentences while they fit, otherwise
 * a cut with "…". Drops the "(1944년 10월 27일생)" aside, since the card
 * already shows the birth year.
 */
function shortBio(raw: string | undefined, max = 104): string {
  if (!raw) return '';
  const text = raw
    .replace(/\s*\(\d{4}년\s*\d{1,2}월\s*\d{1,2}일생\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  let out = '';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  if (out) return out;
  // First sentence alone is too long: cut at the last space, drop a dangling comma.
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,，·\s]+$/, '')}…`;
}

const BIO_SIZE = 30;
const BIO_LINE = 45; // px, 1.5 × BIO_SIZE

/**
 * Lines the bio will take on the card. Satori under-measures wrapped text
 * height, so the bio box gets an explicit height instead. Hangul counts as a
 * full em, Latin/digits/spaces as about half; 29 per line is on the safe side.
 */
function bioLines(text: string): number {
  let units = 0;
  for (const ch of text) units += /[\u3131-\uD79D]/.test(ch) ? 1 : 0.55;
  return Math.min(3, Math.max(1, Math.ceil(units / 29)));
}

/* ---------- pieces ---------- */

function Tile({ text, bg, size }: { text: string; bg: string; size: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        backgroundImage: bg,
        color: '#fff',
        fontSize: Math.round(size * 0.54),
        fontWeight: 500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
      }}
    >
      {text}
    </div>
  );
}

function Pillar({ p, size, isDay }: { p: PillarView; size: number; isDay: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        padding: '12px 12px 10px',
        borderRadius: 26,
        background: isDay ? 'rgba(79,70,229,0.07)' : 'transparent',
      }}
    >
      <div style={{ fontSize: 26, color: FAINT, display: 'flex' }}>{p.label}</div>
      <div style={{ fontSize: 28, color: isDay ? ACCENT : MUTED, fontWeight: 500, display: 'flex' }}>{p.stemSipsin}</div>
      <Tile text={p.stem} bg={p.stemColor} size={size} />
      <Tile text={p.branch} bg={p.branchColor} size={size} />
      <div style={{ fontSize: 28, color: MUTED, fontWeight: 500, display: 'flex' }}>{p.branchSipsin}</div>
    </div>
  );
}

function Photo({ src, p, size, radius }: { src: string | null; p: EnrichedPerson; size: number; radius: number }) {
  if (src) {
    return (
      // Satori renders plain <img>; next/image has no meaning here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt=""
        src={src}
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: radius, objectFit: 'cover', border: '5px solid #fff', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}
      />
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: 'linear-gradient(135deg,#c7d2fe,#a5b4fc)',
        color: '#312e81',
        fontSize: Math.round(size * 0.4),
        fontWeight: 500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '5px solid #fff',
      }}
    >
      {initials(p)}
    </div>
  );
}

function Footer({ cta }: { cta: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        paddingTop: 28,
        borderTop: '2px solid rgba(0,0,0,0.06)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
        <span style={{ fontSize: 40, fontWeight: 500, color: INK }}>부자사주</span>
        <span style={{ fontSize: 30, color: MUTED }}>bujasaju.com</span>
      </div>
      <span style={{ fontSize: 30, color: MUTED }}>{cta}</span>
    </div>
  );
}

/* ---------- card ---------- */

async function personCardV2(p: EnrichedPerson, title: string | null, bio: string, noPhoto = false) {
  const photo = noPhoto ? null : await photoDataUrl(p);
  const pillars = pillarsFor(p);
  const name = p.nameKo || p.name;
  const label = title || `${mmDdLabel(p.birthday.slice(5))} 태어난 부자`;
  const meta = [companyLabel(p), natKo(p.nationality), `${p.birthday.slice(0, 4)}년생`].filter(Boolean).join(' · ');
  const ilju = p.saju?.ilju;
  const gyeokguk = p.saju?.gyeokguk;
  const PHOTO = 300;
  const textW = W - PAD * 2 - PHOTO - 44;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'linear-gradient(180deg, #eef0fb 0%, #e6e4f4 100%)',
          fontFamily: FONT,
          padding: `${PAD}px ${PAD}px 56px`,
        }}
      >
        <div style={{ fontSize: 34, color: MUTED, display: 'flex', marginBottom: 32 }}>{label}</div>

        <div style={{ display: 'flex', gap: 44, alignItems: 'center' }}>
          <Photo src={photo} p={p} size={PHOTO} radius={54} />
          <div style={{ display: 'flex', flexDirection: 'column', width: textW }}>
            <div
              style={{
                fontSize: nameSize(name),
                fontWeight: 500,
                color: INK,
                display: 'flex',
                lineHeight: 1.15,
                letterSpacing: '-0.02em',
                wordBreak: 'keep-all',
              }}
            >
              {name}
            </div>
            {p.nameKo && (
              <div style={{ fontSize: 28, color: FAINT, display: 'flex', marginTop: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: textW }}>
                {p.name}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 14 }}>
              <span style={{ fontSize: 40, fontWeight: 500, color: ACCENT, letterSpacing: '-0.01em' }}>{worthKo(p.netWorth)}</span>
              <span style={{ fontSize: 26, color: FAINT }}>{worthUsd(p.netWorth)}</span>
            </div>
            <div style={{ fontSize: 30, color: MUTED, display: 'flex', marginTop: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: textW }}>
              {meta}
            </div>
          </div>
        </div>

        {bio && (
          <div style={{ display: 'flex', marginTop: 30, height: bioLines(bio) * BIO_LINE, overflow: 'hidden' }}>
            {/* lineClamp is the safety net if a custom bio= runs past 3 lines. */}
            <div style={{ display: 'block', lineClamp: 3, fontSize: BIO_SIZE, lineHeight: `${BIO_LINE}px`, color: '#374151', wordBreak: 'keep-all' }}>
              {bio}
            </div>
          </div>
        )}

        {pillars && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              marginTop: bio ? 36 : 44,
              padding: bio ? '24px 48px 18px' : '28px 48px 22px',
              background: '#fff',
              borderRadius: 40,
              boxShadow: '0 4px 24px rgba(0,0,0,0.05)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: bio ? 6 : 12 }}>
              <span style={{ fontSize: 40, fontWeight: 500, color: INK }}>{ilju ? `${ilju} 일주` : `${name}의 사주`}</span>
              {gyeokguk && <span style={{ fontSize: 34, color: MUTED }}>· {gyeokguk}</span>}
            </div>
            <div style={{ display: 'flex', gap: 36 }}>
              {pillars.map((pv) => (
                <Pillar key={pv.label} p={pv} size={bio ? 108 : 160} isDay={pv.label === '日'} />
              ))}
            </div>
          </div>
        )}

        <div style={{ flexGrow: 1, display: 'flex', minHeight: 24 }} />
        <Footer cta="나와 같은 일주 부자는 누구?" />
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: FONT, data: font('NotoSansKR-Medium.ttf'), weight: 500, style: 'normal' },
        { name: FONT, data: font('NotoSansKR-Regular.ttf'), weight: 400, style: 'normal' },
      ],
    },
  );
}

/* ---------- handler ---------- */

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  if (!isInternalAllowed(sp.get('key'), req.cookies.get(INTERNAL_COOKIE)?.value)) {
    return new Response('Not found', { status: 404 });
  }

  const id = sp.get('id');
  if (!id) return new Response('id is required', { status: 400 });
  const p = getPersonForCard(id);
  if (!p) return new Response('unknown id', { status: 404 });

  const title = sp.get('title')?.trim().slice(0, 40) || null;
  const bioParam = sp.get('bio')?.trim();
  const bio = bioParam === '0' ? '' : bioParam ? bioParam.slice(0, 140) : shortBio(p.bioKo);
  return personCardV2(p, title, bio, sp.get('nophoto') === '1');
}
