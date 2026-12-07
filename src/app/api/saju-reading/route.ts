import OpenAI from 'openai';
import type { NextRequest } from 'next/server';
import { rateLimit, getIp } from '@/lib/rateLimit';
import { cacheKey, getCached, setCached, cachedStreamResponse } from '@/lib/aiCache';
import { buildReadingFacts } from '@/lib/saju/readingFacts';
import { KOREAN_STYLE_RULES } from '@/lib/aiKoreanStyle';
import type { CheonGan, JiJi, SajuResult } from '@/lib/saju/types';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * POST /api/saju-reading
 *
 * Streams a short (3–5 sentence) Korean reading of what kind of saju this
 * is, for the first card of the result page. Every flow the model may name
 * is computed in buildReadingFacts; the model only phrases them.
 *
 * Body: { year: {stem, branch}, month: {...}, day: {...}, hour?: {...} | null }
 */

interface PillarIn {
  stem: string;
  branch: string;
}
interface ReadingInput {
  year: PillarIn;
  month: PillarIn;
  day: PillarIn;
  hour?: PillarIn | null;
}

const STEMS = new Set(['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계']);
const BRANCHES = new Set(['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해']);
const valid = (p: PillarIn | null | undefined) =>
  !!p && typeof p.stem === 'string' && typeof p.branch === 'string' && STEMS.has(p.stem) && BRANCHES.has(p.branch);
const toJu = (p: PillarIn) => ({ stem: p.stem as CheonGan, branch: p.branch as JiJi });

// The user shaped this one (1993-04-06 14시, 정사 일주): order and voice only.
const EXAMPLE = `불 기운이 네 개나 있어 에너지가 넘치는 사주예요. 이 에너지가 월지 진토로 이어져 눈에 보이는 결과물이 되고, 진토는 다시 연지 유금으로 이어져요. 타고난 재주가 그대로 돈이 되는 흐름이라, 명리에서는 이걸 상관생재라고 불러요. 다만 나무 기운이 없어서 누가 끌어 주기보다 내 손으로 일어나는 사주예요. 혼자 다 짊어지다 지칠 때가 있으니, 배우고 기댈 곳을 일부러 만들어 두면 좋아요.`;

function buildPrompt(saju: SajuResult['saju']): string {
  return `아래 계산된 사실만 근거로, 이 사람의 사주가 어떤 사주인지 3~5문장으로 풀어 주세요.

${buildReadingFacts(saju)}

# 쓰는 순서
1) 가장 많은 기운을 쉬운 말(나무·불·흙·금·물)과 개수로 시작하고, '느낌'을 자기 말로 붙여요. 예) 흙 기운이 세 개나 있어 끈기 있게 쌓아 가는 사주예요. 개수가 2개 이하면 "~개나"라고 쓰지 않아요.
2) '주요 흐름'을 번호 순서대로 따라가며 2~3문장으로 써요. 각 단계는 기둥 위치와 글자로 짚어요(예: 월지 사화가 일지 술토로 이어져요). 쉬운 뜻을 먼저 쓰고, 콜론 뒤 이름이 있으면 그중 많아야 두 개만 "명리에서는 이걸 ~라고 불러요"로 붙여요. 괄호 안의 설명은 뜻을 잡는 데만 쓰고 그대로 옮기지 않아요. 흐름의 첫 글자가 가장 많은 기운일 때만 "이 기운이"로 1)과 이어요.
3) 없는 기운이 있으면 '방향'을 자기 말로 풀어 쓰고, 단점은 짧게 한 번만, 마지막은 어떻게 하면 좋은지로 끝내요. 없는 기운이 없으면 다섯 기운이 다 있다는 점으로 마무리해요.

# 꼭 지킬 것
- 위 사실에 없는 흐름, 합·충, 기둥, 부족한 기운은 쓰지 않아요. 화살표 방향을 바꾸지 않아요.
- 격국 이름(정관격, 상관격 같은 것)은 쓰지 않아요.
- 괄호 안의 십성 이름(편재, 정관 같은 것)은 출력하지 않아요. 용어는 "명리에서는 이걸 ~라고 불러요"로만 붙여요.
- 시주가 '모름'이면 시주 얘기는 하지 않아요.
- 기운 이름은 나무·불·흙·금·물로만 써요. "쇠"라고 쓰지 않아요(사화, 술토처럼 글자 이름은 그대로).
- "큰 나무", "깊은 물" 같은 비유로 시작하지 않아요.

${KOREAN_STYLE_RULES}

# 문체 예시 (다른 사람의 사주예요. 내용은 베끼지 말고 순서와 말투만 참고해요)
${EXAMPLE}

풀이만 출력해요. 제목, 따옴표, 마크다운 없이 한 문단으로.`;
}

export async function POST(req: NextRequest) {
  if (!process.env.OPENAI_API_KEY) {
    console.error('[saju-reading] OPENAI_API_KEY not configured');
    return new Response('Service temporarily unavailable', { status: 503 });
  }

  let body: ReadingInput;
  try {
    body = (await req.json()) as ReadingInput;
  } catch {
    return new Response('Invalid JSON body', { status: 400 });
  }
  if (!valid(body?.year) || !valid(body?.month) || !valid(body?.day) || (body.hour != null && !valid(body.hour))) {
    return new Response('Invalid pillars', { status: 400 });
  }

  const saju: SajuResult['saju'] = {
    year: toJu(body.year),
    month: toJu(body.month),
    day: toJu(body.day),
    hour: body.hour ? toJu(body.hour) : null,
  };
  const prompt = buildPrompt(saju);

  // Same chart → same prompt → served from cache without a paid call.
  const key = cacheKey('reading', { prompt });
  const cached = await getCached(key);
  if (cached) return cachedStreamResponse(cached);

  const { allowed } = await rateLimit('saju-reading', getIp(req), 6, 60);
  if (!allowed) return new Response('Too many requests — please wait a moment', { status: 429 });

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
  const upstreamAbort = new AbortController();
  req.signal.addEventListener('abort', () => upstreamAbort.abort());

  let stream;
  try {
    stream = await client.chat.completions.create(
      {
        model: 'gpt-4o-mini',
        max_tokens: 600,
        temperature: 0.5,
        stream: true,
        messages: [
          {
            role: 'system',
            content:
              'You are a Korean saju expert. Output ONLY in natural Korean. Never use Russian, Japanese, Chinese, or any other non-Korean script.',
          },
          { role: 'user', content: prompt },
        ],
      },
      { signal: upstreamAbort.signal },
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return new Response(null, { status: 499 });
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 502;
    console.error(`[saju-reading] openai create failed (${status}):`, err instanceof Error ? err.message : err);
    return new Response(status === 429 ? 'Rate limited' : 'Upstream error', { status });
  }

  const encoder = new TextEncoder();
  let closed = false;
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
        if (completed) await setCached(key, accumulated);
      } catch (err) {
        if (!closed) {
          console.error('[saju-reading] mid-stream failed:', err instanceof Error ? err.message : err);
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
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}
