import * as THREE from 'three';

// Фигуры из света для сцен Песни: облако светящихся частиц с цветом на каждую точку.
// Умеет: проявляться по порядку (uReveal), качаться (uSway), волноваться как вода (uWave), рассыпаться (uDissolve).

export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class LightCloud {
  // pts: массив { p:[x,y,z], c:THREE.Color, b:яркость, o:порядок 0..1 }
  constructor(pts, opts = {}) {
    const n = pts.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), inf = new Float32Array(n * 3);
    pts.forEach((q, i) => {
      pos.set(q.p, i * 3);
      col.set([q.c.r, q.c.g, q.c.b], i * 3);
      inf.set([q.b ?? 1, q.o ?? 0, Math.random() * 6.28], i * 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aInf', new THREE.BufferAttribute(inf, 3));
    this.uniforms = {
      uTime: { value: 0 }, uScale: { value: innerHeight * 0.5 }, uSize: { value: opts.size ?? 1 }, uAlpha: { value: 1 },
      uReveal: { value: 1 }, uSway: { value: opts.sway ?? 0 }, uWave: { value: opts.wave ?? 0 }, uDissolve: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) }, uFreeze: { value: 0 },
    };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aCol; attribute vec3 aInf;
        uniform float uTime, uScale, uSize, uAlpha, uReveal, uSway, uWave, uDissolve, uFreeze;
        varying vec3 vC; varying float vA;
        void main(){
          vec3 p = position;
          float b = aInf.x, o = aInf.y, ph = aInf.z;
          float tt = uTime * (1.0 - uFreeze);
          // покачивание: чем выше точка, тем сильнее
          p.x += sin(tt*0.9 + p.y*0.15 + ph*0.2) * uSway * max(0.0, p.y) * 0.02;
          // вода
          p.y += (sin(p.x*0.18 + tt*1.2) * 0.6 + sin(p.z*0.23 - tt*0.9) * 0.4) * uWave;
          // проявление по порядку: точки «вырастают» снизу
          float rv = smoothstep(o - 0.06, o, uReveal);
          p.y -= (1.0 - rv) * 3.0;
          p += vec3(sin(tt*1.7 + ph*3.0), cos(tt*1.3 + ph*5.0), sin(tt*1.1 + ph*7.0)) * (0.03 + uDissolve*3.0);
          p.y += uDissolve * uDissolve * ph * 1.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.8 + 0.2*sin(uTime*3.0 + ph*9.0);
          vC = aCol * b * tw;
          vA = uAlpha * rv * (1.0 - uDissolve);
          gl_PointSize = uSize * (0.7 + b*0.8) * uScale / -mv.z * 0.13;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint; varying vec3 vC; varying float vA;
        void main(){
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vC * uTint * a * vA * 1.3, a * vA);
        }
      `,
    }));
    this.points.frustumCulled = false;
    this.object = new THREE.Group();
    this.object.add(this.points);
  }
  set(k, v) { this.uniforms[k].value = v; }
  update(t) { this.uniforms.uTime.value = t; }
  resize() { this.uniforms.uScale.value = innerHeight * 0.5; }
}

// ---------- построители ----------

// Скульптура из частей: трубки по кривым и эллипсоиды
export function sculpt(parts, color, seed = 1, density = 1) {
  const R = rng(seed);
  const pts = [];
  const base = new THREE.Color(color);
  for (const part of parts) {
    const n = Math.floor((part.n || 400) * density);
    const c = part.color ? new THREE.Color(part.color) : base;
    if (part.curve) {
      const curve = new THREE.CatmullRomCurve3(part.curve.map((q) => new THREE.Vector3(...q)));
      const frames = curve.computeFrenetFrames(64, false);
      for (let i = 0; i < n; i++) {
        const u = R();
        const idx = Math.min(64, Math.floor(u * 64));
        const r = (part.r0 + (part.r1 - part.r0) * u) * (0.75 + R() * 0.3);
        const a = R() * Math.PI * 2;
        const v = curve.getPointAt(u).addScaledVector(frames.normals[idx], Math.cos(a) * r).addScaledVector(frames.binormals[idx], Math.sin(a) * r);
        pts.push({ p: [v.x, v.y, v.z], c: c.clone().offsetHSL((R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.08), b: (part.b ?? 0.8) * (0.7 + R() * 0.6), o: part.o0 !== undefined ? part.o0 + (part.o1 - part.o0) * u : 0 });
      }
    } else if (part.ell) {
      const [cx, cy, cz, rx, ry, rz] = part.ell;
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(Math.pow(R(), 0.3));
        pts.push({ p: [cx + v.x * rx, cy + v.y * ry, cz + v.z * rz], c: c.clone().offsetHSL((R() - 0.5) * 0.04, 0, (R() - 0.5) * 0.1), b: (part.b ?? 0.8) * (0.6 + R() * 0.7), o: part.o ?? 0 });
      }
    }
  }
  return pts;
}

// Ходячее существо-дерево первого круга
export function treeBeingParts(h = 1) {
  return [
    { curve: [[0, 0, 0], [0.2, 2, 0], [-0.1, 4, 0.1], [0, 6 * h, 0]], r0: 0.9, r1: 0.5, n: 900, b: 0.7 },
    { ell: [0, 7.2 * h, 0, 1.6, 1.3, 1.5], n: 900, b: 0.9, color: '#9bff8a' },
    { ell: [-1.1, 6.8 * h, 0.4, 0.9, 0.8, 0.9], n: 300, b: 0.9, color: '#9bff8a' },
    { ell: [1.2, 6.9 * h, -0.3, 0.9, 0.8, 0.9], n: 300, b: 0.9, color: '#9bff8a' },
    { curve: [[0, 4.6 * h, 0], [1.6, 5.3, 0], [2.6, 6.8, 0.3], [3.2, 8.2, 0.4]], r0: 0.32, r1: 0.06, n: 260 },
    { curve: [[0, 4.6 * h, 0], [-1.6, 5.1, 0], [-2.7, 6.5, -0.2], [-3.4, 7.8, -0.4]], r0: 0.32, r1: 0.06, n: 260 },
    { curve: [[0, 0.3, 0], [-0.8, -0.2, 0.3], [-2.0, -0.4, 0.6]], r0: 0.4, r1: 0.06, n: 140 },
    { curve: [[0, 0.3, 0], [0.9, -0.2, -0.2], [2.1, -0.4, -0.5]], r0: 0.4, r1: 0.06, n: 140 },
    { curve: [[0, 0.3, 0], [0.1, -0.3, 0.9], [0.2, -0.4, 2.0]], r0: 0.35, r1: 0.06, n: 120 },
  ];
}

// Ветвистое дерево: рекурсия, порядок проявления — от корня к кроне
export function treeParts(seed = 3, scale = 1) {
  const R = rng(seed);
  const parts = [];
  const grow = (p, dir, len, r, depth, o) => {
    if (depth <= 0) return;
    const end = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(end, 0.5).add(new THREE.Vector3((R() - 0.5) * len * 0.25, 0, (R() - 0.5) * len * 0.25));
    parts.push({ curve: [p.toArray(), mid.toArray(), end.toArray()], r0: r, r1: r * 0.68, n: Math.floor(180 + r * 160), o0: o, o1: o + 0.12, b: 0.7 + (6 - depth) * 0.06 });
    const kids = depth > 2 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const d = dir.clone().add(new THREE.Vector3((R() - 0.5) * 1.3, 0.25 + R() * 0.4, (R() - 0.5) * 1.3)).normalize();
      grow(end, d, len * (0.68 + R() * 0.12), r * 0.62, depth - 1, o + 0.12);
    }
    if (depth <= 2) parts.push({ ell: [end.x, end.y, end.z, 1.4 * scale, 1.0 * scale, 1.4 * scale], n: 120, b: 1.1, color: '#ffd27a', o: o + 0.14 });
  };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 7 * scale, 1.6 * scale, 6, 0);
  // корни вниз
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    parts.push({ curve: [[0, 0, 0], [Math.cos(a) * 3, -1.5, Math.sin(a) * 3], [Math.cos(a) * 8, -3, Math.sin(a) * 8], [Math.cos(a + 0.3) * 14, -4, Math.sin(a + 0.3) * 14]], r0: 0.7 * scale, r1: 0.08, n: 260, color: '#ff8a2a', b: 1.1, o0: 0.0, o1: 0.4 });
  }
  return parts;
}

// Ландшафт из света: суша, горы, лес, море
export function landPoints(size = 220, n = 42000, seed = 5) {
  const R = rng(seed);
  const pts = [];
  const h = (x, z) => {
    const m = Math.sin(x * 0.035) * Math.cos(z * 0.03) * 10 + Math.sin(x * 0.08 + 1) * Math.sin(z * 0.07) * 4 + Math.sin((x + z) * 0.02) * 6;
    return m;
  };
  for (let i = 0; i < n; i++) {
    const x = (R() - 0.5) * size, z = (R() - 0.5) * size;
    let y = h(x, z);
    let c, b = 0.6;
    if (y < -2) { y = -2; c = new THREE.Color('#2f8fff'); b = 0.55; }
    else if (y < 3) { c = new THREE.Color('#3fdc7a'); b = 0.5 + R() * 0.3; if (R() < 0.25) { y += R() * 2.5; b = 0.9; } }
    else if (y < 9) { c = new THREE.Color('#7fd06a').lerp(new THREE.Color('#c9a46a'), (y - 3) / 6); }
    else { c = new THREE.Color('#ffe2b0'); b = 0.9; }
    const d = Math.hypot(x, z) / (size * 0.5);
    pts.push({ p: [x, y, z], c, b, o: d * 0.9 + R() * 0.1 });
  }
  return pts;
}

// Гладь воды
export function waterPoints(size = 200, n = 26000, color = '#3aa0ff', seed = 7) {
  const R = rng(seed);
  const pts = [];
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) pts.push({ p: [(R() - 0.5) * size, 0, (R() - 0.5) * size], c, b: 0.35 + R() * 0.4, o: 0 });
  return pts;
}

// Перламутровые башни
export function towerParts() {
  const parts = [];
  const spots = [[-26, 0, 10, 30], [-14, 0, -4, 42], [0, 0, -12, 56], [14, 0, -2, 46], [26, 0, 8, 34], [6, 0, 14, 26], [-6, 0, 16, 22]];
  for (const [x, , z, h] of spots) {
    parts.push({ curve: [[x, 0, z], [x, h * 0.5, z], [x, h, z]], r0: 2.2, r1: 1.3, n: Math.floor(h * 45), b: 0.7 });
    parts.push({ ell: [x, h + 2, z, 2.4, 3.2, 2.4], n: 500, b: 1.0 });
    parts.push({ curve: [[x, h + 4.5, z], [x, h + 9, z]], r0: 0.25, r1: 0.04, n: 120, b: 1.2 });
  }
  return parts;
}

// Белый город арок
export function cityParts() {
  const parts = [];
  for (let i = 0; i < 12; i++) {
    const x = -33 + i * 6;
    parts.push({ curve: [[x, 0, 0], [x, 6, 0]], r0: 0.5, r1: 0.45, n: 160 });
    parts.push({ curve: [[x, 6, 0], [x + 1.5, 8.5, 0], [x + 4.5, 8.5, 0], [x + 6, 6, 0]], r0: 0.4, r1: 0.4, n: 180 });
  }
  parts.push({ curve: [[-34, 9.5, 0], [34, 9.5, 0]], r0: 0.4, r1: 0.4, n: 900 });
  parts.push({ ell: [0, 13, -6, 9, 7, 9], n: 2600, b: 0.8 });
  parts.push({ curve: [[0, 20, -6], [0, 27, -6]], r0: 0.4, r1: 0.06, n: 200, b: 1.2 });
  for (let i = 0; i < 18; i++) {
    const x = -40 + i * 4.7, z = -14 - (i % 3) * 5;
    parts.push({ curve: [[x, 0, z], [x, 4 + (i % 4) * 2, z]], r0: 1.4, r1: 1.4, n: 160, b: 0.45 });
  }
  return parts;
}

// Странник: высокий плащ, капюшон, зеркальная маска, посох из корня
export function strangerParts() {
  return [
    { curve: [[0, 0, 0], [0, 4, 0], [0, 8, 0], [0, 10.5, 0]], r0: 2.6, r1: 0.9, n: 2600, b: 0.55, color: '#b8c2d0' },
    { ell: [0, 11.4, 0, 1.15, 1.35, 1.15], n: 700, b: 0.5, color: '#9aa4b4' },
    { ell: [0, 11.2, 0.95, 0.55, 0.75, 0.2], n: 450, b: 1.6, color: '#f4f8ff' },
    { curve: [[1.1, 9, 0.3], [2.2, 7.6, 0.9], [2.6, 6.6, 1.3]], r0: 0.45, r1: 0.3, n: 260, b: 0.55, color: '#b8c2d0' },
    { curve: [[2.9, -0.2, 1.4], [2.9, 6, 1.4], [3.0, 13, 1.4], [3.6, 14, 1.4], [3.1, 14.8, 1.4]], r0: 0.18, r1: 0.12, n: 420, b: 0.9, color: '#d6b98a' },
  ];
}
