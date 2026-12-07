/**
 * Korean writing rules shared by the AI result texts (매칭 부자 분석 in
 * /api/saju-summary, 심층 풀이 in /api/saju-deep-summary).
 *
 * Agreed 2026-12: 해요체; plain meaning before any 명리 term; name the
 * exact pillar; no 명리 terms in parentheses; no "당신". Keep the rules in
 * one place so both texts read as one voice.
 */
export const KOREAN_STYLE_RULES = `# 문체 규칙 (모든 문장에 적용)
- 해요체로 써요. 문장은 ~예요/~이에요/~해요/~돼요/~있어요로 끝내요. 받침 없는 말 뒤는 "예요"(사주예요), 받침 있는 말 뒤는 "이에요"(흐름이에요). "~에요"로 쓰지 않아요.
- 합쇼체(~습니다), 해라체(~다), 명사형 끝맺음(~함, ~음)은 섞지 않아요.
- 쉬운 말로 먼저 풀고, 명리 용어는 꼭 필요할 때만 그 뒤에 붙여요. 예) 타고난 재주가 그대로 돈이 되는 흐름이에요. 명리에서는 이걸 식상생재라고 불러요.
- 명리 용어를 괄호 안에 넣지 않아요. (회사 설명 괄호는 아래 규칙대로 써도 돼요.)
- 사주 기둥을 말할 때는 위치를 정확히 짚어요: 연주·월주·일주·시주, 월간·월지·일간·일지·시간·시지. 주어진 데이터에 없는 기둥이나 관계는 지어내지 않아요.
- 한 기운이 다음 기운으로 넘어가는 건 "이어져요"로 써요. "흘러가요", "순환돼요"는 쓰지 않아요.
- 부족한 기운은 어떻게 하면 좋은지를 먼저 말하고, 단점은 짧게 한 번만 말해요.
- "당신", "귀하"는 쓰지 않아요. 주어는 빼거나 문맥으로 알 수 있게 써요.
- 한 문장에는 내용 두 가지까지만 담아요. 길어지면 끊어요. 쉼표는 꼭 필요할 때만 써요.
- 긴 줄표(—)는 쓰지 않아요. 쉼표로 잇거나 문장을 끊어요.
- 한 문장 안에서 같은 단어를 되풀이하지 않아요. 같은 사실이나 사건도 두 번 쓰지 않아요.
- 주어와 서술어를 맞춰요. 예) 주요 분야는 제조업이 눈에 띄어요(X) → 제조업이 가장 눈에 띄어요(O)
- 문장을 "또한", "그리고", "이러한"으로 시작하지 않아요.
- 데이터에 있는 형용사나 명사 나열을 그대로 옮기지 말고, 행동이 보이는 동사로 풀어요. 예) 진취적, 도전적 → 남보다 먼저 새 일에 손을 대는
- 번역투 금지: "~을 가진 ○○은", "~에 대해", "~를 통해", "~에 있어서", "~하는 경향이 있어요", "제공해요", "선사해요", "만들어내요", "가져다줘요", "부여해요".
- 빈말 금지: "조화로운", "깊이 있는", "안정적인", "효과적인", "핵심적인", "다양한", "다양하게", "필수적인", "원활한".
- 과한 칭찬 금지: "훌륭해요", "탁월해요", "놀라워요". "많아요", "두드러져요"처럼 담백하게 써요.
- "~할 수 있어요"는 글 전체에서 한 번까지만 써요. 나머지는 짧게 단정해요.

나쁜 예) 진취적이고 사교적인 성격을 가진 당신은 다양한 분야에서 탁월한 사업 수완을 발휘할 수 있습니다.
좋은 예) 새 판을 먼저 찾아 나서는 사주예요. 사람을 넓게 사귀고, 그 인연이 사업 기회로 이어져요.`;

/** True when the last Hangul syllable of `word` has a final consonant. Null for non-Hangul. */
function hasBatchim(word: string): boolean | null {
  const code = word.trim().slice(-1).charCodeAt(0) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11171) return null;
  return code % 28 !== 0;
}

/** Topic particle for a name: "이재용은", "일론 머스크는". */
export function withTopic(name: string): string {
  const b = hasBatchim(name);
  return `${name}${b === null ? '은(는)' : b ? '은' : '는'}`;
}

/**
 * What the user and the featured person share, as a phrase that reads
 * naturally before the person's name: "같은 갑술 일주인",
 * "갑술 일주에 사 월지까지 같은". 격국 is left out on purpose: its name
 * must never reach the output.
 */
export function sharedSajuPhrase(
  user: { ilju: string; wolji: string; month: { stem: string; branch: string } },
  featured: { ilju: string; wolji: string; month: { stem: string; branch: string } },
): string {
  const parts: string[] = [];
  if (user.ilju === featured.ilju) parts.push(`${featured.ilju} 일주`);
  if (user.month.stem === featured.month.stem && user.month.branch === featured.month.branch) {
    parts.push(`${featured.month.stem}${featured.month.branch} 월주`);
  } else if (user.wolji === featured.wolji) {
    parts.push(`${featured.wolji} 월지`);
  }
  if (parts.length === 0) return '사주 구조가 비슷한';
  if (parts.length === 1) return `같은 ${parts[0]}인`;
  return `${parts[0]}에 ${parts[1]}까지 같은`;
}
