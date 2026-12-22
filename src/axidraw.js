// AxiDraw V3/A3 모형. 제조사 사진과 공개 치수(약 660 × 470 × 100 mm)를 보고 만들었다.
// 좌표: 종이 왼쪽 위 모서리가 원점, x 오른쪽, z 아래쪽(관객 쪽), y 위. 단위 mm.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const RAIL_Z = -78;
const ARM_LENGTH = 440;
const ARM_TO_PEN = 30; // 팔 끝에서 펜까지

const aluminium = new THREE.MeshStandardMaterial({ color: 0xd9dadc, metalness: 0.85, roughness: 0.38 });
const steel = new THREE.MeshStandardMaterial({ color: 0xc4c5c8, metalness: 1, roughness: 0.25 });
const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.35, roughness: 0.55 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x151516, metalness: 0, roughness: 0.85 });
const servoBlue = new THREE.MeshStandardMaterial({ color: 0x1c3fae, metalness: 0, roughness: 0.4 });
const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, metalness: 0, roughness: 0.5 });
const board = new THREE.MeshStandardMaterial({ color: 0x27486b, metalness: 0.1, roughness: 0.6 });

function box(parent, w, h, d, x, y, z, material, radius = 1.2) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01)), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function rod(parent, r, length, x, y, z, material, axis = 'y', top = r) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, r, length, 28), material);
  mesh.position.set(x, y, z);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function screw(parent, x, y, z, r = 3, material = black) {
  rod(parent, r, 2.2, x, y, z, material);
  rod(parent, r * 0.45, 2.3, x, y + 0.1, z, rubber);
}

// 단면(z, y)을 x 방향으로 뽑아낸 알루미늄 압출재
function extrusion(parent, outline, length, x, y, z, material) {
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.4, bevelSegments: 1 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function plate(text, sub) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d8d8'; g.textAlign = 'center';
  g.font = '400 118px "ABC Areal", Arial, sans-serif'; g.fillText(text, 256, 128);
  g.font = '500 66px "ABC Areal", Arial, sans-serif'; g.fillText(sub, 256, 212);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

function label(parent, text, sub, w, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), plate(text, sub));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

// 케이블 띠: 두 끝이 가까울수록 높이 솟는, 길이가 일정한 납작한 띠
class Ribbon {
  constructor(parent, width, length, side, face, tall) {
    this.n = 40; this.width = width; this.length = length; this.side = side; this.face = face; this.tall = tall; // face: 전선이 보이는 면(+1 또는 -1)
    this.meshes = [[width, 0, rubberBand], [1.6, 0.7, white], [1.6, 0.7, redWire]].map(([w, lift, material], i) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.n + 1) * 6), 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((this.n + 1) * 6), 3));
      const index = [];
      for (let k = 0; k < this.n; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = i === 0;
      mesh.frustumCulled = false;
      parent.add(mesh);
      return { mesh, w, lift, shift: i === 0 ? 0 : i === 1 ? -0.9 : 0.9 };
    });
  }
  // a에서 b까지. across는 띠의 폭 방향(단위 벡터)
  update(a, b, across) {
    const d = a.distanceTo(b);
    const rise = Math.min(this.tall, 0.62 * Math.sqrt(Math.max(this.length ** 2 - d ** 2, 400)));
    const point = (u) => {
      const bulge = 4 * u * (1 - u);
      const e = u * u * (3 - 2 * u);
      const k = u * 0.55 + e * 0.45;
      return new THREE.Vector3().lerpVectors(a, b, k)
        .addScaledVector(up, rise * Math.pow(bulge, 0.8)).addScaledVector(across, this.side * bulge);
    };
    const pts = Array.from({ length: this.n + 1 }, (_, i) => point(i / this.n));
    for (const { mesh, w, lift, shift } of this.meshes) {
      const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal;
      pts.forEach((p, i) => {
        const t = pts[Math.min(i + 1, this.n)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
        const n = new THREE.Vector3().crossVectors(across, t).normalize();
        for (const s of [0, 1]) {
          const q = p.clone().addScaledVector(across, (s - 0.5) * w + shift).addScaledVector(n, lift * this.face);
          P.setXYZ(i * 2 + s, q.x, q.y, q.z);
          N.setXYZ(i * 2 + s, n.x, n.y, n.z);
        }
      });
      P.needsUpdate = N.needsUpdate = true;
    }
  }
}
const up = new THREE.Vector3(0, 1, 0);
const rubberBand = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.1, roughness: 0.4, side: THREE.DoubleSide });
const redWire = new THREE.MeshStandardMaterial({ color: 0xb8332a, roughness: 0.6, side: THREE.DoubleSide });

