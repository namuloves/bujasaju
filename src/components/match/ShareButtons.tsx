'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import { trackEvent } from '@/lib/analytics';
import { useLanguage } from '@/lib/i18n';

interface KakaoShare {
  sendDefault: (opts: unknown) => void;
}
interface KakaoSDK {
  isInitialized: () => boolean;
  init: (key: string) => void;
  Share?: KakaoShare;
}
declare global {
  interface Window {
    Kakao?: KakaoSDK;
  }
}

/**
 * Record one share-button click. `channel` is attached as a property for
 * later breakdowns, but the headline metric is just the total count.
 *
 * The dual Vercel + GA4 dispatch this used to do inline now lives in
 * `lib/analytics.ts`, shared with the quiz events.
 */
function trackShare(channel: string) {
  trackEvent('share_click', { channel });
}

/**
 * Tag a shared link with the channel it was shared through, so visits
 * from it show up by channel in GA. KakaoTalk and X open links in in-app
 * browsers that usually drop the referrer, which otherwise files these
 * visits under "Direct". Uses the same channel names as `share_click`.
 */
function withShareUtm(url: string, channel: string): string {
  try {
    const u = new URL(url);
    // Replace any tags the sharer arrived with — this is a new share.
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      u.searchParams.delete(key);
    }
    u.searchParams.set('utm_source', channel);
    u.searchParams.set('utm_medium', 'share');
    return u.toString();
  } catch {
    return url;
  }
}

interface Props {
  /** Short label shown above the buttons — e.g. "친구한테 보내기". */
  title?: string;
  /** Override the text used for share messages. Defaults to a sensible one. */
  shareText?: string;
  /** Layout density. Hero = compact, footer = spacious. */
  variant?: 'hero' | 'footer';
}

/**
 * A small share widget tailored for Korean users.
 *
 * Button order (KR-audience priority):
 *   1. 카카오톡       — Kakao JS SDK, lazy-loaded by this component.
 *   2. 링크 복사      — works everywhere; the base primitive.
 *   3. 더보기 (native) — `navigator.share`, mobile only.
 *   4. 문자 (SMS)     — `sms:` URI; mobile only (desktop hides it).
 *   5. 인스타그램     — no official web share API, so clicking copies the
 *                       link + shows a toast telling the user to paste into
 *                       their story or DM. This is the standard pattern for
 *                       Korean quiz/result sites.
 *   6. X (Twitter)    — web intent URL.
 */
