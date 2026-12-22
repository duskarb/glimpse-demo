import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PAPER, PenFont, Score } from './writing.js';
import { makeInk } from './ink.js';
import { makeAxiDraw } from './axidraw.js';
import { Log } from './log.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const SUGGESTED = [0, 1, 2, 8, 9, 11]; // 첫 화면에 보이는 첫 문장(data.sessions 번호)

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

let data, fonts, log, score = null;
let time = 0; // 종이 위의 시각, s
let goal = null; // 막대로 고른 시각. 거기까지 빨리 감는다
let speed = 1;
let playing = false;
let dirty = true;
const pen = { x: 10, y: 10, height: 7 };

function begin(text, chosen) {
  const session = chosen ?? closest(text);
  const rest = [...data.sessions.keys()].filter((i) => i !== session);
  const lang = data.sessions[session].lang;
  rest.sort((a, b) => (data.sessions[b].lang === lang) - (data.sessions[a].lang === lang));
  const entries = [];
  for (const i of [session, ...rest]) {
    const s = data.sessions[i];
    const first = i === session;
    entries.push({
      kind: 'opening', text: first ? text : s.opening, yours: first, wait: first ? 0 : 4,
      source: `Replies recorded ${s.date} · ${s.models.map((m) => m.split('/').pop()).join(' / ')}`,
    });
    for (const [kind, reply, wait] of s.turns) entries.push({ kind, text: reply, wait });
  }
  score = new Score(entries, fonts, data.fontSize, (Math.random() * 2 ** 32) | 0);
  ink.load(score.segments);
  log.load(score);
  time = 0; goal = null; playing = true;
  document.body.dataset.state = 'writing';
  $('bar').max = score.duration;
  $('total').textContent = clock(score.duration);
  $('sessions').replaceChildren(...score.entries.filter((e) => e.kind === 'opening').slice(1).map((e) => {
    const tick = document.createElement('i');
    tick.style.left = `${(e.begin / score.duration) * 100}%`;
    return tick;
  }));
  $('play').textContent = 'Pause';
  dirty = true;
}

// 관객이 쓴 문장과 가장 가까운 기록을 고른다. 닮은 것이 없으면 같은 언어의 첫 기록
function closest(text) {
  const korean = /[가-힣]/.test(text);
  const grams = (s) => {
    const words = s.toLowerCase().match(korean ? /[가-힣]+/g : /[a-z']{4,}/g) || [];
    return new Set(korean ? words.flatMap((w) => [...w].slice(1).map((c, i) => w[i] + c)) : words);
  };
  const mine = grams(text);
  let best = data.sessions.findIndex((s) => s.lang === (korean ? 'ko' : 'en')), top = 1;
  data.sessions.forEach((s, i) => {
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
  let rate = 0;
  if (goal !== null) {
    const next = calm.matches ? goal : time + (goal - time) * (1 - Math.exp(-dt * 2.6));
    rate = Math.abs(next - time) / Math.max(dt, 1e-3);
    time = next;
    if (Math.abs(goal - time) < 0.5) { time = goal; if (!dragging) goal = null; }
  } else if (playing) {
    rate = speed;
    time = Math.min(score.duration, time + dt * speed);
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

function submit(chosen) {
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
  begin(text, chosen);
  fit();
}

$('again').addEventListener('click', () => {
  score = null; playing = false; goal = null; time = 0;
  ink.show(0, 0);
  log.clear();
  Object.assign(pen, { x: 10, y: 10, height: 6 });
  machine.pose(pen.x, pen.y, pen.height);
  document.body.dataset.state = 'waiting';
  $('note').textContent = '';
  $('elapsed').textContent = '0:00:00';
  $('total').textContent = '';
  $('sessions').replaceChildren();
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
  if (!score) { line.value = data.sessions[0].opening; submit(0); } // 문장 없이 막대부터 만지면 기록된 첫 문장으로 시작
});
bar.addEventListener('input', () => {
  if (!score) { const at = bar.value / bar.max; line.value = data.sessions[0].opening; submit(0); bar.value = at * score.duration; }
  goal = Number(bar.value);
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

Promise.all([load('data.json'), load('opening.json')]).then(([d, opening]) => {
  data = d;
  fonts = { A: new PenFont(d.fonts.A), B: new PenFont(d.fonts.B), opening: new PenFont(opening) };
  log = new Log($('log'), fonts);
  $('suggest').append(...SUGGESTED.map((i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = data.sessions[i].lang;
    button.textContent = data.sessions[i].opening;
    button.addEventListener('click', () => { line.value = data.sessions[i].opening; submit(i); });
    li.append(button);
    return li;
  }));
  document.body.dataset.state = 'waiting';
  line.disabled = false;
  bar.disabled = false;
  window.glimpse = {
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
