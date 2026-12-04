'use client';

import { useState, type FormEvent } from 'react';
import { useLanguage } from '@/lib/i18n';
import { FREE_PROFILE_VIEWS } from '@/lib/paywall';
import { EMAIL_RE } from '@/lib/email';
import {
  emailFailureReasonForStatus,
  useEmailCaptureAnalytics,
} from '@/lib/emailCaptureAnalytics';

/**
 * ProfileWall — shown in place of a profile once the free sample is used up.
 *
 * Asks for an email rather than a password: there is no account system, and
 * this uses the shared /api/unlock entitlement, so a visitor is one field
 * away from continuing everywhere. Once the server sets the unlock cookie,
 * a modal can load the profile in place and a standalone page reloads.
 */

type Status = 'idle' | 'submitting' | 'loading-profile' | 'retry-profile';

interface Props {
  personName?: string;
  onUnlocked?: () => Promise<void>;
}

export default function ProfileWall({ personName, onUnlocked }: Props) {
  const { lang } = useLanguage();
  const [email, setEmail] = useState('');
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const {
    gateRef,
    trackFormStarted,
    trackSignupCompleted,
    trackSignupFailed,
  } = useEmailCaptureAnalytics({
    captureSource: 'profile-wall',
    language: lang,
  });

  const ko = lang === 'ko';
  const busy = status === 'submitting' || status === 'loading-profile';
  const emailAccepted = status === 'loading-profile' || status === 'retry-profile';
  const submitError = ko ? '잠시 후 다시 시도해주세요.' : 'Something went wrong. Please try again.';

  async function openProfile() {
    if (!onUnlocked) {
      window.location.reload();
      return;
    }

    setStatus('loading-profile');
    setErrorMsg(null);
    try {
      await onUnlocked();
    } catch {
      setStatus('retry-profile');
      setErrorMsg(ko
        ? '열람 제한은 해제됐지만 분석을 불러오지 못했어요. 다시 시도해주세요.'
        : 'Access is unlocked. The profile could not load. Please try again.');
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (emailAccepted) {
      await openProfile();
      return;
    }
    trackFormStarted();

    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      trackSignupFailed('invalid_email');
      setErrorMsg(ko ? '이메일 주소를 확인해주세요.' : 'Please check your email address.');
      return;
    }

    setStatus('submitting');
    setErrorMsg(null);

    let res: Response;
    try {
      res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          lang,
          source: 'profile-wall',
          marketingConsent,
        }),
      });
    } catch {
      trackSignupFailed('network_error');
      setStatus('idle');
      setErrorMsg(submitError);
      return;
    }

    if (!res.ok) {
      trackSignupFailed(emailFailureReasonForStatus(res.status), res.status);
      setStatus('idle');
      setErrorMsg(submitError);
      return;
    }

    const data = (await res.json().catch(() => ({}))) as {
      captured?: boolean;
      isNewContact?: boolean;
      isNewSubscriber?: boolean;
    };

    if (data.captured === false) {
      trackSignupFailed('storage_error');
    } else {
      trackSignupCompleted(
        data.isNewContact !== false,
        marketingConsent,
        data.isNewSubscriber === true,
      );
    }

    await openProfile();
  }

  const buttonLabel = {
    idle: ko ? '전체 프로필 열기' : 'Unlock all profiles',
    submitting: ko ? '확인 중…' : 'Checking…',
    'loading-profile': ko ? '분석 불러오는 중…' : 'Loading profile…',
    'retry-profile': ko ? '다시 불러오기' : 'Retry loading profile',
  }[status];

  return (
    <div ref={gateRef} className={onUnlocked ? 'text-left' : 'max-w-lg mx-auto px-5 py-16 sm:py-24 text-center'}>
      <div className={`rounded-2xl border border-gray-200 bg-white ${onUnlocked ? 'p-5' : 'p-7 sm:p-9 shadow-sm'}`}>
        <p className="text-[11px] font-medium uppercase tracking-wider text-gray-400">
          {ko ? '무료 열람을 모두 사용했어요' : 'Free preview used up'}
        </p>

        <h2 className="mt-3 text-xl sm:text-2xl font-medium text-gray-900 leading-snug">
          {ko
            ? '이메일만 남기면 계속 볼 수 있어요'
            : 'Enter your email to keep reading'}
        </h2>

        <p className="mt-3 text-sm text-gray-600 leading-relaxed">
          {ko
            ? `무료로 ${FREE_PROFILE_VIEWS}명의 사주를 보셨어요. 이메일을 남기시면 3,000명이 넘는 부자들의 사주 분석을 계속 보실 수 있어요.`
            : `You've read ${FREE_PROFILE_VIEWS} profiles for free. Leave your email to keep exploring saju readings for 3,000+ billionaires.`}
          {personName ? (ko ? ` ${personName}님의 분석도 바로 이어서 볼 수 있어요.` : ` Including ${personName}.`) : ''}
        </p>

        <form onSubmit={handleSubmit} aria-busy={busy} className={onUnlocked ? 'mt-4 space-y-3' : 'mt-6 space-y-3'}>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onFocus={trackFormStarted}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrorMsg(null);
              }}
              disabled={busy || emailAccepted}
              placeholder={ko ? '이메일 주소' : 'you@example.com'}
              aria-label={ko ? '이메일 주소' : 'Email address'}
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-50"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {buttonLabel}
            </button>
          </div>

          <label className="flex items-start gap-2 text-left text-xs text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={marketingConsent}
              onFocus={trackFormStarted}
              onChange={(e) => setMarketingConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-gray-900 focus:ring-gray-400"
              disabled={busy || emailAccepted}
            />
            <span>
              {ko
                ? '새로운 부자 사주 분석도 받아보기 (선택)'
                : 'Send me new billionaire saju analyses (optional)'}
            </span>
          </label>

          {errorMsg && (
            <p role="alert" className="text-xs text-red-600">
              {errorMsg}
            </p>
          )}

          <p className="text-[11px] leading-relaxed text-gray-400">
            {ko
              ? '이메일은 전체 열람을 여는 데만 써요. 새 소식 수신은 선택이에요.'
              : 'Your email activates full access. Product updates are optional.'}
          </p>
        </form>
      </div>
    </div>
  );
}
