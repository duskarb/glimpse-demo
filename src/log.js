// 오른쪽 대화 로그. 종이와 같은 획을 그대로 화면에 쓴다(글꼴 파일이 아니라 펜 획).
const SCALE = 3.15; // 1mm = 몇 px
const LINE = 8.4; // 줄 간격, mm
const SVG = 'http://www.w3.org/2000/svg';

export class Log {
  constructor(element, fonts) {
    this.element = element;
    this.fonts = fonts;
    this.items = [];
    this.pinned = true; // 맨 아래를 보고 있으면 새 문장을 따라간다
    element.addEventListener('scroll', () => {
      this.pinned = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
    });
  }

  load(score) {
    this.score = score;
    this.clear();
  }

  // 뒤에 문장이 끼어든 새 시간표로 바꾼다. 이미 보인 문장은 그대로 둔다
  swap(score) { this.score = score; }

  clear() {
    this.element.replaceChildren();
    this.items = [];
    this.pinned = true;
  }

  // entry번째 문장의 char번째 글자까지 보인다
  show(entry, char) {
    const n = entry + 1;
    let changed = this.items.length !== n;
    const head = this.items[0], source = this.score.entries[0].source;
    if (head && head.entry.source !== source) { // 실시간으로 시작했다가 저장된 대화로 바뀐 경우
      head.entry = this.score.entries[0];
      head.node.querySelector('small').textContent = source;
    }
    while (this.items.length > n) this.items.pop().node.remove();
    if (this.items.length < n) {
      const last = this.items[this.items.length - 1];
      if (last) this.reveal(last, Infinity);
      while (this.items.length < n) {
        const item = this.build(this.score.entries[this.items.length]);
        this.items.push(item);
        this.element.append(item.node);
        if (this.items.length < n) this.reveal(item, Infinity);
      }
    }
    if (n) {
      const e = this.score.entries[entry];
      const quote = e.kind === 'opening' ? 1 : 0;
      this.reveal(this.items[entry], this.score.at(e.end - 1e-4).char <= char ? Infinity : char - quote);
    }
    if (changed && this.pinned) this.element.scrollTop = this.element.scrollHeight;
  }

  build(entry) {
    const node = document.createElement('div');
    node.className = `entry ${entry.kind}`;
    const who = document.createElement('span');
    who.className = 'who';
    node.append(who);
    if (entry.kind === 'opening') {
      who.textContent = 'You';
      const p = document.createElement('p');
      p.textContent = entry.text;
      node.append(p);
      if (entry.source) {
        const small = document.createElement('small');
        small.textContent = entry.source;
        node.append(small);
      }
      return { node, shown: Infinity, entry };
    }
    who.textContent = entry.kind;
    if (entry.note) {
      const small = document.createElement('small');
      small.textContent = entry.note;
      node.prepend(small);
    }
    const font = this.fonts[entry.kind];
    const width = Math.max(120, this.element.clientWidth - 58);
    const lines = font.wrap(entry.text, width / SCALE);
    const parts = [];
    for (const { char, pts } of font.strokes(lines, LINE)) {
      let d = `M${pts[0].toFixed(2)} ${pts[1].toFixed(2)}L`;
      for (let i = 2; i < pts.length; i += 2) d += `${pts[i].toFixed(2)} ${pts[i + 1].toFixed(2)} `;
      parts.push([char, d]);
    }
    const h = lines.length * LINE + 1;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 ${-6.4} ${width / SCALE} ${h}`);
    svg.setAttribute('width', width);
    svg.setAttribute('height', h * SCALE);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', entry.text);
    const path = document.createElementNS(SVG, 'path');
    svg.append(path);
    node.append(svg);
    return { node, path, parts, shown: -1 };
  }

  reveal(item, char) {
    if (!item.path || item.shown === char) return;
    item.shown = char;
    let d = '';
    for (const [c, s] of item.parts) {
      if (c > char) break;
      d += s;
    }
    item.path.setAttribute('d', d);
  }
}
