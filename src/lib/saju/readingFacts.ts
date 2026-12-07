/**
 * Facts for the short "어떤 사주인지" reading on the result page.
 *
 * The model only phrases these facts; it must not invent flows, so
 * everything it may mention is computed here: each character with its
 * position and 십성, the 오행 counts, which neighbouring characters feed
 * one another (horizontal neighbours and each pillar's stem over branch),
 * the named flows those make, and the missing 오행 with what they stand
 * for to this 일간.
 */
import { BRANCH_TO_OHAENG, STEM_TO_OHAENG, getBongi } from './constants';
import { getSipSin } from './tenGods';
import type { CheonGan, JiJi, Ju, OHaeng, SajuResult } from './types';

const OH_ORDER: OHaeng[] = ['목', '화', '토', '금', '수'];
const OH_WORD: Record<OHaeng, string> = { 목: '나무', 화: '불', 토: '흙', 금: '쇠', 수: '물' };
const GENERATES: Record<OHaeng, OHaeng> = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
const CONTROLS: Record<OHaeng, OHaeng> = { 목: '토', 화: '금', 토: '수', 금: '목', 수: '화' };

type Category = '나' | '비겁' | '식상' | '재성' | '관성' | '인성';

/** How a lot of one 오행 feels, in plain words. */
const ABUNDANT_FEEL: Record<OHaeng, string> = {
  목: '뻗어 나가려는 힘이 큰',
  화: '에너지와 표현이 넘치는',
  토: '끈기 있게 쌓아 가는',
  금: '맺고 끊음이 분명한',
  수: '생각이 깊고 유연한',
};

/** What it means when a category is missing: the direction first, then what helps. */
const MISSING_HINT: Record<Exclude<Category, '나'>, string> = {
  인성: '누가 끌어 주기보다 내 손으로 일어나는 사주. 혼자 다 짊어지다 지칠 수 있으니 배우고 기댈 곳을 일부러 만들면 좋음',
  관성: '정해진 틀이나 조직보다 자기 방식대로 움직이는 사주. 스스로 규칙과 마감을 정해 두면 좋음',
  재성: '돈 자체보다 재능과 의미를 좇는 사주. 수입이 들어오는 구조를 따로 챙기면 좋음',
  식상: '드러내기보다 안에서 다지는 사주. 결과물을 밖으로 보여 주는 연습을 하면 좋음',
  비겁: '나를 받쳐 주는 같은 기운이 적은 사주. 혼자 다 맡기보다 믿을 사람과 나누면 오래 감',
};

function categoryOf(sipsin: string): Category {
  if (sipsin === '나') return '나';
  if (sipsin === '비견' || sipsin === '겁재') return '비겁';
  if (sipsin === '식신' || sipsin === '상관') return '식상';
  if (sipsin === '편재' || sipsin === '정재') return '재성';
  if (sipsin === '편관' || sipsin === '정관') return '관성';
  return '인성';
}

/** What a missing 오행 stands for to this 일간. */
function categoryOfOhaeng(dayOh: OHaeng, oh: OHaeng): Category {
  if (oh === dayOh) return '비겁';
  if (GENERATES[dayOh] === oh) return '식상';
  if (CONTROLS[dayOh] === oh) return '재성';
  if (CONTROLS[oh] === dayOh) return '관성';
  return '인성';
}

interface Char {
  pos: string; // 연간, 월지, 일간 …
  ch: string;
  oh: OHaeng;
  sipsin: string;
}

const PILLARS: Array<{ key: 'year' | 'month' | 'day' | 'hour'; name: string; short: string }> = [
  { key: 'year', name: '연주', short: '연' },
  { key: 'month', name: '월주', short: '월' },
  { key: 'day', name: '일주', short: '일' },
  { key: 'hour', name: '시주', short: '시' },
];

const label = (c: Char) => `${c.pos} ${c.ch}${c.oh}`;

