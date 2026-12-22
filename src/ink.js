// 잉크: 선분마다 한 조각. 텍스처가 아니라 선이라서 아무리 가까이 가도 펜 선이 또렷하고, 어느 시각이든 바로 그릴 수 있다.
import * as THREE from 'three';

const WIDTH = 0.36; // 펜 굵기, mm

export function makeInk() {
  const build = (segments) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('seg', new THREE.InstancedBufferAttribute(segments, 4));
    geometry.instanceCount = 0;
    return geometry;
  };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      last: { value: -1 }, part: { value: 1 }, pixel: { value: 1 },
      color: { value: new THREE.Color(0x17181c).convertLinearToSRGB() },
    },
    vertexShader: /* glsl */`
      attribute vec4 seg;
      uniform float last, part, pixel;
      varying vec2 p;
      varying float len, px;
      void main() {
        vec2 a = seg.xy;
        vec2 b = float(gl_InstanceID) == last ? mix(seg.xy, seg.zw, part) : seg.zw;
        len = distance(a, b);
        vec2 u = len > 1e-5 ? (b - a) / len : vec2(1.0, 0.0);
        vec2 mid = (a + b) * 0.5;
        px = -(modelViewMatrix * vec4(mid.x, 0.0, mid.y, 1.0)).z * pixel;  // 이 자리에서 화면 한 픽셀의 mm
        float pad = ${(WIDTH / 2).toFixed(3)} + px * 1.5;
        p = vec2(position.x * (len * 0.5 + pad), position.y * pad);
        vec2 q = mid + u * p.x + vec2(-u.y, u.x) * p.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(q.x, 0.0, q.y, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 color;
      varying vec2 p;
      varying float len, px;
      void main() {
        float d = length(vec2(max(abs(p.x) - len * 0.5, 0.0), p.y));
        float w = max(px, 1e-4);
        float half_ = max(${(WIDTH / 2).toFixed(3)}, w * 0.5);
        float ink = clamp((half_ - d) / w + 0.5, 0.0, 1.0) * min(1.0, ${WIDTH.toFixed(3)} / w);
        if (ink < 0.004) discard;
        gl_FragColor = vec4(color, ink * 0.92);
      }`,
  });
  const mesh = new THREE.Mesh(build(new Float32Array(4)), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return {
    mesh,
    load(segments) {
      mesh.geometry.dispose();
      mesh.geometry = build(segments);
    },
    show(done, part) {
      mesh.geometry.instanceCount = done + (part > 0 ? 1 : 0);
      material.uniforms.last.value = part > 0 ? done : -1;
      material.uniforms.part.value = part;
    },
    resize(camera, height) {
      material.uniforms.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height / camera.zoom;
    },
  };
}
