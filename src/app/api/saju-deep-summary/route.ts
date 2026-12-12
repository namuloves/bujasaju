import OpenAI from 'openai';
import type { NextRequest } from 'next/server';
import { promises as fs } from 'fs';

export const maxDuration = 60;
import { rateLimit, getIp } from '@/lib/rateLimit';
import { cacheKey, getCached, setCached, cachedStreamResponse } from '@/lib/aiCache';
import { deepBioV1Path, deepBioV2Path } from '@/lib/data/paths';
import { analyzeSaju } from '@/lib/saju/relationships';
import { buildSajuContext } from '@/lib/saju/sajuContext';
import { calculateDaeUn, getDaeUnSipSin } from '@/lib/saju/daewoon';
import {
  STEM_TO_OHAENG,
  BRANCH_TO_OHAENG,
  OHAENG_SANGSAENG,
  OHAENG_SANGGEUK,
} from '@/lib/saju/constants';
import type {
  SajuResult,
  CheonGan,
  JiJi,
  OHaeng,
} from '@/lib/saju/types';
import { getFailureKo, type DeepBioV2 } from '@/lib/deepBio';
import { USD_TO_KRW } from '@/lib/usdToKrw';
import { KOREAN_STYLE_RULES, sharedSajuPhrase, withTopic } from '@/lib/aiKoreanStyle';

/**
 * POST /api/saju-deep-summary
 *
 * Streams a 5-section Korean 사주 풀이 focused on a single featured
 * billionaire who has a v2 deep bio. Combines:
 *   - the user's saju + 충합형
 *   - the user's 대운 + 대운×원국 충극합
 *   - the featured person's full v2 bio (capitalOrigin, moneyMechanics,
 *     turningPoints, careerTimeline w/ whyItMatteredKo, failures w/
 *     howTheyOvercameKo, characterKo)
 *   - the featured person's 대운 + per-event 대운×원국 충극합
 *
 * The output is markdown with `## 1) ...` through `## 5) ...` headings.
 * The client streams chunks and renders the markdown progressively.
 *
 * This is *additive* to /api/saju-summary — both run in parallel.
 *
 * Validated quality bar: scripts/test-musk-v2bio.ts
 */

export const runtime = 'nodejs';

// ─── Request types ───

interface SajuPillar {
  stem: string;
  branch: string;
}

interface UserSaju {
  ilju: string;
  wolji: string;
  gyeokguk: string;
  ilgan: string;
  birthday?: string; // YYYY-MM-DD — required for v2 heavy path (대운)
  gender?: 'M' | 'F'; // required for v2 heavy path (대운 방향)
  year: SajuPillar;
  month: SajuPillar;
  day: SajuPillar;
  hour?: SajuPillar | null;
}

interface FeaturedPerson {
  id: string;
  name: string;
  nameKo?: string;
  birthday: string; // YYYY-MM-DD
  netWorth: number; // billions USD
  nationality: string;
  industry?: string;
  gender: 'M' | 'F';
  ilju: string;
  wolji: string;
  gyeokguk: string;
  year: SajuPillar;
  month: SajuPillar;
  day: SajuPillar;
  bio?: string;     // one-sentence summary (from enriched data)
  bioKo?: string;
  wealthOrigin?: string; // self-made / inherited / mixed
}

interface DeepSummaryInput {
  user: UserSaju;
  featured: FeaturedPerson;
}

// ─── 충극합 helpers (mirrors scripts/test-musk-v2bio.ts) ───

const JIJI_CHUNG_PAIRS: ReadonlyArray<readonly [JiJi, JiJi]> = [
  ['자', '오'],
  ['축', '미'],
  ['인', '신'],
  ['묘', '유'],
  ['진', '술'],
  ['사', '해'],
];

const JIJI_YUKHAP: ReadonlyArray<readonly [JiJi, JiJi, OHaeng]> = [
  ['자', '축', '토'],
  ['인', '해', '목'],
  ['묘', '술', '화'],
  ['진', '유', '금'],
  ['사', '신', '수'],
  ['오', '미', '토'],
];

const JIJI_HYEONG: ReadonlyArray<readonly [JiJi, JiJi]> = [
  ['인', '사'],
  ['사', '신'],
  ['인', '신'],
  ['축', '술'],
  ['술', '미'],
  ['축', '미'],
  ['자', '묘'],
];

function ohaengRelation(from: OHaeng, to: OHaeng): string {
  if (from === to) return '비화(같은 오행)';
  if (OHAENG_SANGSAENG[from] === to) return `${from}이 ${to}을(를) 생(돕는 관계)`;
  if (OHAENG_SANGSAENG[to] === from) return `${to}이 ${from}을(를) 생(대운이 원국을 도움)`;
  if (OHAENG_SANGGEUK[from] === to) return `${from}이 ${to}을(를) 극(때리는 관계)`;
  if (OHAENG_SANGGEUK[to] === from) return `${to}이 ${from}을(를) 극(압박 받음)`;
  return '중립';
}