export function makeAxiDraw() {
  const root = new THREE.Group();

  // --- 가로 레일 ---
  const x0 = -66, x1 = 476;
  // 아래가 넓고 위 양쪽이 비스듬한 압출재
  extrusion(root, [[-26, 0], [26, 0], [26, 27], [20, 32], [20, 40], [12, 43], [12, 38], [-12, 38], [-12, 43], [-20, 40], [-20, 32], [-26, 27]],
    x1 - x0, x0, 10, RAIL_Z, aluminium);
  for (const z of [-6.5, 6.5]) box(root, x1 - x0 + 20, 2, 6, (x0 + x1) / 2, 51, RAIL_Z + z, rubber, 0.4);
  for (const x of [x0 + 22, x1 - 22]) {
    for (const s of [-1, 1]) {
      box(root, 19, 6, 44, x, 4, RAIL_Z + s * 40, aluminium, 3);
      rod(root, 9.5, 6, x, 4, RAIL_Z + s * 62, aluminium);
      screw(root, x, 7.5, RAIL_Z + s * 58, 3.2, steel);
    }
  }

  // --- 왼쪽 끝: 모터와 회로 기판 ---
  const left = new THREE.Group();
  left.position.set(x0 - 38, 0, RAIL_Z);
  root.add(left);
  box(left, 76, 4, 86, 0, 65, -4, black, 1);
  box(left, 4, 58, 64, 36, 37, 0, black, 1);
  box(left, 74, 24, 4, 0, 53, -45, black, 1);
  box(left, 42, 40, 42, 6, 40, 8, steel, 3);
  box(left, 42.6, 24, 42.6, 6, 40, 8, black, 2);
  box(left, 2, 46, 74, -34, 38, 0, board, 0.5);
  for (const [y, z] of [[30, 18], [30, -6], [44, 8]]) box(left, 6, 7, 10, -38, y, z, steel, 0.8);
  for (const [x, z] of [[-26, -34], [24, -34], [-26, 26], [24, 26]]) screw(left, x, 68, z);
  label(left, 'Home', '', 38, 6, 67.3, 26);
  rod(left, 3.2, 26, 30, 78, -30, black);

  // --- 오른쪽 끝: 모터 덮개 ---
  const right = new THREE.Group();
  right.position.set(x1 + 34, 0, RAIL_Z);
  root.add(right);
  box(right, 72, 4, 66, 0, 54, 0, black, 1);
  box(right, 58, 22, 50, 2, 66, -2, black, 5);
  box(right, 42, 38, 42, 2, 32, 0, steel, 3);
  box(right, 42.6, 24, 42.6, 2, 32, 0, black, 2);
  box(right, 4, 46, 62, -34, 32, 0, black, 1);
  for (const z of [-29, 29]) for (const x of [-28, 30]) screw(right, x, 57, z);
  label(right, 'AxiDraw', 'V3/A3', 50, 2, 77.3, -2);

  // --- 캐리지 ---
  const carriage = new THREE.Group();
  root.add(carriage);
  box(carriage, 96, 4, 108, 0, 58, RAIL_Z, black, 1.5);
  box(carriage, 74, 4, 96, 0, 89, RAIL_Z, black, 1.5);
  for (const s of [-1, 1]) {
    box(carriage, 4, 10, 96, s * 36, 84, RAIL_Z, black, 1.5);
    for (const z of [-42, 42]) {
      rod(carriage, 7.5, 9, s * 30, 71, RAIL_Z + z, white);   // 팔을 잡는 바퀴
      rod(carriage, 3, 27, s * 30, 74, RAIL_Z + z, steel);
      rod(carriage, 9, 9, s * 36, 47, RAIL_Z + z * 0.86, white); // 레일을 타는 바퀴
      screw(carriage, s * 42, 61, RAIL_Z + z * 1.12);
      screw(carriage, s * 29, 92, RAIL_Z + z * 0.86);
    }
  }
  box(carriage, 40, 3, 16, 0, 92.5, RAIL_Z - 8, black, 1);

  // --- 앞뒤로 움직이는 팔. 팔의 원점은 펜 끝 ---
  const arm = new THREE.Group();
  root.add(arm);
  const beam = extrusion(arm, [[-19, 0], [19, 0], [19, 5], [16, 7], [16, 11], [19, 13], [19, 17], [8, 17], [7, 15.5], [-7, 15.5], [-8, 17], [-19, 17], [-19, 13], [-16, 11], [-16, 7], [-19, 5]],
    ARM_LENGTH, 0, 63, 0, aluminium);
  beam.rotation.y = 0;
  beam.position.set(0, 63, -ARM_TO_PEN - ARM_LENGTH);
  box(arm, 38, 19, 3, 0, 71.5, -ARM_TO_PEN - ARM_LENGTH - 1, black, 0.6);
  screw(arm, 0, 80.5, -ARM_TO_PEN - ARM_LENGTH + 24, 3, steel);
  screw(arm, 0, 80.5, -ARM_TO_PEN - 62, 3.4, steel);
  // 서보
  box(arm, 46, 2, 30, 0, 82, -ARM_TO_PEN - 18, aluminium, 0.6);
  box(arm, 2, 26, 30, -22, 94, -ARM_TO_PEN - 18, aluminium, 0.6);
  box(arm, 32, 13, 24, -2, 90, -ARM_TO_PEN - 14, servoBlue, 1.5);
  rod(arm, 5, 6, 17, 90, -ARM_TO_PEN - 12, white, 'x');
  const horn = box(arm, 3, 5, 22, 21, 90, -ARM_TO_PEN - 5, white, 1.2);
  box(arm, 54, 46, 5, 0, 72, -ARM_TO_PEN + 2, aluminium, 1.5);

  // --- 펜대: 펜과 함께 오르내린다 ---
  const lift = new THREE.Group();
  arm.add(lift);
  for (const s of [-1, 1]) rod(arm, 2.2, 62, s * 21, 72, -ARM_TO_PEN + 10, steel);
  box(lift, 50, 30, 4, 0, 66, -ARM_TO_PEN + 14, aluminium, 1.5);
  for (const s of [-1, 1]) box(lift, 9, 34, 11, s * 21, 66, -ARM_TO_PEN + 10, aluminium, 1.5);
  for (const s of [-1, 1]) {
    const jaw = box(lift, 3, 24, 16, s * 6.5, 66, -9, aluminium, 0.8);
    jaw.rotation.y = s * 0.55;
  }
  // 펜을 조이는 나사
  box(lift, 3, 12, 34, 13, 66, 1, aluminium, 1);
  box(lift, 16, 12, 3, 6, 66, 18, aluminium, 1);
  rod(lift, 2, 26, 0, 66, 19, steel, 'z');
  rod(lift, 6.5, 9, 0, 66, 35, black, 'z');

  // 검은 볼펜
  const pen = new THREE.Group();
  lift.add(pen);
  rod(pen, 0.35, 5, 0, 2.5, 0, steel, 'y', 0.95);
  rod(pen, 1.1, 14, 0, 12, 0, steel, 'y', 3.6);
  rod(pen, 4.1, 46, 0, 42, 0, rubber);
  rod(pen, 4.3, 74, 0, 102, 0, black);
  rod(pen, 4.4, 2, 0, 66, 0, steel);
  rod(pen, 2.2, 9, 0, 143, 0, steel);
  box(pen, 2.2, 40, 1.4, 0, 118, 6.2, steel, 0.6);
  box(pen, 2.2, 3, 5, 0, 137, 4.4, steel, 0.6);

  // --- 케이블 ---
  const alongRail = new Ribbon(root, 15, 610, 0, 1, 150);
  const alongArm = new Ribbon(root, 15, 480, 34, -1, 130);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1), xAxis = new THREE.Vector3(1, 0, 0);

  return {
    root,
    // 펜 끝을 종이 좌표 (x, y)에, 종이에서 height mm 위에 둔다
    pose(x, y, height) {
      carriage.position.x = x;
      arm.position.set(x, 0, y);
      lift.position.y = height;
      horn.rotation.x = -height * 0.06;
      alongRail.update(a.set(x0 - 8, 88, RAIL_Z - 30), b.set(x - 14, 95, RAIL_Z - 8), zAxis);
      alongArm.update(a.set(x + 14, 95, RAIL_Z - 8), b.set(x + 22, 84, y - ARM_TO_PEN - 34), xAxis);
    },
  };
}
