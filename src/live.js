// 실시간 대화. 서버 함수(api/reply.js)에 한 문장씩 부탁한다. 펜이 쓰는 동안 다음 답을 하나만 미리 받아 둔다.
const TIMEOUT = 55_000;

// config.json의 api가 비었거나 함수가 준비되지 않았으면 null. 그러면 저장된 대화만 쓴다.
export async function findLive(api) {
  if (!api) return null;
  try {
    const response = await fetch(api, { signal: AbortSignal.timeout(8000) });
    const about = response.ok && await response.json();
    return about?.live ? { api, ...about } : null;
  } catch {
    return null;
  }
}

export class Conversation {
  constructor({ api, replies }, opening, total) {
    Object.assign(this, { api, opening, limit: Math.min(replies, total), replies: [], seal: '', over: false, failed: false, asking: false });
    this.abort = new AbortController();
  }
  get next() { return this.replies.length % 2 ? 'B' : 'A'; }

  // 다음 답 하나. 끝났거나 실패하면 null
  async ask() {
    if (this.over || this.asking) return null;
    this.asking = true;
    try {
      const { speaker, reply, seal } = await this.request();
      if (this.over) return null;
      this.replies.push(reply);
      this.seal = seal;
      if (this.replies.length >= this.limit) this.over = true;
      return { kind: speaker, text: reply };
    } catch {
      if (!this.over) this.over = this.failed = true;
      return null;
    } finally {
      this.asking = false;
    }
  }

  async request(again = true) {
    const response = await fetch(this.api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opening: this.opening, replies: this.replies, seal: this.seal }),
      signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(TIMEOUT)]),
    });
    if (response.status === 502 && again) return this.request(false);
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  stop() {
    this.over = true;
    this.abort.abort();
  }
}