export function buildReadingFacts(saju: SajuResult['saju']): string {
  const dayStem = saju.day.stem as CheonGan;
  const dayOh = STEM_TO_OHAENG[dayStem];

  const stems: Array<Char | null> = [];
  const branches: Array<Char | null> = [];
  const lines: string[] = [];
  for (const p of PILLARS) {
    const ju = saju[p.key] as Ju | null;
    if (!ju) {
      stems.push(null);
      branches.push(null);
      lines.push(`- ${p.name}: 모름`);
      continue;
    }
    const stem: Char = {
      pos: `${p.short}간`,
      ch: ju.stem,
      oh: STEM_TO_OHAENG[ju.stem as CheonGan],
      sipsin: p.key === 'day' ? '나' : getSipSin(dayStem, ju.stem as CheonGan),
    };
    const branch: Char = {
      pos: `${p.short}지`,
      ch: ju.branch,
      oh: BRANCH_TO_OHAENG[ju.branch as JiJi],
      sipsin: getSipSin(dayStem, getBongi(ju.branch as JiJi)),
    };
    stems.push(stem);
    branches.push(branch);
    lines.push(`- ${p.name} ${ju.stem}${ju.branch}: ${label(stem)}(${stem.sipsin}), ${label(branch)}(${branch.sipsin})`);
  }

  const counts: Record<OHaeng, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const c of [...stems, ...branches]) if (c) counts[c.oh] += 1;
  const max = Math.max(...OH_ORDER.map((o) => counts[o]));
  const most = OH_ORDER.filter((o) => counts[o] === max);
  const missing = OH_ORDER.filter((o) => counts[o] === 0);

  // Neighbours: stems side by side, branches side by side, stem over branch.
  const pairs: Array<[Char | null, Char | null]> = [];
  for (let i = 0; i < 3; i++) {
    pairs.push([stems[i], stems[i + 1]]);
    pairs.push([branches[i], branches[i + 1]]);
  }
  for (let i = 0; i < 4; i++) pairs.push([stems[i], branches[i]]);

  const flows: Array<{ from: Char; to: Char }> = [];
  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    if (GENERATES[a.oh] === b.oh) flows.push({ from: a, to: b });
    else if (GENERATES[b.oh] === a.oh) flows.push({ from: b, to: a });
  }

  // Name a flow by the 십성 groups it joins.
  const flowName = (f: { from: Char; to: Char }): string | null => {
    const a = categoryOf(f.from.sipsin);
    const b = categoryOf(f.to.sipsin);
    if (a === '식상' && b === '재성') return '식상생재 (재능이 돈이 되는 흐름)';
    if (a === '재성' && b === '관성') return '재생관 (번 돈이 자리와 책임이 되는 흐름)';
    if (a === '관성' && b === '인성') {
      return f.from.sipsin === '편관' ? '살인상생 (압박이 배움이 되는 흐름)' : '관인상생 (책임이 배움이 되는 흐름)';
    }
    if (a === '인성' && b === '나') return '인성이 나를 받쳐 줌 (배운 것이 다시 나를 키우는 흐름)';
    if (a === '비겁' && b === '식상') return '내 힘이 재능으로 나감';
    if (a === '나' && b === '식상') return '내 기운이 재능으로 나감';
    return null;
  };
  const PRIORITY = ['식상생재', '재생관', '살인상생', '관인상생', '인성이'];
  const rank = (f: { from: Char; to: Char }) => {
    const n = flowName(f);
    const i = n ? PRIORITY.findIndex((p) => n.startsWith(p)) : -1;
    return i < 0 ? 99 : i;
  };

  // Main chain: from each named flow, follow flows forward (up to 4
  // links). Keep the longest chain; a tie goes to the more important
  // first flow, then to one that leaves the most abundant 오행.
  const follow = (start: { from: Char; to: Char }) => {
    const chain = [start];
    const seen = new Set([start.from.pos, start.to.pos]);
    while (chain.length < 4) {
      const last = chain[chain.length - 1].to;
      const next = flows.find((f) => f.from.pos === last.pos && !seen.has(f.to.pos));
      if (!next) break;
      chain.push(next);
      seen.add(next.to.pos);
    }
    return chain;
  };
  const candidates = flows.filter((f) => rank(f) < 99).map(follow);
  candidates.sort(
    (x, y) =>
      y.length - x.length ||
      rank(x[0]) - rank(y[0]) ||
      Number(most.includes(y[0].from.oh)) - Number(most.includes(x[0].from.oh)),
  );
  const chain: Array<{ from: Char; to: Char }> =
    candidates[0] ?? (flows.length ? [flows.find((f) => most.includes(f.from.oh)) ?? flows[0]] : []);

  const out: string[] = [];
  out.push(`# 사주 원국 (일간 ${dayStem}${dayOh})`);
  out.push(...lines);
  out.push('');
  out.push(`# 오행 개수: ${OH_ORDER.map((o) => `${OH_WORD[o]} ${counts[o]}`).join(', ')}`);
  out.push(
    `- 가장 많은 기운: ${most.map((o) => `${OH_WORD[o]} ${counts[o]}개`).join(', ')} → 느낌: ${most.map((o) => ABUNDANT_FEEL[o]).join(' / ')}`,
  );
  if (missing.length) {
    for (const o of missing) {
      const cat = categoryOfOhaeng(dayOh, o) as Exclude<Category, '나'>;
      out.push(`- 없는 기운: ${OH_WORD[o]} (이 사람에게 ${cat}) → 방향: ${MISSING_HINT[cat]}`);
    }
  } else {
    out.push('- 없는 기운: 없음 (다섯 기운이 다 있음)');
  }
  out.push('');
  out.push('# 주요 흐름 (화살표 방향 그대로, 이 순서대로만 따라가며 쓰기)');
  if (chain.length) {
    chain.forEach((f, i) => {
      const n = flowName(f);
      out.push(`${i + 1}. ${label(f.from)}(${f.from.sipsin}) → ${label(f.to)}(${f.to.sipsin})${n ? ` : ${n}` : ''}`);
    });
  } else {
    out.push('- 이웃한 글자끼리 이어지는 흐름이 없음 (흐름 얘기는 하지 않기)');
  }
  return out.join('\n');
}