function analyzeDaeUnRelation(
  daeStem: CheonGan,
  daeBranch: JiJi,
  saju: SajuResult
): string {
  const lines: string[] = [];
  const ilgan = saju.saju.day.stem as CheonGan;
  const ilganEl = STEM_TO_OHAENG[ilgan];
  const daeStemEl = STEM_TO_OHAENG[daeStem];
  const daeBranchEl = BRANCH_TO_OHAENG[daeBranch];

  lines.push(
    `대운 천간 ${daeStem}(${daeStemEl}) vs 일간 ${ilgan}(${ilganEl}): ${ohaengRelation(daeStemEl, ilganEl)}`
  );

  const branches: Array<{ label: string; branch: JiJi }> = [
    { label: '년지', branch: saju.saju.year.branch as JiJi },
    { label: '월지', branch: saju.saju.month.branch as JiJi },
    { label: '일지', branch: saju.saju.day.branch as JiJi },
  ];

  for (const { label, branch } of branches) {
    const branchEl = BRANCH_TO_OHAENG[branch];
    const isChung = JIJI_CHUNG_PAIRS.some(
      ([a, b]) => (a === daeBranch && b === branch) || (b === daeBranch && a === branch)
    );
    if (isChung) {
      lines.push(`⚠️ 대운 지지 ${daeBranch} ↔ ${label} ${branch}: ${daeBranch}${branch}충(정면 충돌)`);
      continue;
    }
    const isHyeong = JIJI_HYEONG.some(
      ([a, b]) => (a === daeBranch && b === branch) || (b === daeBranch && a === branch)
    );
    if (isHyeong) {
      lines.push(`⚠️ 대운 지지 ${daeBranch} ↔ ${label} ${branch}: ${daeBranch}${branch}형(삐걱거림·법적 문제·수술)`);
      continue;
    }
    const hap = JIJI_YUKHAP.find(
      ([a, b]) => (a === daeBranch && b === branch) || (b === daeBranch && a === branch)
    );
    if (hap) {
      lines.push(`✨ 대운 지지 ${daeBranch} ↔ ${label} ${branch}: 육합 → ${hap[2]} 기운 생성`);
      continue;
    }
    const rel = ohaengRelation(daeBranchEl, branchEl);
    if (rel !== '중립' && rel !== '비화(같은 오행)') {
      lines.push(
        `대운 지지 ${daeBranch}(${daeBranchEl}) vs ${label} ${branch}(${branchEl}): ${rel}`
      );
    }
  }
  return lines.join('\n');
}

function buildSajuResult(
  pillars: { year: SajuPillar; month: SajuPillar; day: SajuPillar; hour?: SajuPillar | null },
  ilju: string,
  wolji: string,
  gyeokguk: string
): SajuResult {
  return {
    saju: {
      year: { stem: pillars.year.stem as CheonGan, branch: pillars.year.branch as JiJi },
      month: { stem: pillars.month.stem as CheonGan, branch: pillars.month.branch as JiJi },
      day: { stem: pillars.day.stem as CheonGan, branch: pillars.day.branch as JiJi },
      hour: pillars.hour
        ? { stem: pillars.hour.stem as CheonGan, branch: pillars.hour.branch as JiJi }
        : null,
    },
    gyeokguk: gyeokguk as SajuResult['gyeokguk'],
    ilju,
    wolji: wolji as JiJi,
  };
}

// Uses the shared USD_TO_KRW rate (src/lib/usdToKrw.ts), same as the client,
// so OG image and prompt output agree on the same figure.
function formatKrw(netWorthUsdB: number): string {
  // $1B = 10억 USD × USD_TO_KRW = ~14,807억 원
  const eokWon = netWorthUsdB * 10 * USD_TO_KRW; // in 억 원
  if (eokWon >= 10000) {
    const jo = eokWon / 10000;
    return `약 ${jo.toFixed(1).replace(/\.0$/, '')}조 원`;
  }
  return `약 ${Math.round(eokWon).toLocaleString('ko-KR')}억 원`;
}

// ─── Prompt builder ───

