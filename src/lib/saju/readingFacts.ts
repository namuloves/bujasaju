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

  const named = new Map<string, string[]>();
  const addNamed = (name: string, f: { from: Char; to: Char }) => {
    const list = named.get(name) ?? [];
    list.push(`${label(f.from)} → ${label(f.to)}`);
    named.set(name, list);
  };
  for (const f of flows) {
    const a = categoryOf(f.from.sipsin);
    const b = categoryOf(f.to.sipsin);
    if (a === '식상' && b === '재성') addNamed('식상생재 (재능이 돈이 되는 흐름)', f);
    else if (a === '재성' && b === '관성') addNamed('재생관 (돈이 자리와 책임이 되는 흐름)', f);
    else if (a === '관성' && b === '인성') {
      addNamed(f.from.sipsin === '편관' ? '살인상생 (압박이 배움이 되는 흐름)' : '관인상생 (책임이 배움이 되는 흐름)', f);
    } else if (a === '인성' && b === '나') addNamed('인성이 나를 받쳐 줌 (배움과 도움이 나를 키우는 흐름)', f);
    else if (a === '나' && b === '식상') addNamed('내 기운이 재능으로 나감', f);
  }

  const out: string[] = [];
  out.push(`# 사주 원국 (일간 ${dayStem}${dayOh})`);
  out.push(...lines);
  out.push('');
  out.push(
    `# 오행 개수: ${OH_ORDER.map((o) => `${o}(${OH_WORD[o]}) ${counts[o]}`).join(', ')}`,
  );
  out.push(`- 가장 많은 기운: ${most.map((o) => `${OH_WORD[o]} ${counts[o]}개`).join(', ')}`);
  out.push(
    `- 없는 기운: ${
      missing.length ? missing.map((o) => `${OH_WORD[o]}(이 일간에게 ${categoryOfOhaeng(dayOh, o)})`).join(', ') : '없음'
    }`,
  );
  out.push('');
  out.push('# 이웃한 글자끼리 이어지는 흐름 (앞 글자가 뒤 글자를 생함)');
  out.push(...(flows.length ? flows.map((f) => `- ${label(f.from)}(${f.from.sipsin}) → ${label(f.to)}(${f.to.sipsin})`) : ['- 없음']));
  out.push('');
  out.push('# 흐름 이름 (위 흐름에서 나온 것만)');
  out.push(...(named.size ? [...named].map(([name, list]) => `- ${name}: ${list.join(', ')}`) : ['- 없음']));
  return out.join('\n');
}