export default function ShareButtons({ title, shareText, variant = 'hero' }: Props) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [instaHintShown, setInstaHintShown] = useState(false);
  // Start as false to match SSR; upgrade after mount to avoid hydration drift.
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [shareUrl, setShareUrl] = useState('https://bujasaju.vercel.app');

  const text = shareText || t.shareDefaultText;

  useEffect(() => {
    setShareUrl(window.location.href);
    setCanNativeShare(typeof navigator.share === 'function');
    // SMS only makes sense on phones. Use a coarse UA sniff — good enough
    // for deciding whether to show the button.
    setIsMobile(/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
  }, []);

  // The Kakao SDK used to load on every page from the root layout. It is
  // only needed here, so it now loads with this component, right after
  // hydration. (It used to wait for browser idle time, which on phones could
  // leave the SDK missing when someone tapped 카카오톡 right away, so the tap
  // only copied the link.) onReady fires once the script is loaded — and again on every
  // remount if it's already cached — so no polling is needed.
  const initKakao = () => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    const k = window.Kakao;
    if (key && k && !k.isInitialized()) k.init(key);
  };

  const copyToClipboard = async (value: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch {
        return false;
      }
    }
  };

  const handleCopy = async () => {
    trackShare('copy_link');
    const ok = await copyToClipboard(withShareUtm(shareUrl, 'copy_link'));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;
    trackShare('native');
    try {
      await navigator.share({ title: t.siteTagline, text, url: withShareUtm(shareUrl, 'native') });
    } catch {
      // User cancelled — no-op
    }
  };

  /**
   * Kakao's share picker opens in a popup, which Chromium / Firefox both
   * gate behind user-activation: the popup MUST be opened in the same
   * synchronous tick as the click event, or "Opening multiple popups was
   * blocked due to lack of user activation" kills it.
   *
   * That means this handler can't be async — any `await` before the
   * `sendDefault` call drops the activation flag. So we build the payload
   * synchronously and only fall back to clipboard *after* the SDK call
   * (i.e. when there's no popup to open in the first place).
   */
  const handleKakao = () => {
    trackShare('kakao');
    const k = window.Kakao;
    // Build the share image URL from the current origin so the same code
    // works on production, preview, and localhost without hardcoding a
    // domain. Kakao's image fetcher refuses URLs that don't resolve, so
    // a stale hardcoded host is one common cause of the "Failed request"
    // picker error.
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://bujasaju.com';
    const imageUrl = `${origin}/opengraph-image`;
    const kakaoUrl = withShareUtm(shareUrl, 'kakao');

    // If the SDK script has loaded but onReady hasn't run init yet (or ran
    // before the key was available), init here, synchronously, so the click
    // still opens KakaoTalk instead of throwing "Kakao is not initialized".
    if (k && !k.isInitialized()) initKakao();

    if (k?.Share && k.isInitialized()) {
      k.Share.sendDefault({
        objectType: 'feed',
        content: {
          title: t.siteTagline,
          description: text,
          imageUrl,
          link: { mobileWebUrl: kakaoUrl, webUrl: kakaoUrl },
        },
        buttons: [
          {
            title: t.shareDefaultText,
            link: { mobileWebUrl: kakaoUrl, webUrl: kakaoUrl },
          },
        ],
      });
      return;
    }

    // SDK not ready yet — degrade gracefully by copying the link.
    // The await here is fine because we're NOT opening a popup in this
    // branch, so user-activation doesn't matter.
    void (async () => {
      await copyToClipboard(`${text} ${kakaoUrl}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    })();
  };

  const handleInstagram = async () => {
    trackShare('instagram');
    // Instagram has no public web share URL, so we do the next best thing:
    // copy the link and tell the user to paste it into their story/DM.
    await copyToClipboard(`${text} ${withShareUtm(shareUrl, 'instagram')}`);
    setInstaHintShown(true);
    setTimeout(() => setInstaHintShown(false), 3200);
  };

  const twitterHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    text,
  )}&url=${encodeURIComponent(withShareUtm(shareUrl, 'x'))}`;
  const smsHref = `sms:?body=${encodeURIComponent(`${text} ${withShareUtm(shareUrl, 'sms')}`)}`;

  const containerClass =
    variant === 'hero'
      ? 'flex flex-col items-center gap-2'
      : 'flex flex-col items-center gap-3 py-6';

  return (
    <div className={containerClass}>
      <Script
        src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js"
        crossOrigin="anonymous"
        strategy="afterInteractive"
        onReady={initKakao}
      />
      {title && (
        <div className="text-xs font-medium text-gray-500">{title}</div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {/* 카카오톡 */}
        <button
          type="button"
          onClick={handleKakao}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#3a1d1d] rounded-full transition-opacity shadow-sm hover:opacity-90 bg-[#FEE500]"
          aria-label={t.shareKakao}
        >
          <svg aria-hidden viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
            <path d="M12 3C6.48 3 2 6.58 2 10.99c0 2.84 1.87 5.33 4.7 6.76-.2.71-.74 2.62-.85 3.03-.13.51.19.5.4.36.16-.11 2.6-1.77 3.65-2.49.69.1 1.4.15 2.1.15 5.52 0 10-3.58 10-7.99S17.52 3 12 3z" />
          </svg>
          <span>{t.shareKakao}</span>
        </button>

        {/* 링크 복사 */}
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-full transition-colors shadow-sm"
          aria-label={t.shareCopyLink}
        >
          <span aria-hidden>{copied ? '✓' : '🔗'}</span>
          <span>{copied ? t.shareCopied : t.shareCopyLink}</span>
        </button>

        {/* 네이티브 공유 (모바일) */}
        {canNativeShare && (
          <button
            type="button"
            onClick={handleNativeShare}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-full transition-colors shadow-sm"
            aria-label={t.shareMore}
          >
            <span aria-hidden>📤</span>
            <span>{t.shareMore}</span>
          </button>
        )}

        {/* 문자 (SMS) — 모바일 전용 */}
        {isMobile && (
          <a
            href={smsHref}
            onClick={() => trackShare('sms')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-green-500 hover:bg-green-600 rounded-full transition-colors shadow-sm"
            aria-label={t.shareSms}
          >
            <span aria-hidden>💬</span>
            <span>{t.shareSms}</span>
          </a>
        )}

        {/* 인스타그램 — 링크 복사 + 안내 */}
        <button
          type="button"
          onClick={handleInstagram}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded-full transition-opacity shadow-sm hover:opacity-90 bg-[linear-gradient(45deg,#F58529_0%,#DD2A7B_45%,#8134AF_75%,#515BD4_100%)]"
          aria-label={t.shareInstagram}
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
            <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
          </svg>
          <span>{t.shareInstagram}</span>
        </button>

        {/* X / Twitter */}
        <a
          href={twitterHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackShare('x')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-black hover:bg-gray-800 rounded-full transition-colors shadow-sm"
          aria-label="X"
        >
          <span aria-hidden className="font-medium">𝕏</span>
          <span>X</span>
        </a>
      </div>

      {/* Instagram paste hint toast */}
      {instaHintShown && (
        <div className="text-[11px] text-gray-600 bg-gray-50 border border-gray-200 rounded-md px-3 py-1.5 mt-1">
          {t.shareInstagramHint}
        </div>
      )}

    </div>
  );
}