function buildPrompt(
  user: UserSaju,
  featured: FeaturedPerson,
  bio: DeepBioV2
): string {
  const userSaju = buildSajuResult(user, user.ilju, user.wolji, user.gyeokguk);
  const featuredSaju = buildSajuResult(featured, featured.ilju, featured.wolji, featured.gyeokguk);

  const userAnalysis = analyzeSaju(userSaju);
  const userContext = buildSajuContext(userSaju);
  // Caller guarantees birthday + gender are set before invoking the heavy path.
  const userBirthday = user.birthday!;
  const userGender = user.gender!;
  const userBirthYear = parseInt(userBirthday.slice(0, 4), 10);
  const userDaeUn = calculateDaeUn(userBirthday, userGender, userSaju);
  const userIlgan = userSaju.saju.day.stem as CheonGan;
  const userDaeUnWithYears = userDaeUn.periods
    .slice(0, 8)
    .map((p) => {
      const sy = userBirthYear + p.startAge;
      const ey = userBirthYear + p.endAge;
      return `${p.startAge}~${p.endAge}세 (${sy}~${ey}년): ${p.pillar} → ${getDaeUnSipSin(userIlgan, p.stem as CheonGan)}운`;
    })
    .join('\n');
  const userDaeUnRelations = userDaeUn.periods
    .slice(0, 8)
    .map((p) => {
      const sy = userBirthYear + p.startAge;
      const ey = userBirthYear + p.endAge;
      const rel = analyzeDaeUnRelation(p.stem as CheonGan, p.branch as JiJi, userSaju);
      return `### ${p.pillar} 대운 (${p.startAge}~${p.endAge}세, ${sy}~${ey}년)\n${rel}`;
    })
    .join('\n\n');

  const featuredContext = buildSajuContext(featuredSaju);
  const featuredBirthYear = parseInt(featured.birthday.slice(0, 4), 10);
  const featuredDaeUn = calculateDaeUn(featured.birthday, featured.gender, featuredSaju);
  const featuredIlgan = featuredSaju.saju.day.stem as CheonGan;
  const featuredDaeUnWithYears = featuredDaeUn.periods
    .slice(0, 8)
    .map((p) => {
      const sy = featuredBirthYear + p.startAge;
      const ey = featuredBirthYear + p.endAge;
      return `${p.startAge}~${p.endAge}세 (${sy}~${ey}년): ${p.pillar} → ${getDaeUnSipSin(featuredIlgan, p.stem as CheonGan)}운`;
    })
    .join('\n');

  const featuredDaeUnRelations = featuredDaeUn.periods
    .slice(0, 8)
    .map((p) => {
      const sy = featuredBirthYear + p.startAge;
      const ey = featuredBirthYear + p.endAge;
      const rel = analyzeDaeUnRelation(p.stem as CheonGan, p.branch as JiJi, featuredSaju);
      return `### ${p.pillar} 대운 (${p.startAge}~${p.endAge}세, ${sy}~${ey}년)\n${rel}`;
    })
    .join('\n\n');

  // age fallback: compute from year if bio entry lacks age field
  const ageOf = (entry: { year: number; age?: number }) =>
    entry.age ?? entry.year - featuredBirthYear;

  // Bio-derived rich blocks
  const timeline = bio.careerTimeline
    .map((e) => {
      const age = ageOf(e);
      const period = featuredDaeUn.periods.find((p) => age >= p.startAge && age <= p.endAge);
      const daeunInfo = period
        ? `${period.pillar}·${getDaeUnSipSin(featuredIlgan, period.stem as CheonGan)}운`
        : '?';
      let block = `- ${e.year}년 (${age}세, ${daeunInfo}): ${e.eventKo}\n  의미: ${e.whyItMatteredKo}`;
      if (e.whatTheyRiskedKo) block += `\n  건 것: ${e.whatTheyRiskedKo}`;
      if (e.whoHelpedKo) block += `\n  도움: ${e.whoHelpedKo}`;
      return block;
    })
    .join('\n\n');

  const turningPoints = bio.turningPoints
    .map((t) => {
      const age = ageOf(t);
      const period = featuredDaeUn.periods.find((p) => age >= p.startAge && age <= p.endAge);
      const daeunInfo = period
        ? `${period.pillar}·${getDaeUnSipSin(featuredIlgan, period.stem as CheonGan)}운`
        : '?';
      return `- ${t.year}년 (${age}세, ${daeunInfo}):\n  결정: ${t.decisionKo}\n  대안: ${t.alternativeKo}\n  결과: ${t.outcomeKo}`;
    })
    .join('\n\n');

  const failures = bio.failures
    .map((f) => {
      const age = ageOf(f);
      const period = featuredDaeUn.periods.find((p) => age >= p.startAge && age <= p.endAge);
      const daeunInfo = period
        ? `${period.pillar}·${getDaeUnSipSin(featuredIlgan, period.stem as CheonGan)}운`
        : '?';
      return `- ${f.year}년 (${age}세, ${daeunInfo}):\n  사건: ${getFailureKo(f)}\n  극복: ${f.howTheyOvercameKo}\n  교훈: ${f.lessonKo}`;
    })
    .join('\n\n');

  const wealthHistory = bio.wealthHistory
    .map((w) => `- ${w.year}년: $${w.netWorth}B`)
    .join('\n');

  // Per-event 충극합 — careerTimeline + failures
  const keyEvents = [
    ...bio.careerTimeline.slice(0, 6).map((e) => ({ year: e.year, age: ageOf(e), label: e.eventKo })),
    ...bio.failures.map((f) => ({ year: f.year, age: ageOf(f), label: getFailureKo(f).slice(0, 40) })),
  ];
  const keyEventRelations = keyEvents
    .map((e) => {
      const period = featuredDaeUn.periods.find((p) => e.age >= p.startAge && e.age <= p.endAge);
      if (!period) return '';
      const rel = analyzeDaeUnRelation(period.stem as CheonGan, period.branch as JiJi, featuredSaju);
      return `### ${e.year}년 (${e.age}세, ${period.pillar} 대운) — ${e.label}\n${rel}`;
    })
    .filter(Boolean)
    .join('\n\n');

  // What the user shares with the featured person (section 1). 격국 is
  // left out: its name must never reach the output.
  const sharedText = sharedSajuPhrase(user, featured);

  const featuredName = featured.nameKo ?? featured.name;
  const netWorthKr = formatKrw(featured.netWorth);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- v2 bio schema varies across batches
  const mm = bio.moneyMechanics as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ch = bio.characterKo as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const co = bio.capitalOrigin as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cd = bio.childhood as any;

  return `당신은 40년 경력의 한국 사주명리학 대가입니다.

# 십성 용어 정의 (반드시 이 정의대로 해석하세요)
- 비견: 같은 오행·같은 음양. 형제·동료·경쟁자. 자립·자아 강화.
- 겁재: 같은 오행·다른 음양. 경쟁자·협력자. 큰 판 벌이기, 재산의 유입과 유출 동시.
- 식신: 내가 생하는 오행·같은 음양. 표현·창조·여유. 일상의 즐거움, 지속 가능한 생산.
- 상관: 내가 생하는 오행·다른 음양. 재능·표현·반항. 권위에 대한 도전, 빛나는 재능.
- 편재: 내가 극하는 오행·같은 음양. 큰 돈·활동 자금·기회. 유동적이고 큰 재물.
- 정재: 내가 극하는 오행·다른 음양. 안정적 수입·월급·정해진 재물.
- 편관(칠살): 나를 극하는 오행·같은 음양. 권력·압박·도전. 살기 있는 변화, 큰 성취의 대가.
- 정관: 나를 극하는 오행·다른 음양. 명예·직위·안정적 권위.
- 편인: 나를 생하는 오행·같은 음양. 비정통 학습·직관·편협한 지식. 고독한 연구.
- 정인: 나를 생하는 오행·다른 음양. 어머니·학문·보호·안정.

# 대운 해석 절대 규칙
- 아래 제공된 "대운 (연도 매핑)" 표의 대운 이름과 연도를 반드시 그대로 인용.
- 표에 없는 대운을 쓰거나, 연도-대운 매칭을 바꾸지 마세요.
- 대운 표를 다시 출력하지 마세요. 해석 산문만.

# 사용자 사주 (${userGender === 'M' ? '남성' : '여성'}, ${userBirthday})
- 일주: ${user.ilju} / 일간: ${user.ilgan} / 월지: ${user.wolji} / 격국: ${user.gyeokguk}
${userContext}

# 사용자 충합형 분석
${userAnalysis.summaryKo}

# 사용자 대운 (연도 매핑)
${userDaeUnWithYears}

# 사용자 대운 × 원국 충극합 분석 (사전 계산)
${userDaeUnRelations}

# 매칭된 부자: ${featuredName}
- 순자산: ${featured.netWorth ? `$${featured.netWorth}B (${netWorthKr})` : netWorthKr}
- 생년월일: ${featured.birthday}, ${featured.gender === 'M' ? '남성' : '여성'}
- 일주: ${featured.ilju} / 월지: ${featured.wolji} / 격국: ${featured.gyeokguk}
- 출생지/성장배경: ${cd.summaryKo ?? (`${cd.birthPlaceKo ?? ''} ${cd.familyBackgroundKo ?? ''}`.trim() || '정보 없음')}
- 자본 기원: ${co.typeKo ?? ''} — ${co.explanationKo ?? co.descriptionKo ?? ''}

## ${featuredName}의 돈을 번 구조 (moneyMechanics)
${mm.coreBusinessKo
    ? `- 핵심 사업: ${mm.coreBusinessKo}\n- 해자(moat): ${mm.moatKo}\n- 운 vs 실력: ${mm.luckVsSkillKo}\n- 정치 자본: ${mm.politicalCapitalKo}\n- 자본 이력: ${mm.capitalHistoryKo}`
    : `- 주 수입원: ${mm.primaryIncomeSourceKo ?? ''}\n- 부의 가속 요인: ${Array.isArray(mm.wealthAcceleratorsKo) ? mm.wealthAcceleratorsKo.join(', ') : (mm.wealthAcceleratorsKo ?? '')}\n- 구조적 이점: ${Array.isArray(mm.structuralAdvantagesKo) ? mm.structuralAdvantagesKo.join(', ') : (mm.structuralAdvantagesKo ?? '')}\n- 자산 구성: ${mm.currentAssetAllocationKo ?? ''}`}

## ${featuredName}의 관찰된 성격 (characterKo)
${ch.observedTraitsKo
    ? `- 특징: ${ch.observedTraitsKo}\n- 리더십: ${ch.leadershipStyleKo}\n- 갈등 대응: ${ch.conflictBehaviorKo}\n- 특이점: ${ch.knownQuirksKo}`
    : `- 강점: ${ch.strengths ?? ''}\n- 약점: ${ch.weaknesses ?? ''}\n- 동기: ${ch.motivation ?? ''}\n- 레거시: ${ch.legacy ?? ''}`}

## ${featuredName}의 사주 해석
${featuredContext}

## ${featuredName}의 대운 (연도 매핑 — 반드시 이 연도를 사용하세요)
${featuredDaeUnWithYears}

## ${featuredName}의 각 대운 × 원국 충극합 분석 (사전 계산됨)
${featuredDaeUnRelations}

## 🎯 ${featuredName} 주요 사건 연도의 대운 × 원국 충극합 (섹션 4·5에서 반드시 인용)
${keyEventRelations}

## ${featuredName}의 커리어 타임라인 (대운 매칭 + 의미·건 것·도움 포함)
${timeline}

## ${featuredName}의 결정적 선택 (turning points)
${turningPoints}

## ${featuredName}의 실패와 위기 (극복 과정 포함)
${failures}

## ${featuredName}의 순자산 변화
${wealthHistory}

# 작성 지침

아래 두 섹션을 마크다운 헤딩(##)으로 나눠 써요. 헤딩은 정확히 "## 내 사주와 ${featuredName}", "## ${featuredName}의 결정적 순간"으로 써요. 간결하게.

**섹션 1 — 내 사주와 ${featuredName} (가장 중요)**

딱 두 문장으로, 따옴표 없이 평문으로 써요.

문장 1 — 사용자 사주의 특징을 쉬운 말로:
위 '${user.ilju} 일주 해석' 블록의 성격·강점 중 가장 인상적인 것 2개를 골라, 행동이 그려지는 한 문장으로 써요. "~한 사주예요"처럼 사주를 주어로 끝내도 좋아요.

문장 2 — 부자와의 연결 (앞부분과 순자산은 아래 그대로 복사):
${sharedText} ${withTopic(featuredName)} [부자가 된 방법]로 **${netWorthKr}**을 모았어요.
⚠️ 순자산은 반드시 "${netWorthKr}" 그대로. 바꾸거나 줄이거나 반올림하지 않아요.

### 섹션 1 규칙
- 따옴표(" " ' ')로 문장을 감싸지 않아요.
- "큰 나무", "깊은 물" 같은 오행 자연물 비유는 쓰지 않아요.
- 격국 이름은 절대 쓰지 않아요: "정관격", "편재격", "상관격", "식신격", "정인격", "편인격", "건록격", "양인격", "격국" 등. 괄호 안에도, "격국 특유의" 같은 표현으로도 쓰지 않아요. 뜻을 쉬운 말로만 풀어요. (예: "상관격으로 인해" → "정해진 틀보다 자기 방식대로 일하는 기질이라")
- 추상어 대신 구체적인 행동으로 그려요. 성격 데이터의 형용사(진취적, 도전적)를 그대로 옮기지 않아요.
- 문장 2의 [부자가 된 방법]은 연도 하나와 동사로 쉽게 써요. 데이터에 있는 명사 나열(소유권·경쟁력·자본가치)은 옮기지 않아요.
- 문장 2의 앞부분 "${sharedText} ${withTopic(featuredName)}"은 예시가 아니라 이 글자 그대로 써요.
- 섹션 1은 정확히 위 두 문장만 써요.

### 섹션 1 예시 (형식만 참고하고, 내용은 위 데이터에서 가져와요)
남보다 먼저 새 일에 손을 대고, 넓게 사귄 사람들에게서 기회를 끌어오는 사주예요. 임자 일주에 인 월지까지 같은 홍길동은 1998년 작은 철강 회사를 사들여 나라에서 가장 큰 철강사로 키워 **약 20조 원**을 모았어요.

**섹션 2 — ${featuredName}의 결정적 순간**

위 커리어 타임라인, 결정적 선택, 실패와 위기에서 가장 결정적인 사건 2~3개를 골라 사실 위주로 짧게 써요. 사건마다 한 문장, 모두 합쳐 3~4문장.

### 섹션 2 규칙
- 명리 용어(대운, 충, 형, 합, 생극)는 쓰지 않아요.
- 시점은 "[연도]년([나이]세)" 형식으로만 표시해요.
- 왜 그랬는지보다 무슨 일이 있었는지와 결과만 써요.
- 사건은 일어난 순서대로 써요.
- 마지막 문장은 이 부자의 패턴을 사용자에게 적용해요. "비슷한 사주라면 ~"처럼 무엇을 하면 좋은지 한 줄로 써요. "좋은 시기가 오길 바라요" 같은 뻔한 응원이나 "교훈을 얻을 수 있어요" 같은 맺음말은 쓰지 않아요.

### 좋은 예시 (참고만, 그대로 베끼지 않아요)
이재용은 1996년(28세) 삼성에버랜드 전환사채를 싼값에 사들여 그룹 지배구조의 꼭대기에 올랐어요. 2014년(46세) 아버지가 쓰러진 뒤로는 사실상 그룹을 이끌었어요. 2017년(49세)에는 국정농단 사건으로 수감되기도 했어요. 비슷한 사주라면 30대 중반에 큰 책임이 갑자기 맡겨지는 순간을 미리 준비해 두면 좋아요.

---

# 전체 출력 규칙 (두 섹션 모두 적용)

${KOREAN_STYLE_RULES}

- 영어 단어는 쓰지 않아요. 회사명·제품명 같은 고유명사만 예외예요. "PayPal 인수"는 괜찮지만 "Technology 분야"는 안 되고 "기술 분야"로 써요.
- "capturable하게", "scalable한"처럼 영어 단어에 한국어 어미를 붙이지 않아요.
- "null"은 출력하지 않아요.
- 전체 6~8문장 이내. 섹션 1은 2문장, 섹션 2는 3~4문장.

# 회사·브랜드 설명 규칙
- 한국인에게 낯선 회사·브랜드가 처음 나오면 괄호로 한 줄 설명을 붙여요. 두 번째부터는 생략해요.
- 설명은 무엇을 하는 회사인지 한 줄만. 매출이나 순위 같은 숫자는 넣지 않아요.
- 예시:
  - "Digicel(카리브해 최대 이동통신사)"
  - "Palantir(미국 빅데이터 분석 기업)"
  - "Neuralink(머스크가 세운 뇌-컴퓨터 인터페이스 회사)"
- 삼성·현대·LG·구글·애플·아마존·페이스북·테슬라·스페이스X·넷플릭스처럼 한국에서 이미 유명한 이름은 설명하지 않아요.
- 브랜드인지 회사인지 애매하면 "Zara(스페인 SPA 브랜드)"처럼 짧게 정리해요.`;
}

