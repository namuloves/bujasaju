/**
 * 월지 지장간 투간(透干) 검사 — 자평진전식 격국 결정용.
 *
 * 월지 지장간(여기·중기·본기)이 연간·월간·시간 중 어디에 드러났는지 찾는다.
 * 일간은 '나'라서 투간 대상에서 뺀다. 같은 글자가 여러 기둥에 있으면
 * 월간 → 연간 → 시간 순으로 가까운 쪽을 기록한다.
 *
 * JIJANGGAN 배열은 [여기, (중기), 본기] 순서 — 본기가 마지막.
 */

import type { CheonGan, JiJi, Saju } from '../types';
import { JIJANGGAN } from '../constants';

export type TugganPillar = '월' | '연' | '시';

export interface TugganHit {
  stem: CheonGan;
  pillar: TugganPillar;
}

export interface TugganResult {
  본기?: TugganHit;
  중기?: TugganHit;
  여기?: TugganHit;
}

export function checkTuggan(branch: JiJi, saju: Saju): TugganResult {
  const hidden = JIJANGGAN[branch];
  const stems: Array<[TugganPillar, CheonGan | undefined]> = [
    ['월', saju.month.stem],
    ['연', saju.year.stem],
    ['시', saju.hour?.stem],
  ];
  const find = (stem: CheonGan): TugganHit | undefined => {
    for (const [pillar, s] of stems) {
      if (s === stem) return { stem, pillar };
    }
    return undefined;
  };

  const result: TugganResult = {};
  const bongi = find(hidden[hidden.length - 1]);
  if (bongi) result.본기 = bongi;
  if (hidden.length === 3) {
    const junggi = find(hidden[1]);
    if (junggi) result.중기 = junggi;
  }
  if (hidden.length >= 2) {
    const yeogi = find(hidden[0]);
    if (yeogi) result.여기 = yeogi;
  }
  return result;
}
