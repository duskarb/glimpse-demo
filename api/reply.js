// 실시간 답변 한 문장을 받아 오는 서버 함수(Vercel Functions). OpenRouter 키는 여기, 환경 변수에서만 읽는다.
//
//   GET  /api/reply                                → { live, models, replies }
//   POST /api/reply  { opening, replies, seal }    → { speaker, reply, seal }
//
// 모델, 시스템 문장, 대화 전달 방식은 작품 코드(glimpse/code/Glimpse.py)와 같다. 브라우저는 고를 수 없다.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const config = { maxDuration: 60 };

const SYSTEM = 'Reply in one sentence.';
const CONTEXT_WINDOW = 10;
const MAX_TOKENS = 2000; // 추론하는 모델은 생각에도 토큰을 쓴다
const UPSTREAM_TIMEOUT = 50_000;
const OPENING_MAX = 200; // 입력창의 maxlength와 같다
const BODY_MAX = 200_000;

// 호출 제한. 함수 인스턴스마다 따로 세는 어림값이라, 확실한 상한은 OpenRouter 키의 사용 한도로 건다.
const PER_VISITOR = { calls: 120, window: 60 * 60_000 }; // 긴 대화 두 번쯤
const EVERYONE = { calls: 400, window: 60 * 60_000 };

const env = (name, fallback = '') => (process.env[name] || fallback).trim();
const replyLimit = () => Number(env('REPLIES', '60')); // 한 대화의 답변 수. 이 수에 닿으면 끝난다
export const models = () => ({
  A: env('MODEL_A', 'anthropic/claude-sonnet-5.5'),
  B: env('MODEL_B', 'openai/gpt-6.2-sol'),
});

export function GET(request) {
  return answer(request, 200, { live: Boolean(env('OPENROUTER_API_KEY')), models: models(), replies: replyLimit() });
}

export function OPTIONS(request) {
  return answer(request, allowed(request) ? 204 : 403);
}

export async function POST(request) {
  if (!allowed(request)) return answer(request, 403, { error: 'origin' });
  const key = env('OPENROUTER_API_KEY');
  if (!key) return answer(request, 503, { error: 'no key' });

  const said = await read(request);
  if (!said) return answer(request, 400, { error: 'bad request' });
  const { opening, replies, seal } = said;
  // 지금까지의 대화는 이 함수가 만든 것이어야 한다. 아니면 누구나 아무 글이나 넣어 모델을 쓸 수 있다.
  if (replies.length && !sealed(key, opening, replies, seal)) return answer(request, 400, { error: 'bad seal' });
  if (replies.length >= replyLimit()) return answer(request, 409, { error: 'over' });

  const visitor = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '?';
  if (!take(`v ${visitor}`, PER_VISITOR) || !take('everyone', EVERYONE)) return answer(request, 429, { error: 'busy' });

  const speaker = replies.length % 2 ? 'B' : 'A';
  try {
    const reply = await speak(key, models()[speaker], messagesFor(speaker, opening, replies));
    return answer(request, 200, { speaker, reply, seal: sign(key, opening, [...replies, reply]) });
  } catch (error) {
    console.error('reply failed:', speaker, error.message); // 키와 대화 내용은 남기지 않는다
    return answer(request, 502, { error: 'no reply' });
  }
}

// ---------- 모델 ----------

export async function speak(key, model, messages) {
  let response;
  try {
    response = await fetch(`${env('OPENROUTER_URL', 'https://openrouter.ai/api/v1')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: SYSTEM }, ...messages], max_tokens: MAX_TOKENS }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? 'timeout' : 'unreachable');
  }
  if (!response.ok) throw new Error(`OpenRouter ${response.status}`);
  const data = await response.json().catch(() => null);
  const reply = stripSpeaker(String(data?.choices?.[0]?.message?.content ?? '').trim());
  if (!reply) throw new Error('empty reply');
  return reply;
}

// Glimpse.py의 build_messages: 말하는 쪽의 지난 답은 assistant, 관객 문장과 상대의 답은 user. 화자 이름은 없다.
export function messagesFor(speaker, opening, replies) {
  const history = [['H', opening], ...replies.map((text, i) => [i % 2 ? 'B' : 'A', text])];
  const messages = [];
  for (const [who, text] of history.slice(-CONTEXT_WINDOW)) {
    const role = who === speaker ? 'assistant' : 'user';
    const last = messages.at(-1);
    if (last?.role === role) last.content += `\n\n${text}`;
    else messages.push({ role, content: text });
  }
  while (messages[0]?.role === 'assistant') messages.shift();
  return messages;
}

// Glimpse.py의 strip_speaker: 답 앞의 'A:', '**B:**', 'Assistant:' 같은 화자 표기를 지운다
const SPEAKER_PREFIX = /^\s*(?:\*\*|__)?\[?(?:A|B|Human|User|Assistant|AI|화자\s*[AB])\]?(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?\s*/i;
const stripSpeaker = (reply) => reply.replace(SPEAKER_PREFIX, '').trim() || reply;

// ---------- 확인 ----------

async function read(request) {
  try {
    const raw = await request.text();
    if (raw.length > BODY_MAX) return null;
    const { opening, replies = [], seal = '' } = JSON.parse(raw);
    if (typeof opening !== 'string' || !opening.trim() || opening.length > OPENING_MAX) return null;
    if (!Array.isArray(replies) || !replies.every((r) => typeof r === 'string') || typeof seal !== 'string') return null;
    return { opening, replies, seal };
  } catch {
    return null;
  }
}

const sign = (key, opening, replies) =>
  createHmac('sha256', `glimpse ${key}`).update(JSON.stringify([opening, replies])).digest('base64url');

function sealed(key, opening, replies, seal) {
  const a = Buffer.from(sign(key, opening, replies)), b = Buffer.from(seal);
  return a.length === b.length && timingSafeEqual(a, b);
}

const counts = new Map();
function take(name, { calls, window }) {
  const now = Date.now();
  if (counts.size > 5000) for (const [k, c] of counts) if (c.until < now) counts.delete(k);
  let count = counts.get(name);
  if (!count || count.until < now) counts.set(name, (count = { n: 0, until: now + window }));
  return ++count.n <= calls;
}

// 웹과 함수가 다른 주소에 있으면(예: GitHub Pages) ALLOWED_ORIGINS에 웹 주소를 쉼표로 적는다. 같은 주소면 필요 없다.
function allowed(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  if (env('ALLOWED_ORIGINS').split(',').map((o) => o.trim().replace(/\/$/, '')).includes(origin)) return true;
  try {
    return new URL(origin).host === (request.headers.get('x-forwarded-host') || request.headers.get('host'));
  } catch {
    return false;
  }
}

function answer(request, status, body) {
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (allowed(request)) {
    headers['Access-Control-Allow-Origin'] = request.headers.get('origin');
    headers['Access-Control-Allow-Methods'] = 'GET, POST';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return body ? Response.json(body, { status, headers }) : new Response(null, { status, headers });
}