// ─── Light prompt (no v2 bio — enriched data only) ───

function buildLightPrompt(
  user: UserSaju,
  featured: FeaturedPerson,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  v1Bio: any | null
): string {
  const userSaju = buildSajuResult(user, user.ilju, user.wolji, user.gyeokguk);
  const featuredSaju = buildSajuResult(featured, featured.ilju, featured.wolji, featured.gyeokguk);

  const featuredContext = buildSajuContext(featuredSaju);

  const netWorthKr = formatKrw(featured.netWorth);
  const featuredName = featured.nameKo ?? featured.name;

  // What the user shares with the featured person. 격국 is left out: its
  // name must never reach the output.
  const sharedText = sharedSajuPhrase(user, featured);

  const industry = featured.industry ?? '사업';
  const bioLine = featured.bioKo ?? featured.bio ?? '';
  const nationality = featured.nationality ?? '';

  // 국적 한국어 매핑 (주요 국가)
  const COUNTRY_KO: Record<string, string> = {
    US: '미국', KR: '한국', JP: '일본', CN: '중국', IN: '인도', FR: '프랑스',
    DE: '독일', GB: '영국', IT: '이탈리아', ES: '스페인', BR: '브라질',
    CA: '캐나다', AU: '호주', RU: '러시아', MX: '멕시코', SE: '스웨덴',
    CH: '스위스', HK: '홍콩', SG: '싱가포르', TW: '대만', TH: '태국',
    ID: '인도네시아', MY: '말레이시아', PH: '필리핀', VN: '베트남',
    IL: '이스라엘', SA: '사우디', AE: 'UAE', TR: '터키', NG: '나이지리아',
    ZA: '남아공', EG: '이집트', CO: '콜롬비아', CL: '칠레', AR: '아르헨티나',
    DK: '덴마크', NO: '노르웨이', FI: '핀란드', NL: '네덜란드', BE: '벨기에',
    AT: '오스트리아', PL: '폴란드', CZ: '체코', IE: '아일랜드', PT: '포르투갈',
    GR: '그리스', NZ: '뉴질랜드',
  };
  const countryKo = COUNTRY_KO[nationality] ?? nationality;

  // v1 bio 데이터 추출
  let careerBlock = '';
  let childhoodBlock = '';
  let knownForBlock = '';
  if (v1Bio) {
    if (v1Bio.childhood) {
      const ko = (a?: string, b?: string) => a || b || '';
      const earlyLife = ko(v1Bio.childhood.earlyLifeKo, v1Bio.childhood.earlyLife);
      const family = ko(v1Bio.childhood.familyBackgroundKo, v1Bio.childhood.familyBackground);
      if (earlyLife || family) {
        childhoodBlock = `\n## ${featuredName}의 성장 배경\n${family}\n${earlyLife}`;
      }
    }
    if (v1Bio.careerTimeline && v1Bio.careerTimeline.length > 0) {
      const events = v1Bio.careerTimeline
        .slice(0, 5)
        .map((e: { year: number; eventKo?: string; event?: string }) =>
          `- ${e.year}년: ${e.eventKo || e.event || ''}`
        )
        .join('\n');
      careerBlock = `\n## ${featuredName}의 커리어\n${events}`;
    }
    if (v1Bio.personalTraits) {
      const kf = v1Bio.personalTraits.knownForKo || v1Bio.personalTraits.knownFor || '';
      if (kf) knownForBlock = `\n## ${featuredName}의 특징\n${kf}`;
    }
    if (v1Bio.failures && v1Bio.failures.length > 0) {
      const ko = (a?: string, b?: string) => a || b || '';
      const failLines = v1Bio.failures
        .slice(0, 2)
        .map((f: { year?: number; descriptionKo?: string; description?: string; failureKo?: string; failure?: string; lessonKo?: string; lesson?: string }) => {
          const desc = ko(f.descriptionKo, f.description) || ko(f.failureKo, f.failure);
          const lesson = ko(f.lessonKo, f.lesson);
          return `- ${f.year ? f.year + '년: ' : ''}${desc}${lesson ? '\n  → ' + lesson : ''}`;
        })
        .join('\n');
      if (failLines) careerBlock += `\n\n## ${featuredName}의 실패와 역경\n${failLines}`;
    }
  }

  return `당신은 40년 경력의 한국 사주명리학 대가입니다.

# 매칭된 부자: ${featuredName}
- 순자산: ${netWorthKr}
- 산업: ${industry}
- 국적: ${countryKo}
${bioLine ? `- 소개: ${bioLine}` : ''}
- 일주: ${featured.ilju} / 월지: ${featured.wolji} / 격국: ${featured.gyeokguk}
${childhoodBlock}${careerBlock}${knownForBlock}

## ${featuredName}의 사주 해석
${featuredContext}

# 작성 지침

아래 내용을 하나의 짧은 문단(3~5문장)으로 써요. 마크다운 헤딩 없이 평문으로.

### 내용 구성

문장 1 (앞부분과 순자산은 그대로 복사): ${sharedText} ${countryKo}의 ${withTopic(featuredName)} [위 커리어·성장 배경 데이터로 어떤 사업을 어떻게 시작했는지 구체적으로]로 ${netWorthKr}을 모았어요.
→ 커리어 타임라인의 핵심 사건 1~2개를 자연스럽게 엮어 한 문장으로 써요. "에너지 분야에서 성공" 같은 추상적인 말 대신 "기계공학을 전공한 뒤 취직하지 않고 바로 체결부품 사업을 시작했고, 이후 태양광으로 넓혀" 같은 구체적인 이야기로 써요.

→ 문장 1에는 순자산 "${netWorthKr}"을 꼭 넣어요.

문장 2~3: 커리어에서 가장 인상적인 사건이나 전환점 1~2개를 일어난 순서대로 짧게 써요. 위 커리어 타임라인 데이터에서 고르고, 문장 1에 쓴 사건은 다시 쓰지 않아요.

문장 4~5 (선택): "실패와 역경" 데이터가 있으면 써요. 어떤 어려움이 있었고 어떻게 넘어섰는지를 데이터 내용 그대로, 말투만 자연스럽게 고쳐요. 데이터에 없는 내용은 지어내지 않아요.

### 회사·브랜드 설명 규칙
- 한국인에게 낯선 회사·브랜드가 처음 나오면 괄호로 한 줄 설명을 붙여요. 두 번째부터는 생략해요.
- 설명은 무엇을 하는 회사인지 한 줄만. 매출이나 순위 같은 숫자는 넣지 않아요.
- 예시:
  - "JBS(세계 최대 육류 가공업체)를 세계적인 기업으로 키웠어요"
  - "Digicel(카리브해 최대 이동통신사)을 세웠어요"
  - "Beyond Meat(미국 식물성 대체육 브랜드)에 일찍 투자했어요"
- 삼성·현대·LG·구글·애플·아마존·페이스북·테슬라처럼 한국에서 이미 유명한 이름은 설명하지 않아요.
- 브랜드인지 회사인지 애매하면 "Zara(스페인 SPA 브랜드)"처럼 짧게 정리해요.

### 절대 금지
- 마크다운 헤딩(##)은 쓰지 않아요.
- 사주 풀이를 되풀이하지 않아요. 일주 설명은 위 "사주 풀이"에서 이미 했어요.
- 격국 이름은 절대 쓰지 않아요: "정관격", "편재격", "상관격", "식신격", "정인격", "편인격", "건록격", "양인격", "격국" 등. 뜻을 쉬운 말로만 풀어요.
- "재물 감각과 도전 정신은 공통점이에요"처럼 공통점을 짚는 문장은 쓰지 않아요. 부자의 사업 이야기만 써요.
- "만들어내요" 구문, "하여금", "~인 만큼 ~해요" 같은 번역투는 쓰지 않아요.
- "~을 추구하며"처럼 절을 끝없이 이어 붙이지 않아요.
- 순자산은 반드시 "${netWorthKr}" 그대로. 바꾸지 않아요.
- 영어 단어는 쓰지 않아요. 회사명·제품명 같은 고유명사만 예외예요. "Technology 분야", "Real estate로" 대신 "기술 분야", "부동산으로".
- "capturable하게", "scalable한"처럼 영어 단어에 한국어 어미를 붙이지 않아요.
- 러시아어, 일본어, 한자 같은 다른 문자는 출력하지 않아요. 한국어와 영어 고유명사만 써요.
- "null"은 출력하지 않아요.

${KOREAN_STYLE_RULES}`;
}

