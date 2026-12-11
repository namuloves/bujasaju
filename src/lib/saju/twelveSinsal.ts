/**
 * 12신살 — 삼합 그룹의 첫 글자(지살)부터 12지지를 순서대로 돈다.
 *
 *   인오술 → 지살=인, 신자진 → 지살=신, 사유축 → 지살=사, 해묘미 → 지살=해
 *
 * 기준 글자는 보통 연지. 연주 자리는 연지가 자기 자신이라 일지로 본다
 * (포스텔러 등 만세력 앱의 표기와 같다).
 */

import type { JiJi, Ju } from './types';
import { JI_JI } from './constants';

export type TwelveSinsal =
  | '지살' | '년살' | '월살' | '망신살' | '장성살' | '반안살'
  | '역마살' | '육해살' | '화개살' | '겁살' | '재살' | '천살';

const ORDER: TwelveSinsal[] = [
  '지살', '년살', '월살', '망신살', '장성살', '반안살',
  '역마살', '육해살', '화개살', '겁살', '재살', '천살',
];

/** 삼합 그룹별 지살 자리. */
const JISAL_OF: Record<JiJi, JiJi> = {
  인: '인', 오: '인', 술: '인',
  신: '신', 자: '신', 진: '신',
  사: '사', 유: '사', 축: '사',
  해: '해', 묘: '해', 미: '해',
};

/** `base` 지지를 기준으로 본 `target` 지지의 12신살. */
export function getTwelveSinsal(base: JiJi, target: JiJi): TwelveSinsal {
  const start = JI_JI.indexOf(JISAL_OF[base]);
  const at = JI_JI.indexOf(target);
  return ORDER[(at - start + 12) % 12];
}

/** 4기둥의 12신살. 연주는 일지 기준, 나머지는 연지 기준. 없는 기둥은 null. */
export function twelveSinsalOfPillars(pillars: {
  hour: Ju | null;
  day: Ju;
  month: Ju;
  year: Ju;
}): { hour: TwelveSinsal | null; day: TwelveSinsal; month: TwelveSinsal; year: TwelveSinsal } {
  const y = pillars.year.branch;
  return {
    hour: pillars.hour ? getTwelveSinsal(y, pillars.hour.branch) : null,
    day: getTwelveSinsal(y, pillars.day.branch),
    month: getTwelveSinsal(y, pillars.month.branch),
    year: getTwelveSinsal(pillars.day.branch, y),
  };
}
