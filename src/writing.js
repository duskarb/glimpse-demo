// 작품 코드(handwriting.PairedFont, glimpse_axidraw.Canvas)의 글자 놓기를 그대로 옮긴 것.
// 단위 mm, 원점은 종이 왼쪽 위, y는 아래쪽.

export const PAPER = { w: 420, h: 297 }; // A3 가로
const MARGIN = 20;
const HOME = [10, 10];
const OPENING_SIZE_RATIO = 0.85;
const OPENING_BOTTOM = 12;

// 펜 속도. 실행 기록(글씨 8mm, 속도 25)에서 한글 한 글자에 약 1.1초 걸린 것에 맞췄다.
const DOWN = 60; // mm/s
const UP = 100;
const LIFT = 0.16; // 한 획마다 펜을 내리고 드는 시간, s

export class PenFont {
  constructor({ glyphs, hangulSpace, latinSpace }) {
    this.glyphs = glyphs;
    this.hangulSpace = hangulSpace / 100;
    this.latinSpace = latinSpace / 100;
  }
  clean(text) {
    const flat = text.normalize('NFC').split(/\s+/).filter(Boolean).join(' ');
    return [...flat].filter((c) => c === ' ' || this.glyphs[c]).join('').trim();
  }
  // 모델의 답을 펜으로 쓸 글로: 꾸밈 기호와 새어 나온 태그를 지우고, 이 글꼴에 없는 기호는 가까운 글자로 바꾼다.
  // 그냥 빼면 'Yes—the'가 'Yesthe'로 붙는다.
  plain(text) {
    const near = { '—': ' - ', '–': '-', '−': '-', '‐': '-', '‑': '-', '…': '...', '·': ', ', '→': ' - ', '「': '“', '」': '”', '『': '“', '』': '”' };
    const bare = text.normalize('NFC').replace(/\*\*|__|`/g, '').replace(/<\/?[a-z][a-z_-]*>/gi, '');
    return this.clean([...bare].map((c) => (this.glyphs[c] ? c : near[c] ?? c)).join(''));
  }
  advance(c, previous) {
    if (c === ' ') return previous && previous > ' ' && previous < '\x7f' ? this.latinSpace : this.hangulSpace;
    return this.glyphs[c][0] / 100;
  }
  width(text) {
    let total = 0, previous = null;
    for (const c of text) {
      total += this.advance(c, previous);
      if (c !== ' ') previous = c;
    }
    return total;
  }
  wrap(text, width) {
    const lines = [];
    let current = '';
    for (const word of text.split(' ').filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word;
      if (this.width(candidate) <= width) { current = candidate; continue; }
      if (current) lines.push(current);
      current = '';
      for (const c of word) {
        if (current && this.width(current + c) > width) { lines.push(current); current = ''; }
        current += c;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  // 획 목록: { char: 문장 안 몇 번째 글자인지, pts: [x, y, x, y, …] }
  strokes(lines, lineHeight) {
    const out = [];
    let char = 0;
    lines.forEach((line, row) => {
      let x = 0, previous = null;
      for (const c of line) {
        if (c !== ' ') {
          for (const s of this.glyphs[c].slice(1)) {
            out.push({ char, pts: s.map((v, i) => v / 100 + (i % 2 ? row * lineHeight : x)) });
          }
        }
        x += this.advance(c, previous);
        if (c !== ' ') previous = c;
        char++;
      }
      char++; // 줄이 바뀌는 자리의 띄어쓰기
    });
    return out;
  }
}

function bounds(strokes) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { pts } of strokes) {
    for (let i = 0; i < pts.length; i += 2) {
      b[0] = Math.min(b[0], pts[i]); b[1] = Math.min(b[1], pts[i + 1]);
      b[2] = Math.max(b[2], pts[i]); b[3] = Math.max(b[3], pts[i + 1]);
    }
  }
  return b;
}

const place = (strokes, dx, dy, k) =>
  strokes.map(({ char, pts }) => ({ char, pts: pts.map((v, i) => v * k + (i % 2 ? dy : dx)) }));

export function quoteOpening(text) {
  const pairs = ['「」', '“”', '""', "''", '『』'];
  if (text.length > 1 && pairs.some(([a, b]) => text.startsWith(a) && text.endsWith(b))) return text;
  const [a, b] = /[가-힣ㄱ-ㆎ]/.test(text) ? '「」' : '“”';
  return a + text + b;
}

class Sheet {
  constructor(fontSize, random) {
    this.lineHeight = (10.5 * fontSize) / 6.5;
    this.random = random;
  }
  uniform(a, b) { return a + (b - a) * this.random(); }

  // 첫 문장: 종이 맨 아래 가운데
  caption(text, font) {
    const lineHeight = this.lineHeight * OPENING_SIZE_RATIO;
    const inner = PAPER.w - 2 * MARGIN;
    const lines = font.wrap(text, inner);
    let from = 0;
    const rows = lines.map((line, i) => {
      const row = font.strokes([line], 0).map(({ char, pts }) => ({
        char: char + from, pts: pts.map((v, j) => (j % 2 ? v + i * lineHeight : v)),
      }));
      from += [...line].length + 1;
      return row;
    });
    const [, y0, , y1] = bounds(rows.flat());
    const k = Math.min(1, (PAPER.h - 2 * MARGIN) / 3 / (y1 - y0));
    const top = PAPER.h - OPENING_BOTTOM - (y1 - y0) * k;
    return rows.flatMap((row) => {
      if (!row.length) return [];
      const [x0, , x1] = bounds(row);
      return place(row, (PAPER.w - (x1 - x0) * k) / 2 - x0 * k, top - y0 * k, k);
    });
  }

  // 대답: 이미 쓴 글과 상관없이 여백 안 아무 데나. 줄 길이도 무작위라 빈자리가 있어도 겹쳐 쓴다.
  layout(text, font) {
    const lines = font.wrap(text, this.uniform(PAPER.w / 2 - MARGIN, PAPER.w - 2 * MARGIN));
    const strokes = font.strokes(lines, this.lineHeight);
    const [x0, y0, x1, y1] = bounds(strokes);
    const k = Math.min(1, (PAPER.w - 2 * MARGIN) / (x1 - x0), (PAPER.h - 2 * MARGIN) / (y1 - y0));
    const x = this.uniform(MARGIN, PAPER.w - MARGIN - (x1 - x0) * k);
    const y = this.uniform(MARGIN, PAPER.h - MARGIN - (y1 - y0) * k);
    return place(strokes, x - x0 * k, y - y0 * k, k);
  }
}

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 한 장의 종이에 일어날 일을 처음부터 끝까지 미리 계산한다. 그래서 어느 시각으로든 바로 갈 수 있다.
 * entries: [{ kind: 'opening' | 'A' | 'B', text, wait }]
 */
export class Score {
  constructor(entries, fonts, fontSize, seed) {
    const sheet = new Sheet(fontSize, mulberry(seed));
    const ends = [], t0 = [], t1 = [], chars = [];
    let t = 0.4, x = HOME[0], y = HOME[1];
    this.entries = entries.map((entry) => {
      const font = fonts[entry.kind];
      const strokes = entry.kind === 'opening'
        ? sheet.caption(quoteOpening(entry.text), font) : sheet.layout(entry.text, font);
      const first = ends.length / 4;
      // 한 문장을 쓰면 Home으로 돌아가 다음 답을 기다린다
      const back = Math.hypot(x - HOME[0], y - HOME[1]) / UP;
      const leave = t;
      const ready = t + back + (entry.wait || 0);
      t = ready;
      [x, y] = HOME;
      const begin = t;
      for (const { char, pts } of strokes) {
        t += Math.hypot(pts[0] - x, pts[1] - y) / UP + LIFT;
        for (let i = 0; i + 3 < pts.length; i += 2) {
          const length = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
          ends.push(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
          t0.push(t);
          t += length / DOWN;
          t1.push(t);
          chars.push(char);
        }
        x = pts[pts.length - 2]; y = pts[pts.length - 1];
      }
      return { ...entry, first, last: ends.length / 4, leave, back, ready, begin, end: t };
    });
    this.duration = t;
    this.segments = new Float32Array(ends);
    this.t0 = Float64Array.from(t0);
    this.t1 = Float64Array.from(t1);
    this.chars = Uint16Array.from(chars);
    this.count = t0.length;
  }

  // 시각 t의 상태: 다 쓴 선분 수, 쓰는 중인 선분의 비율, 펜 위치, 펜이 내려왔는지, 문장 번호, 글자 번호
  at(t) {
    let lo = 0, hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.t1[mid] <= t) lo = mid + 1; else hi = mid;
    }
    const s = this.segments, i = lo;
    let e = 0, top = this.entries.length - 1;
    while (e < top) {
      const mid = (e + top + 1) >> 1;
      if (this.entries[mid].begin <= t) e = mid; else top = mid - 1;
    }
    const started = t >= this.entries[0].begin;
    const char = i > this.entries[e].first ? this.chars[Math.min(i, this.entries[e].last - 1)] : -1;
    const state = { done: i, part: 0, x: HOME[0], y: HOME[1], down: false, entry: started ? e : -1, char, over: false };
    if (i >= this.count) {
      [state.x, state.y] = [s[s.length - 2], s[s.length - 1]];
      state.over = true;
      return state;
    }
    const [ax, ay, bx, by] = s.subarray(i * 4, i * 4 + 4);
    if (t >= this.t0[i]) {
      const f = (t - this.t0[i]) / Math.max(this.t1[i] - this.t0[i], 1e-6);
      return Object.assign(state, { part: f, down: true, x: ax + (bx - ax) * f, y: ay + (by - ay) * f });
    }
    // 펜을 들고 움직이는 중
    let px = i ? s[i * 4 - 2] : HOME[0], py = i ? s[i * 4 - 1] : HOME[1];
    let from = i ? this.t1[i - 1] : 0, to = this.t0[i];
    const next = this.entries.find((n) => n.first === i);
    if (next) {
      if (t < next.leave + next.back) { [from, to] = [next.leave, next.leave + next.back]; return travel(state, px, py, ...HOME, t, from, to); }
      if (t < next.ready) return state;
      [px, py] = HOME; from = next.ready;
    }
    return travel(state, px, py, ax, ay, t, from, to);
  }
}

function travel(state, ax, ay, bx, by, t, from, to) {
  let f = Math.min(1, Math.max(0, (t - from) / Math.max(to - from, 1e-6)));
  f = f * f * (3 - 2 * f);
  state.x = ax + (bx - ax) * f;
  state.y = ay + (by - ay) * f;
  return state;
}