// ─── Route handler ───

async function loadV2Bio(personId: string): Promise<DeepBioV2 | null> {
  try {
    const raw = await fs.readFile(deepBioV2Path(personId), 'utf8');
    return JSON.parse(raw) as DeepBioV2;
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadV1Bio(personId: string): Promise<any | null> {
  try {
    const raw = await fs.readFile(deepBioV1Path(personId), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ip = getIp(req);
  if (!process.env.OPENAI_API_KEY) {
    return new Response('OPENAI_API_KEY not configured', { status: 500 });
  }

  let body: DeepSummaryInput;
  try {
    body = (await req.json()) as DeepSummaryInput;
  } catch {
    return new Response('Invalid JSON body', { status: 400 });
  }

  if (!body?.user?.ilju || !body?.featured?.id) {
    return new Response('Missing user or featured', { status: 400 });
  }

  // Heavy (v2) path needs user's birthday + gender for 대운 calculation.
  // Without them, fall back to the light path even when a v2 bio exists.
  const canUseHeavy = Boolean(body.user.birthday && body.user.gender);
  const bio = canUseHeavy ? await loadV2Bio(body.featured.id) : null;
  const v1Bio = !bio ? await loadV1Bio(body.featured.id) : null;

  // maxRetries: 0 — see saju-summary route for rationale (avoid 3× call
  // amplification during OpenAI rate-limit incidents).
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });

  let prompt: string;
  try {
    prompt = bio
      ? buildPrompt(body.user, body.featured, bio)
      : buildLightPrompt(body.user, body.featured, v1Bio);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'prompt build failed';
    console.error('[saju-deep-summary] buildPrompt threw:', msg);
    return new Response('Could not build prompt from input', { status: 400 });
  }
  const maxTokens = bio ? 1200 : 1000;

  // Cache on the fully-built prompt rather than the raw request body: the
  // prompt is the only thing that actually determines the output, and it
  // already folds in the bio/heavy-vs-light branch above. Two requests whose
  // bodies differ in a field the prompt ignores will (correctly) share a hit.
  const key = cacheKey('deep-summary', { prompt, maxTokens });
  const cached = await getCached(key);
  if (cached) {
    return cachedStreamResponse(cached);
  }

  // Rate limit deliberately sits AFTER the cache lookup: it exists to cap
  // paid OpenAI calls, and a cache hit costs nothing. Checking it earlier
  // would 429 a legitimate user re-reading an already-generated result.
  // Everything above this point is local work (file reads + string building).
  //
  // 3/min per IP — the old 10/min permitted 600 paid calls per hour from a
  // single address. A real user generates one reading; 3 allows for retries.
  const { allowed } = await rateLimit('saju-deep-summary', ip, 3, 60);
  if (!allowed) {
    return new Response('Too many requests — please wait a moment', { status: 429 });
  }

  // Open the OpenAI stream before returning the Response so we can surface
  // 429/4xx as real HTTP statuses instead of empty broken streams.
  const upstreamAbort = new AbortController();
  req.signal.addEventListener('abort', () => upstreamAbort.abort());

  let stream;
  try {
    stream = await client.chat.completions.create(
      {
        model: 'gpt-4o-mini',
        max_tokens: maxTokens,
        // Lower temp keeps the model on-script and stops the mid-token
        // language drift we saw with default 1.0 (e.g. "возможность"
        // appearing in Korean output).
        temperature: 0.5,
        stream: true,
        messages: [
          {
            role: 'system',
            content: 'You are a Korean saju expert. Output ONLY in Korean. Never use Russian, Japanese, Chinese, or any other non-Korean script. The only exception is well-known company/product names in English (e.g. Tesla, Amazon, Google). All other content must be in natural Korean.',
          },
          { role: 'user', content: prompt },
        ],
      },
      { signal: upstreamAbort.signal },
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) return new Response(null, { status: 499 });
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 502;
    const msg = err instanceof Error ? err.message : 'upstream error';
    console.error(`[saju-deep-summary] openai create failed (${status}):`, msg);
    return new Response(status === 429 ? 'Rate limited' : 'Upstream error', { status });
  }

  const encoder = new TextEncoder();
  let closed = false;

  // Accumulate the generation so a fully-completed stream can be cached.
  // Only written on clean completion — a client that disconnects mid-read
  // (cancel()) leaves this partial, and caching a truncated reading would
  // serve that fragment to everyone afterwards.
  let accumulated = '';

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          if (closed) break;
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            accumulated += delta;
            controller.enqueue(encoder.encode(delta));
          }
        }
        const completed = !closed;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
        // Cache only a stream that ran to completion. Awaited so the write
        // can't be cut short when the serverless function freezes on return.
        if (completed) {
          await setCached(key, accumulated);
        }
      } catch (err) {
        const isAbort =
          (err instanceof Error && err.name === 'AbortError') || closed;
        if (!isAbort) {
          const msg = err instanceof Error ? err.message : 'stream error';
          console.error('[saju-deep-summary] mid-stream failed:', msg);
        }
        if (!closed) {
          try {
            controller.error(err);
          } catch {
            // already torn down
          }
          closed = true;
        }
      }
    },
    cancel() {
      closed = true;
      upstreamAbort.abort();
    },
  });

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}
