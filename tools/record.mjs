// 첫 화면의 문장마다 한 프롬프트로 이어지는 긴 대화를 미리 만들어 public/long.json에 저장한다. 돈이 드는 API 호출이다.
//
//   OPENROUTER_API_KEY=… npm run record                      첫 화면의 문장 모두
//   OPENROUTER_API_KEY=… npm run record -- "다른 첫 문장"       고른 문장만
//
// 문장마다 config.json의 replies번 부른다. 한 답을 받을 때마다 저장하므로, 멈췄다 다시 실행하면 이어서 한다.
import { readFile, writeFile } from 'node:fs/promises';
import { models, messagesFor, speak } from '../api/reply.js';
import { PenFont } from '../src/writing.js';

const file = (name) => new URL(`../public/${name}`, import.meta.url);
const json = async (name) => JSON.parse(await readFile(file(name), 'utf8'));

const key = (process.env.OPENROUTER_API_KEY || '').trim();
if (!key) {
  console.error('OPENROUTER_API_KEY가 없습니다.');
  process.exit(1);
}
const { replies: total, suggested } = await json('config.json');
const data = await json('data.json');
const long = await json('long.json');
const voices = { A: await json('font-A.json'), B: await json('font-B.json') };
const fonts = { A: new PenFont(voices.A), B: new PenFont(voices.B) };
const openings = process.argv.length > 2 ? process.argv.slice(2) : suggested.map((i) => data.sessions[i].opening);

// 잠깐의 오류(시간 초과, 빈 답, 5xx)는 네 번까지 다시 부른다
async function ask(session, speaker) {
  const messages = messagesFor(speaker, session.opening, session.turns.map((t) => t[1]));
  for (let attempt = 1; ; attempt++) {
    try {
      const text = fonts[speaker].plain(await speak(key, session.models[speaker === 'A' ? 0 : 1], messages));
      if (text) return text;
      throw new Error('empty reply');
    } catch (error) {
      if (attempt < 4 && !/ 40\d$/.test(error.message)) {
        console.log(`  ${error.message}: 다시 부릅니다 (${attempt}/3)`);
        await new Promise((done) => setTimeout(done, attempt * 5000));
        continue;
      }
      const why = { 401: '키가 맞지 않습니다.', 402: '키의 사용 한도나 잔액이 다 됐습니다.', 403: '이 키로는 이 모델을 쓸 수 없습니다.' }[error.message.slice(-3)] ?? '';
      console.error(`\n멈췄습니다: ${error.message}. ${why}\n받은 답은 저장돼 있습니다. 같은 명령을 다시 실행하면 이어서 합니다.`);
      process.exit(1);
    }
  }
}

for (const opening of openings) {
  console.log(`\n${opening}`);
  let session = long.sessions.find((s) => s.opening === opening);
  if (!session) {
    const { A, B } = models();
    session = { lang: /[가-힣]/.test(opening) ? 'ko' : 'en', opening, date: new Date().toISOString().slice(0, 10), models: [A, B], turns: [] };
    long.sessions.push(session);
  }
  while (session.turns.length < total) {
    const speaker = session.turns.length % 2 ? 'B' : 'A';
    const began = Date.now();
    const text = await ask(session, speaker);
    for (const c of text) if (c !== ' ') long.fonts[speaker][c] = voices[speaker].glyphs[c];
    session.turns.push([speaker, text, Math.round((Date.now() - began) / 100) / 10]);
    await writeFile(file('long.json'), JSON.stringify(long));
    console.log(`${session.turns.length}/${total} ${speaker}  ${text}`);
  }
}
console.log(`\n끝났습니다. ${openings.length}개의 첫 문장에 답변 ${total}개씩 있습니다.`);
