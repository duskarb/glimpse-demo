import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PAPER, PenFont, Score } from './writing.js';
import { makeInk } from './ink.js';
import { makeAxiDraw } from './axidraw.js';
import { Log } from './log.js';
import { Conversation, findLive } from './live.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const load = (name) => fetch(name).then((r) => {
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
});

// ---------- 장면 ----------

const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0xffffff);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.75;

const camera = new THREE.PerspectiveCamera(28, 1, 20, 8000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !calm.matches;
controls.dampingFactor = 0.08;
controls.minDistance = 90;
controls.maxDistance = 3200;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.screenSpacePanning = false;
controls.zoomToCursor = true;

// 종이와 플로터 한 벌. 원점은 종이 왼쪽 위 모서리
const set = new THREE.Group();
set.position.set(-PAPER.w / 2, 0, -PAPER.h / 2);
scene.add(set);

const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-160, 900, 420);
sun.target.position.set(PAPER.w / 2, 0, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 620, bottom: -520, near: 200, far: 1700 });
sun.shadow.radius = 5;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.6;
set.add(sun, sun.target);

function flat(w, d, x, y, z, material, order) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = order;
  set.add(mesh);
  return mesh;
}

// 흰 바닥 위 흰 종이가 보이도록 종이 둘레에 옅은 그림자를 깐다
function softEdge() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 384;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(30,32,40,.55)'; g.shadowBlur = 22; g.shadowOffsetX = 1000; g.shadowOffsetY = 5;
  g.fillRect(41 - 1000, 40, 430, 304);
  return new THREE.CanvasTexture(c);
}
const shadowOnly = new THREE.ShadowMaterial({ toneMapped: false, color: 0x20242e, opacity: 0.17, depthWrite: false });
flat(3000, 3000, PAPER.w / 2, -0.6, PAPER.h / 2, shadowOnly, 0).receiveShadow = true;
flat(500, 375, PAPER.w / 2, -0.4, PAPER.h / 2 + 1, new THREE.MeshBasicMaterial({ map: softEdge(), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), 1);
flat(PAPER.w, PAPER.h, PAPER.w / 2, 0, PAPER.h / 2, new THREE.MeshBasicMaterial({ color: 0xfefefd, toneMapped: false }), 2);
flat(PAPER.w, PAPER.h, PAPER.w / 2, 0.12, PAPER.h / 2, shadowOnly, 4).receiveShadow = true;

const ink = makeInk();
ink.mesh.position.y = 0.08;
set.add(ink.mesh);

// 모형에 찍히는 글자도 같은 서체로 그리도록 서체를 먼저 부른다(늦으면 기다리지 않는다)
await Promise.race([document.fonts.load('14px "ABC Areal"').catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
const machine = makeAxiDraw();
set.add(machine.root);

// ---------- 화면 맞춤 ----------

const narrow = matchMedia('(max-width: 820px)');
const middle = matchMedia('(max-width: 1180px)');
let touched = false; // 관객이 시점을 바꾼 뒤에는 창 크기가 바뀌어도 시점을 건드리지 않는다

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 오른쪽 로그와 아래 막대를 뺀 자리의 가운데에 종이가 오게 한다
  const log = narrow.matches ? 0 : middle.matches ? 90 : 60;
  const under = narrow.matches ? h * 0.14 : 6;
  camera.setViewOffset(w, h, log / 2, under / 2, w, h);
  camera.updateProjectionMatrix();
  ink.resize(camera, h * renderer.getPixelRatio());
  if (!touched) frameAll();
  dirty = true;
}

function frameAll() {
  const w = innerWidth - (narrow.matches ? 24 : middle.matches ? 610 : 670);
  const h = innerHeight * (narrow.matches ? 0.5 : 0.86);
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const wide = (730 / 2 / t) * (innerHeight / Math.max(w, 200));
  const tall = (640 / 2 / t) * (innerHeight / h);
  const distance = Math.max(wide, tall);
  controls.target.set(0, 0, -72);
  camera.position.set(0, 1.62, 1).normalize().multiplyScalar(distance).add(controls.target);
  controls.update();
}

function resetView() {
  touched = false;
  set.position.set(-PAPER.w / 2, 0, -PAPER.h / 2);
  frameAll();
  $('reset').hidden = true;
  dirty = true;
}

// ---------- 마우스: 플로터를 잡으면 옮기고, 그 밖을 잡으면 시점을 돌린다 ----------

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const spot = new THREE.Vector3();
let held = null;

function aim(event) {
  const p = new THREE.Vector2((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
  ray.setFromCamera(p, camera);
  return ray;
}
const overMachine = (event) => aim(event).intersectObject(machine.root, true)[0];

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary || event.shiftKey) return;
  const hit = overMachine(event);
  if (!hit) return;
  ground.constant = -hit.point.y;
  held = { id: event.pointerId, from: hit.point.clone(), start: set.position.clone() };
  controls.enabled = false;
  renderer.domElement.setPointerCapture(event.pointerId);
  renderer.domElement.style.cursor = 'grabbing';
}, true);
renderer.domElement.addEventListener('pointermove', (event) => {
  if (!held) {
    if (event.pointerType === 'mouse' && !event.buttons) {
      renderer.domElement.style.cursor = overMachine(event) ? 'grab' : '';
    }
    return;
  }
  if (event.pointerId !== held.id || !aim(event).ray.intersectPlane(ground, spot)) return;
  set.position.x = THREE.MathUtils.clamp(held.start.x + spot.x - held.from.x, -1400, 1000);
  set.position.z = THREE.MathUtils.clamp(held.start.z + spot.z - held.from.z, -1400, 1000);
  moved();
});
for (const name of ['pointerup', 'pointercancel']) {
  renderer.domElement.addEventListener(name, () => {
    if (!held) return;
    held = null;
    controls.enabled = true;
    renderer.domElement.style.cursor = '';
  });
}
function moved() {
  touched = true;
  dirty = true;
  $('reset').hidden = false;
}
controls.addEventListener('start', moved);
controls.addEventListener('change', () => { dirty = true; });
renderer.domElement.addEventListener('dblclick', resetView);
$('reset').addEventListener('click', resetView);

// ---------- 시간 ----------

let data, settings, fonts, log, score = null;
let library = []; // 저장된 대화. 미리 만든 긴 대화(long.json)가 앞에 온다
let time = 0; // 종이 위의 시각, s
let goal = null; // 막대로 고른 시각. 거기까지 빨리 감는다
let speed = 1;
let playing = false;
let dirty = true;
const pen = { x: 10, y: 10, height: 7 };

// 종이 한 장에는 첫 문장 하나와 답변 settings.replies개만 쓴다. 답변은 실시간 답변, 없으면 같은 첫 문장의
// 기록으로 채우고, 모자라면 다른 기록의 답변을 첫 문장 없이 잇는다. 어디서 온 답변인지는 로그에 적는다.
let sheet = null; // { text, session, seed, live: Conversation | null, replies: [{ kind, text }] }

function plan() {
  const { text, session, live, replies } = sheet;
  const answered = live && (replies.length || !live.over);
  const mine = library[session];
  const others = library.filter((s) => answered || s !== mine);
  const near = (s) => 2 * (s.opening === mine.opening) + (s.lang === mine.lang);
  others.sort((a, b) => near(b) - near(a));
  const names = (models) => models.map((m) => m.split('/').pop()).join(' / ');

  const out = answered ? replies.map((r) => ({ ...r, wait: 0 })) : [];
  for (const s of answered ? others : [mine, ...others]) {
    let note = out.length ? `${s.opening === text ? 'Same first sentence' : 'From another conversation'}, recorded ${s.date} · ${names(s.models)}` : '';
    for (const [kind, reply, wait] of s.turns) {
      if (out.length >= settings.replies) break;
      if (kind === out.at(-1)?.kind) continue; // A와 B가 늘 번갈아 쓰게
      out.push({ kind, text: reply, wait, note });
      note = '';
    }
  }
  return [
    { kind: 'opening', text, wait: 0,
      source: answered ? `Live replies · ${names([service.models.A, service.models.B])}` : `Replies recorded ${mine.date} · ${names(mine.models)}` },
    ...out,
  ];
}

// 시간표를 (다시) 만든다. 같은 seed라 이미 쓴 문장의 자리는 그대로다.
function arrange() {
  score = new Score(plan(), sheet.live ? { ...fonts, ...voices } : fonts, data.fontSize, sheet.seed);
  ink.load(score.segments);
  $('bar').max = score.duration;
  $('total').textContent = clock(score.duration);
  dirty = true;
}

function begin(text, recorded) {
  const live = !recorded && service && voices ? new Conversation(service, text, settings.replies) : null;
  sheet = { text, session: closest(text), seed: (Math.random() * 2 ** 32) | 0, live, replies: [], ready: null };
  arrange();
  log.fonts = live ? { ...fonts, ...voices } : fonts;
  log.load(score);
  time = 0; goal = null; playing = true;
  document.body.dataset.state = 'writing';
  $('play').textContent = 'Pause';
}

// ---------- 실시간 답변 ----------

let service = null; // 서버 함수의 주소와 모델 이름. 없으면 저장된 대화만 쓴다
let voices = null; // 어떤 글자든 쓸 수 있는 A, B 글꼴

// 실시간 답변이 아직 이어질 수 있을 때, 펜이 다음 답을 기다리며 멈춰 설 시각
function edge() {
  if (!sheet?.live || sheet.closed) return Infinity;
  const next = score.entries[sheet.replies.length + 1];
  return next ? next.leave + next.back : Infinity;
}

function follow() {
  const now = sheet;
  if (!now?.live || now.closed) return;
  if (now.ready && !dragging) {
    now.replies.push(now.ready);
    now.ready = null;
    arrange();
    log.swap(score);
  }
  const { live } = now;
  $('note').textContent = live.asking && time === edge() ? `Waiting for ${live.next}` : $('note').textContent.replace(/^Waiting.*/, '');
  if (live.over) { if (!now.ready && !live.asking) close(); return; }
  // 펜이 마지막으로 받은 문장을 쓰기 시작하면 다음 답을 부탁한다
  if (!live.asking && !now.ready && playing && time >= score.entries[now.replies.length].begin) {
    live.ask().then((reply) => {
      if (!reply || now !== sheet || now.closed) return;
      const text = voices[reply.kind].plain(reply.text);
      if (text) now.ready = { kind: reply.kind, text };
      else live.failed = live.over = true;
    });
  }
}

// 실시간 대화를 끝낸다. 뒤에는 저장된 대화가 이어진다
function close() {
  const { live, replies } = sheet;
  sheet.closed = true;
  sheet.ready = null;
  if (!live.over) live.stop();
  if (!replies.length) { arrange(); log.swap(score); }
  if (live.failed) $('note').textContent = 'No live reply arrived. Recorded replies continue.';
}

// 관객이 쓴 문장과 가장 가까운 기록을 고른다. 닮은 것이 없으면 같은 언어의 첫 기록
function closest(text) {
  const same = library.findIndex((s) => s.opening === text);
  if (same >= 0) return same;
  const korean = /[가-힣]/.test(text);
  const grams = (s) => {
    const words = s.toLowerCase().match(korean ? /[가-힣]+/g : /[a-z']{4,}/g) || [];
    return new Set(korean ? words.flatMap((w) => [...w].slice(1).map((c, i) => w[i] + c)) : words);
  };
  const mine = grams(text);
  let best = library.findIndex((s) => s.lang === (korean ? 'ko' : 'en')), top = 1;
  library.forEach((s, i) => {
    if ((s.lang === 'ko') !== korean) return;
    const shared = [...grams(s.opening)].filter((g) => mine.has(g)).length;
    if (shared > top) [best, top] = [i, shared];
  });
  return best;
}

function clock(s) {
  s = Math.floor(s);
  const pad = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

function step(dt) {
  if (!score) return;
  follow();
  let rate = 0;
  if (goal !== null) {
    const next = calm.matches ? goal : time + (goal - time) * (1 - Math.exp(-dt * 2.6));
    rate = Math.abs(next - time) / Math.max(dt, 1e-3);
    time = next;
    if (Math.abs(goal - time) < 0.5) { time = goal; if (!dragging) goal = null; }
  } else if (playing) {
    rate = speed;
    time = Math.min(score.duration, edge(), time + dt * speed);
    if (time === edge()) rate = 1; // 답을 기다리는 동안 펜은 제자리에 있다
  }
  if (!rate && !dirty) return;
  dirty = true;
  show(rate, dt);
}

function show(rate, dt) {
  const now = score.at(time);
  ink.show(now.done, now.part);
  log.show(now.entry, now.char);
  // 빨리 감을 때는 펜이 순간이동하지 않도록 자리를 부드럽게 따라간다
  const k = rate > 12 ? 1 - Math.exp(-dt * 14) : 1;
  pen.x += (now.x - pen.x) * k;
  pen.y += (now.y - pen.y) * k;
  const height = now.down ? 0 : 6;
  pen.height += (height - pen.height) * (rate > 12 ? 0.4 : 1 - Math.exp(-dt * 34 * Math.max(1, rate)));
  machine.pose(pen.x, pen.y, pen.height);

  if (!dragging) $('bar').value = time;
  $('bar').style.setProperty('--at', `${(time / score.duration) * 100}%`);
  const said = score.entries.slice(0, now.entry + 1).filter((e) => e.kind !== 'opening').length;
  const words = `${clock(time)} · ${said} ${said === 1 ? 'reply' : 'replies'}`;
  if ($('elapsed').textContent !== words) {
    $('elapsed').textContent = words;
    $('bar').setAttribute('aria-valuetext', words);
  }
  if (now.over && playing) { playing = false; $('play').textContent = 'Play'; }
}

// ---------- 조작 ----------

const line = $('line');
function fit() {
  line.style.height = 'auto';
  line.style.height = `${line.scrollHeight}px`;
}
line.addEventListener('input', () => { $('note').textContent = ''; fit(); });
line.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  submit();
});
$('prompt').addEventListener('submit', (event) => { event.preventDefault(); submit(); });

function submit(recorded = false) {
  if (!data || line.readOnly) return;
  const typed = line.value.normalize('NFC').trim();
  const text = fonts.opening.clean(typed);
  if (!text) {
    $('note').textContent = typed ? 'The pen has no strokes for these characters.' : '';
    line.focus();
    return;
  }
  $('note').textContent = text.length < typed.replace(/\s+/g, ' ').length ? 'Some characters have no pen strokes and were left out.' : '';
  line.value = text;
  line.readOnly = true;
  line.blur();
  begin(text, recorded);
  fit();
}

$('again').addEventListener('click', () => {
  sheet?.live?.stop();
  sheet = null; score = null; playing = false; goal = null; time = 0;
  ink.show(0, 0);
  log.clear();
  Object.assign(pen, { x: 10, y: 10, height: 6 });
  machine.pose(pen.x, pen.y, pen.height);
  document.body.dataset.state = 'waiting';
  $('note').textContent = '';
  $('elapsed').textContent = '0:00:00';
  $('total').textContent = '';
  $('bar').value = 0;
  $('bar').style.setProperty('--at', '0%');
  line.readOnly = false;
  line.value = '';
  fit();
  line.focus();
  dirty = true;
});

let dragging = false;
const bar = $('bar');
bar.addEventListener('pointerdown', () => {
  dragging = true;
  if (!score) { line.value = data.sessions[settings.suggested[0]].opening; submit(true); } // 문장 없이 막대부터 만지면 기록된 첫 문장으로 시작
});
bar.addEventListener('input', () => {
  if (!score) { const at = bar.value / bar.max; line.value = data.sessions[settings.suggested[0]].opening; submit(true); bar.value = at * score.duration; }
  goal = Number(bar.value);
  if (goal > edge()) { // 아직 오지 않은 미래로 가면 저장된 대화로 채운다
    const at = goal / score.duration;
    close();
    goal = at * score.duration;
  }
  dirty = true;
});
for (const name of ['pointerup', 'pointercancel']) addEventListener(name, () => { dragging = false; });

$('play').addEventListener('click', () => {
  if (!score) return;
  if (time >= score.duration) time = 0;
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
  dirty = true;
});
for (const button of document.querySelectorAll('[data-speed]')) {
  button.addEventListener('click', () => {
    speed = Number(button.dataset.speed);
    for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', String(b === button));
  });
}

// ---------- 시작 ----------

let before = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  step(dt);
  controls.update();
  if (dirty) { renderer.render(scene, camera); dirty = false; }
}

addEventListener('resize', resize);
machine.pose(pen.x, pen.y, pen.height);
resize();
renderer.setAnimationLoop(frame);

Promise.all(['data.json', 'opening.json', 'config.json', 'long.json'].map(load)).then(([d, opening, config, long]) => {
  data = d;
  settings = config;
  library = [...long.sessions, ...d.sessions];
  for (const k of ['A', 'B']) Object.assign(d.fonts[k].glyphs, long.fonts[k]);
  fonts = { A: new PenFont(d.fonts.A), B: new PenFont(d.fonts.B), opening: new PenFont(opening) };
  log = new Log($('log'), fonts);
  $('suggest').append(...settings.suggested.map((i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = data.sessions[i].lang;
    button.textContent = data.sessions[i].opening;
    button.addEventListener('click', () => { line.value = data.sessions[i].opening; submit(true); });
    li.append(button);
    return li;
  }));
  document.body.dataset.state = 'waiting';
  line.disabled = false;
  bar.disabled = false;
  // 실시간 답변을 쓸 수 있으면 그때만 큰 글꼴 파일을 받는다
  findLive(settings.api).then(async (found) => {
    if (!found) return;
    const [A, B] = await Promise.all([load('font-A.json'), load('font-B.json')]);
    voices = { A: new PenFont(A), B: new PenFont(B) };
    service = found;
  }).catch((error) => console.warn('live replies are off:', error.message));
  window.glimpse = {
    get live() { return Boolean(service); },
    get duration() { return score?.duration; },
    get entries() { return score?.entries; },
    // 시험용: 화면 갱신을 멈추고 원하는 시각 한 장만 그린다
    still(t) {
      renderer.setAnimationLoop(null);
      time = t; goal = null;
      const s = score.at(t);
      Object.assign(pen, { x: s.x, y: s.y, height: s.down ? 0 : 6 });
      show(0, 0);
      controls.update();
      renderer.render(scene, camera);
    },
  };
}).catch((error) => {
  console.error(error);
  $('note').textContent = 'The writing could not be loaded. Please reload the page.';
});
