'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { calculateSaju } from '@/lib/saju/index';
import MatchResultsV2 from '@/components/match/v2/MatchResultsV2';

interface Props {
  birthday: string;
  /** 0–23, or -1 for unknown birth time. Korean clock time. */
  hour: number;
  minute?: number;
  gender: 'M' | 'F';
}

export default function Preview({ birthday, hour, minute = 0, gender }: Props) {
  const me = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday);
    if (!m) return null;
    const hasHour = Number.isInteger(hour) && hour >= 0 && hour <= 23;
    const min = Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 0;
    const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hasHour ? hour : 0, hasHour ? min : 0, 0);
    try {
      return calculateSaju(date, { includeHour: hasHour, koreanClock: true });
    } catch {
      return null;
    }
  }, [birthday, hour, minute]);

  return (
    <main className="flex-1 bg-white">
      {/* Top bar from the canvas: wordmark + 다시 하기 */}
      <header className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-5 md:h-[72px] md:px-12">
        <Link href="/" className="text-base font-medium tracking-tight text-gray-900 md:text-lg">
          부자사주
        </Link>
        <Link href="/" className="inline-flex min-h-11 items-center px-1 text-sm text-gray-600 hover:text-gray-900 md:text-[15px]">
          다시 하기
        </Link>
      </header>
      {me ? (
        <MatchResultsV2 me={me} userBirthday={birthday} userGender={gender} />
      ) : (
        <p className="p-8 text-sm text-gray-600">?b=YYYY-MM-DD 형식으로 생년월일을 넣어주세요.</p>
      )}
    </main>
  );
}
