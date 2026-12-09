import * as THREE from 'three';

// Конструктор тела рыбы (эпоха II). Тело собирается из частей по форме рода:
// туловище по профилю, плавники, глаза, пасть и особые части (фонарь, панцирь, присоска).
// Голова смотрит в +Z. Волна плавания идёт от головы к хвосту прямо в шейдере.

export const FORMS = {
  hunter:   { L: 2.4, R: 0.36, h: 1.25, w: 0.8, p1: 0.75, p2: 0.7, top: '#24435e', belly: '#e8eef2', stripe: '#6fb6d8', fin: '#5f8fb0', tail: 'fork', dorsal: 'sharp', amp: 0.09, freq: 9, swimK: 1 },
  light:    { L: 1.7, R: 0.5, h: 1.05, w: 0.95, p1: 0.45, p2: 0.55, top: '#3a1e3e', belly: '#8a5a70', stripe: '#ff9ad0', fin: '#6a3a6a', tail: 'round', dorsal: 'low', amp: 0.08, freq: 7, swimK: 0.8 },
  vital:    { L: 2.0, R: 0.5, h: 1.35, w: 0.85, p1: 0.6, p2: 0.5, top: '#4a5a2a', belly: '#d8c890', stripe: '#c08a3a', fin: '#7a7a3a', tail: 'square', dorsal: 'spiky', amp: 0.06, freq: 6, swimK: 0.7 },
  flock:    { L: 1.3, R: 0.22, h: 1.3, w: 0.7, p1: 0.7, p2: 0.75, top: '#2a5a8a', belly: '#f4f8ff', stripe: '#ffd86a', fin: '#9ac8e8', tail: 'fork', dorsal: 'sharp', amp: 0.11, freq: 12, swimK: 1.1 },
  cold:     { L: 4.6, R: 0.17, h: 1.1, w: 0.9, p1: 1.0, p2: 0.35, top: '#1c5a66', belly: '#cfeef0', stripe: '#8af2ff', fin: '#5ad0e0', tail: 'ribbon', dorsal: 'ribbon', amp: 0.18, freq: 6, swimK: 1, eel: true },
  parasite: { L: 3.0, R: 0.18, h: 1.05, w: 1.0, p1: 1.0, p2: 0.4, top: '#6a4a52', belly: '#e8c8c0', stripe: '#3a2a30', fin: '#a87a80', tail: 'ribbon', dorsal: 'ribbon', amp: 0.16, freq: 6.5, swimK: 0.9, eel: true },
};

const WAVE_PARS = /* glsl */ `
uniform float uTime, uAmp, uFreq, uL, uEel, uTurn, uBite, uMouthY, uHingeZ, uJawT, uJawW, uCoil;
attribute float aT;
varying float vT;
varying vec3 vLocal;
`;
// t: 0 — нос, 1 — кончик хвоста. Рыба машет задней частью, угорь — всем телом.
const WAVE = /* glsl */ `
  vT = aT;
  vLocal = position;
  float env = mix(aT * aT * 1.4, 0.35 + aT * 0.65, uEel);
  float ph = aT * mix(4.0, 9.0, uEel) - uTime * uFreq;
  transformed.x += sin(ph) * uAmp * env * uL;
  // изгиб при повороте
  transformed.x += uTurn * aT * aT * uL * 0.35;
  // кольцо: тело змея сворачивается дугой вокруг точки справа от головы
  if (uCoil > 0.001) {
    float s = uL * 0.5 - transformed.z;
    float th = s * uCoil;
    float rr = 1.0 / uCoil - transformed.x;
    transformed.x = 1.0 / uCoil - cos(th) * rr;
    transformed.z = uL * 0.5 - sin(th) * rr;
    transformed.y += th * 0.05 * uL;
  }
  // укус: нижняя челюсть опускается на шарнире у уголков рта, голова чуть подаётся вперёд
  float jawZone = (1.0 - smoothstep(uJawT * 0.9, uJawT * 1.6, aT)) * smoothstep(uMouthY + uJawW, uMouthY - uJawW, position.y);
  float ja = uBite * 0.95 * jawZone;
  float dy = transformed.y - uMouthY, dz = transformed.z - uHingeZ;
  transformed.y = uMouthY + dy * cos(ja) - dz * sin(ja);
  transformed.z = uHingeZ + dy * sin(ja) + dz * cos(ja);
  transformed.z += uBite * (1.0 - aT) * 0.04 * uL;
`;

function makeMaterial(opts, uniforms, kind) {
  const m = kind === 'fin'
    ? new THREE.MeshPhysicalMaterial({ color: opts.fin, roughness: 0.45, transparent: true, opacity: 0.93, side: THREE.DoubleSide, sheen: 0.4, sheenColor: new THREE.Color(opts.stripe) })
    : new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.45, iridescence: 0.4, iridescenceIOR: 1.4, sheen: 0.4, sheenColor: new THREE.Color(opts.stripe) });
  m.userData.u = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + WAVE_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WAVE);
    const fragPars = `
      uniform vec3 uTop, uBelly, uStripe;
      uniform float uR, uTime, uPattern, uGlow, uHurt;
      uniform vec4 uWounds[6];
      varying float vT; varying vec3 vLocal;
    `;
    let col;
    if (kind === 'fin') {
      // лучи плавника и полупрозрачный край
      col = `
        float rays = 0.65 + 0.35 * sin(atan(vLocal.y, vLocal.z) * 40.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, 0.25) * rays;
        diffuseColor.a *= 0.55 + 0.45 * rays;
        float wGlow = 0.0;
      `;
    } else {
      col = `
        float side = clamp(vLocal.y / max(0.0001, uR) * 0.9 + 0.1, -1.0, 1.0);
        vec3 c = mix(uBelly, uTop, smoothstep(-0.35, 0.45, side));
        // чешуя: мелкая сетка, темнее к спине
        float ang = atan(vLocal.y, vLocal.x);
        vec2 sc = vec2(vT * 70.0, ang * 9.0);
        sc.y += mod(floor(sc.x), 2.0) * 0.5;
        float scale = smoothstep(0.15, 0.5, length(fract(sc) - 0.5));
        c *= 1.0 - scale * 0.1 * smoothstep(-0.6, 0.6, side);
        // продольная полоса по боку и тёмные пятнышки по спине — как у живых рыб
        float band = smoothstep(0.12, 0.02, abs(side - 0.12)) * (1.0 - smoothstep(0.75, 1.0, vT)) * uPattern;
        c = mix(c, uStripe, band * 0.55);
        float spots = smoothstep(0.55, 0.75, sin(vT * 55.0 + ang * 3.0) * sin(ang * 17.0 + vT * 9.0)) * smoothstep(0.3, 0.8, side);
        c *= 1.0 - spots * 0.18;
        // светлое брюшко и мягкий перелив
        c += vec3(0.08) * smoothstep(-0.2, -0.9, side);
        // раны: синяк и три рваные полосы от зубов, поперёк тела
        float wGlow = 0.0;
        for (int i = 0; i < 6; i++) {
          vec4 w = uWounds[i];
          if (w.w <= 0.0) continue;
          float da = ang - w.y; da = atan(sin(da), cos(da));
          vec2 q = vec2((vT - w.x) / w.z, da / (w.z * 9.0));
          float e = length(q * vec2(1.0, 0.65));
          if (e > 1.3) continue;
          // рваный край: полосы дрожат, как от зубов
          float jag = sin(q.y * 17.0 + q.x * 5.0) * 0.035 + sin(q.y * 41.0) * 0.015;
          float s = fract((q.x * 1.0 + q.y * 0.55) * 1.05 + 0.5 + jag);
          float d = abs(s - 0.5);
          float len = 1.0 - smoothstep(0.5, 0.95, e);
          float cut = smoothstep(0.2, 0.1, d) * len;          // глубокий разрез
          float rim = smoothstep(0.32, 0.2, d) * len - cut;     // воспалённый край
          float bruise = 1.0 - smoothstep(0.15, 1.3, e);
          c = mix(c, c * vec3(0.45, 0.22, 0.3), bruise * 0.8 * w.w);
          c = mix(c, vec3(0.85, 0.08, 0.06), clamp(rim, 0.0, 1.0) * w.w);
          c = mix(c, vec3(0.14, 0.0, 0.01), cut * w.w);
          wGlow = max(wGlow, clamp(rim, 0.0, 1.0) * w.w);
        }
        diffuseColor.rgb = c;
      `;
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + fragPars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + col)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uStripe * uGlow * 0.6 + vec3(1.0, 0.55, 0.45) * uHurt * 0.45 + vec3(0.6, 0.02, 0.02) * wGlow * 0.5;');
  };
  return m;
}

// туловище: кольца вдоль оси Z, сечение — эллипс
function bodyGeometry(o) {
  const M = o.eel ? 72 : 44, N = 28;
  const pos = [], ts = [], idx = [];
  const prof = (t) => {
    let r = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(0.999, Math.max(0.001, t)), o.p1)), o.p2);
    if (!o.eel) r *= 1 - 0.55 * Math.pow(Math.max(0, t - 0.72) / 0.28, 1.4); // хвостовой стебель
    return Math.max(0.04, r) * o.R;
  };
  for (let i = 0; i <= M; i++) {
    const t = i / M;
    const z = o.L * (0.5 - t);
    const r = prof(t);
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2;
      pos.push(Math.cos(a) * r * o.w, Math.sin(a) * r * o.h, z);
      ts.push(t);
    }
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
    const a = i * (N + 1) + j, b = a + N + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.prof = prof;
  return g;
}

// плоская фигура плавника → геометрия в пространстве рыбы с aT
// склейка деталей одного материала в одну геометрию: меньше вызовов отрисовки на телефоне
function mergeParts(geos) {
  const names = ['position', 'normal', 'aT'];
  const data = { position: [], normal: [], aT: [] }, idx = [];
  let off = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    for (const k of names) { const a = g.attributes[k]; for (let i = 0; i < n * a.itemSize; i++) data[k].push(a.array[i]); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < n; i++) idx.push(i + off);
    off += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
  out.setAttribute('aT', new THREE.Float32BufferAttribute(data.aT, 1));
  out.setIndex(idx);
  return out;
}

function finGeometry(shape, place, L) {
  const g = new THREE.ShapeGeometry(shape, 8);
  place(g);
  const p = g.attributes.position;
  const ts = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) ts[i] = Math.min(1, Math.max(0, 0.5 - p.getZ(i) / L));
  g.setAttribute('aT', new THREE.BufferAttribute(ts, 1));
  g.computeVertexNormals();
  return g;
}

export class FishBody {
  constructor(formKey = 'hunter', opts = {}) {
    const o = { ...FORMS[formKey] || FORMS.hunter, ...opts };
    // наследие клетки: мутации рода становятся органами рыбы
    this.feat = new Set(opts.features || []);
    if (this.feat.has('dense')) o.R *= 1.08;
    if (this.feat.has('liver')) { o.R *= 1.06; o.h *= 1.05; }
    if (this.feat.has('camo')) { o.top = '#4a5236'; o.stripe = '#7a6a3a'; }
    if (this.feat.has('electric')) o.stripe = '#6ad8ff';
    // облик веток морского дерева
    const F = this.feat;
    if (F.has('ambush')) { o.top = '#5a5a3a'; o.stripe = '#2a2a1a'; o.belly = '#b8b08a'; }
    if (F.has('bloodtrail')) o.stripe = '#d8302a';
    if (F.has('darkskin')) { o.top = '#120e16'; o.belly = '#2e2434'; o.fin = '#1e1624'; o.stripe = '#4a3a5a'; }
    if (F.has('rock')) { o.R *= 1.1; o.top = '#6a665a'; }
    if (F.has('stonearmor')) o.top = '#3e3c38';
    if (F.has('strangle')) o.R *= 1.18;
    if (F.has('coldblood')) { o.top = '#2a5a8a'; o.stripe = '#bfefff'; }
    if (F.has('iceskin')) o.fin = '#cff4ff';
    if (F.has('blight')) o.stripe = '#a050e0';
    if (F.has('bigschool')) o.stripe = '#ffe48a';
    if (F.has('widejaw')) o.h *= 1.08;
    this.form = formKey;
    this.o = o;
    this.object = new THREE.Group();
    this.root = new THREE.Group();
    this.object.add(this.root);
    this.u = {
      uTime: { value: 0 }, uAmp: { value: o.amp }, uFreq: { value: o.freq }, uL: { value: o.L }, uEel: { value: o.eel ? 1 : 0 },
      uTurn: { value: 0 }, uBite: { value: 0 }, uMouthY: { value: 0 }, uHingeZ: { value: 0 }, uJawT: { value: 0.1 }, uJawW: { value: 0.02 }, uCoil: { value: 0 },
      uTop: { value: new THREE.Color(o.top) }, uBelly: { value: new THREE.Color(o.belly) }, uStripe: { value: new THREE.Color(o.stripe) },
      uR: { value: o.R }, uPattern: { value: formKey === 'flock' || formKey === 'vital' ? 1 : 0.5 }, uGlow: { value: formKey === 'light' ? 0.6 : 0.05 }, uHurt: { value: 0 },
      uWounds: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    };
    this.time = Math.random() * 10;
    this.state = { bite: 0, hurt: 0, grow: 0 };
    const bodyGeo = bodyGeometry(o);
    this.prof = bodyGeo.userData.prof;
    this.bodyMat = makeMaterial(o, this.u, 'body');
    const body = new THREE.Mesh(bodyGeo, this.bodyMat);
    this.bodyMesh = body;
    this.root.add(body);
    this.finMat = makeMaterial(o, this.u, 'fin');
    this.buildFins();
    this.buildHead();
    this.buildExtras();
    this.buildLegacy();
    this.bakeParts();
    // отсечение по кадру: сфера с запасом на изгиб тела
    this.root.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = false;
      m.geometry.computeBoundingSphere();
      m.geometry.boundingSphere.radius = Math.max(m.geometry.boundingSphere.radius * 1.3, this.o.L * 0.65);
    });
  }

  // точка на поверхности тела: t вдоль, a — угол сечения
  surf(t, a, k = 1) {
    const o = this.o, r = this.prof(t) * k;
    return new THREE.Vector3(Math.cos(a) * r * o.w, Math.sin(a) * r * o.h, o.L * (0.5 - t));
  }

  buildFins() {
    const o = this.o, L = o.L, R = o.R;
    const add = (g) => this.root.add(new THREE.Mesh(g, this.finMat));
    // хвост
    const tz = -L / 2 + R * 0.3;
    const ts = new THREE.Shape();
    const H = R * (o.eel ? 1.4 : o.tail === 'fork' ? 2.4 : 1.6) * (this.feat.has('flagellum') ? 1.22 : 1) * (this.feat.has('sickle') ? 1.45 : 1);
    if (this.feat.has('sickle') && !o.eel) o.tail = 'fork';
    if (o.tail === 'fork') { ts.moveTo(0, 0); ts.quadraticCurveTo(-H * 0.5, H * 0.6, -H * 0.95, H * 1.05); ts.quadraticCurveTo(-H * 0.55, H * 0.15, -H * 0.5, 0); ts.quadraticCurveTo(-H * 0.55, -H * 0.15, -H * 0.95, -H * 1.05); ts.quadraticCurveTo(-H * 0.5, -H * 0.6, 0, 0); }
    else if (o.tail === 'round') { ts.moveTo(0, 0); ts.quadraticCurveTo(-H * 0.3, H * 0.75, -H * 0.85, H * 0.55); ts.quadraticCurveTo(-H * 1.1, 0, -H * 0.85, -H * 0.55); ts.quadraticCurveTo(-H * 0.3, -H * 0.75, 0, 0); }
    else if (o.tail === 'square') { ts.moveTo(0, 0); ts.lineTo(-H * 0.6, H * 0.8); ts.quadraticCurveTo(-H * 0.75, 0, -H * 0.6, -H * 0.8); ts.lineTo(0, 0); }
    else { ts.moveTo(0, 0); ts.quadraticCurveTo(-H * 0.6, H * 0.5, -H * 1.2, 0); ts.quadraticCurveTo(-H * 0.6, -H * 0.5, 0, 0); }
    add(finGeometry(ts, (g) => { g.rotateY(-Math.PI / 2); g.translate(0, 0, tz); }, L));
    // спинной плавник
    const ds = new THREE.Shape();
    if (o.dorsal === 'ribbon') {
      const n = 24;
      ds.moveTo(0, 0);
      // ленточные плавники сверху и снизу, от затылка до хвоста
      for (const sgn of [1, -1]) {
        const rs = new THREE.Shape();
        const t0 = sgn > 0 ? 0.1 : 0.6;
        rs.moveTo(0, sgn * this.prof(t0) * o.h * 0.8);
        for (let i = 0; i <= n; i++) { const t = t0 + (i / n) * (0.99 - t0); rs.lineTo(-(t - t0) * L, sgn * (this.prof(t) * o.h * 0.8 + R * (sgn > 0 ? 0.26 : 0.16) * Math.sin(Math.PI * Math.min(1, (t - t0) / 0.12)))); }
        for (let i = n; i >= 0; i--) { const t = t0 + (i / n) * (0.99 - t0); rs.lineTo(-(t - t0) * L, sgn * this.prof(t) * o.h * 0.6); }
        add(finGeometry(rs, (g) => { g.rotateY(-Math.PI / 2); g.translate(0, 0, L * (0.5 - t0)); }, L));
      }
    } else {
      const t0 = o.dorsal === 'low' ? 0.35 : 0.3, t1 = 0.68;
      const hgt = R * (o.dorsal === 'sharp' ? 1.3 : o.dorsal === 'spiky' ? 1.1 : 0.7);
      const y0 = this.prof(t0) * o.h * 0.92, y1 = this.prof(t1) * o.h * 0.92;
      ds.moveTo(0, y0);
      if (o.dorsal === 'spiky') { for (let i = 0; i <= 6; i++) { const f = i / 6; ds.lineTo(-f * (t1 - t0) * L, y0 + (y1 - y0) * f + (i % 2 ? hgt : hgt * 0.35)); } }
      else ds.quadraticCurveTo(-(t1 - t0) * L * 0.25, y0 + hgt * 1.2, -(t1 - t0) * L * 0.75, y0 + hgt * 0.4);
      ds.lineTo(-(t1 - t0) * L, y1);
      ds.lineTo(0, y0);
      add(finGeometry(ds, (g) => { g.rotateY(-Math.PI / 2); g.translate(0, 0, L * (0.5 - t0)); }, L));
    }
    // грудные плавники
    if (!o.eel || this.form === 'cold') {
      for (const s of [-1, 1]) {
        const ps = new THREE.Shape();
        const pl = R * (this.form === 'hunter' ? 1.5 : 1.2) * (this.feat.has('cilia') ? 1.45 : 1) * (this.feat.has('wings') ? 1.9 : 1);
        ps.moveTo(0, 0); ps.quadraticCurveTo(-pl * 0.4, pl * 0.5, -pl, pl * 0.15); ps.quadraticCurveTo(-pl * 0.6, -pl * 0.15, 0, 0);
        const anchor = this.surf(0.28, s > 0 ? -0.45 : Math.PI + 0.45, 0.95);
        add(finGeometry(ps, (g) => { g.rotateY(-Math.PI / 2); g.rotateZ(s * 0.9); g.translate(anchor.x, anchor.y, anchor.z); }, L));
      }
    }
    // анальный плавник
    if (!o.eel) {
      const as = new THREE.Shape();
      const ah = R * 0.6;
      as.moveTo(0, 0); as.quadraticCurveTo(-L * 0.06, -ah, -L * 0.14, -ah * 0.6); as.lineTo(-L * 0.16, 0); as.lineTo(0, 0);
      const y = -this.prof(0.62) * o.h * 0.9;
      add(finGeometry(as, (g) => { g.rotateY(-Math.PI / 2); g.translate(0, y, L * (0.5 - 0.6)); }, L));
    }
  }

  buildHead() {
    const o = this.o;
    const eyeT = o.eel ? 0.035 : 0.12;
    const er = Math.max(0.045, o.R * (this.form === 'flock' ? 0.36 : this.form === 'light' ? 0.18 : 0.24)) * (this.feat.has('eyespot') ? 1.4 : 1) * (this.feat.has('abysseye') ? 1.7 : 1);
    const white = new THREE.MeshPhysicalMaterial({ color: '#f4f0e0', roughness: 0.1, clearcoat: 1 });
    const pupil = new THREE.MeshPhysicalMaterial({ color: '#050608', roughness: 0.05, clearcoat: 1 });
    const iris = new THREE.MeshStandardMaterial({ color: this.form === 'light' ? '#ff5aa0' : '#e8b040', roughness: 0.3 });
    this.eyes = [];
    for (const s of [-1, 1]) {
      const p = this.surf(eyeT, s > 0 ? 0.35 : Math.PI - 0.35, 0.86);
      const e = new THREE.Group();
      e.position.copy(p);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(er, 16, 12), white);
      const ir = new THREE.Mesh(new THREE.SphereGeometry(er * 0.72, 14, 10), iris); ir.position.x = s * er * 0.42;
      const pu = new THREE.Mesh(new THREE.SphereGeometry(er * 0.45, 12, 8), pupil); pu.position.x = s * er * 0.68;
      e.add(ball, ir, pu);
      this.root.add(e);
      this.eyes.push(e);
    }
    this.buildMouth();
  }

  // пасть: тёмная щель по дуге от щеки до щеки, ровные ряды зубов сверху и снизу
  buildMouth() {
    const o = this.o, R = o.R;
    const big = this.form === 'light';
    const toothy = this.form === 'hunter' || big || this.feat.has('jaw') || this.feat.has('teeth') || this.feat.has('sharp_jaw');
    const yM = -R * (big ? 0.12 : 0.18) * o.h;
    const tc = o.eel ? 0.06 : big ? 0.22 : 0.16;
    // шарнир челюсти и тёмная глотка, которая видна, когда пасть открыта
    this.u.uMouthY.value = yM; this.u.uHingeZ.value = o.L * (0.5 - tc); this.u.uJawT.value = tc; this.u.uJawW.value = R * 0.05;
    const throat = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: '#6a1020' }));
    throat.scale.set(this.prof(tc * 0.6) * o.w * 0.8, R * 0.35, o.L * tc * 0.55);
    throat.position.set(0, yM, o.L * (0.5 - tc * 0.5));
    this.throat = throat;
    this.root.add(throat);
    const corner = (s) => { const p = this.surf(tc, s > 0 ? -0.35 : Math.PI + 0.35, 1.0); p.y = yM; return p; };
    const front = new THREE.Vector3(0, yM, o.L / 2 - R * 0.05);
    const midL = this.surf(tc * 0.45, Math.PI + 0.6, 1.0); midL.y = yM;
    const midR = this.surf(tc * 0.45, -0.6, 1.0); midR.y = yM;
    const curve = new THREE.CatmullRomCurve3([corner(-1), midL, front, midR, corner(1)]);
    // губа — тёмная щель
    const lip = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, R * (big ? 0.08 : 0.05), 6), new THREE.MeshStandardMaterial({ color: '#2a0c14', roughness: 0.6 }));
    lip.scale.set(1.03, 1, 1);
    this.root.add(lip);
    if (!toothy) return;
    const n = (big ? 8 : 6) + (this.feat.has('teeth') || this.feat.has('grip') || this.feat.has('huntpack') ? 4 : 0);
    const len = R * (big ? 0.42 : this.feat.has('sharp_jaw') || this.feat.has('fangs') ? 0.3 : 0.2) * (this.feat.has('fangs') ? 1.3 : 1);
    const tooth = new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 0.3 });
    const geo = new THREE.ConeGeometry(len * 0.28, len, 5);
    for (let i = 0; i < n; i++) {
      const u = 0.12 + (i / (n - 1)) * 0.76;
      const p = curve.getPoint(u);
      const tan = curve.getTangent(u);
      const out = new THREE.Vector3(tan.z, 0, -tan.x).normalize(); // наружу от пасти
      const k = 1 - Math.abs(u - 0.5) * 0.9; // спереди длиннее
      for (const jaw of [1, -1]) {
        const t = new THREE.Mesh(geo, tooth);
        t.position.copy(p).addScaledVector(out, R * 0.05).add(new THREE.Vector3(0, jaw * R * 0.03, 0));
        t.scale.setScalar(jaw > 0 ? k : k * 0.75);
        t.rotation.x = jaw > 0 ? Math.PI : 0; // верхние смотрят вниз, нижние — вверх
        t.position.y -= jaw * len * 0.35 * t.scale.y;
        this.root.add(t);
      }
    }
  }

  buildExtras() {
    const o = this.o;
    if (this.form === 'light') {
      // фонарь-приманка
      const stalk = new THREE.CatmullRomCurve3([this.surf(0.08, Math.PI / 2, 0.9), new THREE.Vector3(0, o.R * 1.9, o.L * 0.45), new THREE.Vector3(0, o.R * 2.1, o.L * 0.75)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(stalk, 16, 0.02, 6), new THREE.MeshStandardMaterial({ color: '#5a2a4a', roughness: 0.5 })));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(this.feat.has('lure') ? 0.19 : 0.11, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#bff6ff').multiplyScalar(3) }));
      bulb.position.copy(stalk.getPoint(1));
      this.root.add(bulb);
      this.lure = bulb;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.u.uTime },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); float sc = length(modelMatrix[0].xyz); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
        fragmentShader: 'varying vec2 vUv; uniform float uT; void main(){ float r = length(vUv-0.5)*2.0; float a = (exp(-r*5.0)*1.2 + exp(-r*2.0)*0.2) * (0.85 + 0.15*sin(uT*3.0)); gl_FragColor = vec4(vec3(0.6,0.95,1.0)*a, a); }',
      }));
      bulb.add(halo);
      // светящиеся точки на боках
      const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9ad0').multiplyScalar(2.2) });
      for (let i = 0; i < 10; i++) for (const s of [-1, 1]) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), dotMat);
        d.position.copy(this.surf(0.2 + i * 0.06, s > 0 ? -0.55 : Math.PI + 0.55, 1.0));
        this.root.add(d);
      }
    }
    if (this.form === 'vital') {
      // костяные пластины по спине и бокам
      const plate = new THREE.MeshPhysicalMaterial({ color: '#8a7a4a', roughness: 0.55, metalness: 0.2, clearcoat: 0.4 });
      const geo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      for (let i = 0; i < 7; i++) for (const a of [Math.PI / 2, 0.75, Math.PI - 0.75]) {
        const t = 0.15 + i * 0.085;
        const p = this.surf(t, a, 0.92);
        const m = new THREE.Mesh(geo, plate);
        m.position.copy(p);
        m.scale.set(o.R * 0.32, o.R * 0.12, o.R * 0.4);
        m.lookAt(p.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), 0)));
        m.rotateX(Math.PI / 2);
        this.root.add(m);
      }
    }
    if (this.form === 'parasite') {
      const disc = new THREE.Mesh(new THREE.TorusGeometry(o.R * 0.75, o.R * 0.18, 10, 24), new THREE.MeshPhysicalMaterial({ color: '#c86a7a', roughness: 0.4, clearcoat: 0.6 }));
      disc.position.z = o.L / 2 - 0.01;
      this.root.add(disc);
    }
    if (this.form === 'cold') {
      // ледяной воротник у головы
      const frill = new THREE.MeshPhysicalMaterial({ color: '#bff6ff', roughness: 0.2, transparent: true, opacity: 0.7, side: THREE.DoubleSide, clearcoat: 1 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.04, o.R * 1.6, 4), frill);
        const p = this.surf(0.06, a, 1);
        c.position.copy(p);
        c.lookAt(p.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), -0.6)));
        c.rotateX(Math.PI / 2);
        this.root.add(c);
      }
    }
  }

  // Все детали (глаза, зубы, иглы, пластины, огоньки, хлыст) запекаются в пространство рыбы
  // и получают ту же волну, что и тело: при изгибе ничего не отрывается и не проваливается внутрь.
  bakeParts() {
    this.root.updateMatrixWorld(true);
    const inv = this.root.matrixWorld.clone().invert();
    const list = [];
    this.root.traverse((o) => {
      if (!o.isMesh || o === this.bodyMesh || o.material === this.finMat || o.material.isShaderMaterial) return;
      let a = o; while (a) { if (a === this.lure) return; a = a.parent; }
      list.push(o);
    });
    const cache = new Map();
    const L = this.o.L;
    for (const m of list) {
      const g = m.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const p = g.attributes.position, ts = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) ts[i] = Math.min(1, Math.max(0, 0.5 - p.getZ(i) / L));
      g.setAttribute('aT', new THREE.BufferAttribute(ts, 1));
      if (!cache.has(m.material)) cache.set(m.material, { mat: this.waveMaterial(m.material), geos: [] });
      cache.get(m.material).geos.push(g);
      m.parent.remove(m);
    }
    // по одной сетке на материал
    for (const { mat, geos } of cache.values()) this.root.add(new THREE.Mesh(mergeParts(geos), mat));
    const fins = this.root.children.filter((c) => c.isMesh && c.material === this.finMat);
    if (fins.length > 1) {
      for (const f of fins) this.root.remove(f);
      this.root.add(new THREE.Mesh(mergeParts(fins.map((f) => f.geometry)), this.finMat));
    }
  }

  waveMaterial(src) {
    const m = src.clone();
    const u = this.u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + WAVE_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WAVE);
    };
    return m;
  }

  // органы из мутаций клетки
  buildLegacy() {
    const o = this.o, f = this.feat;
    const add = (geo, mat, p, look) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); if (look) { m.lookAt(look); m.rotateX(Math.PI / 2); } this.root.add(m); return m; };
    if (f.has('spikes') && o.dorsal !== 'spiky') {
      const mat = new THREE.MeshStandardMaterial({ color: '#e8d0a0', roughness: 0.4 });
      for (let i = 0; i < 6; i++) {
        const t = 0.22 + i * 0.08, p = this.surf(t, Math.PI / 2, 0.95);
        add(new THREE.ConeGeometry(o.R * 0.07, o.R * 0.75, 5), mat, p, p.clone().add(new THREE.Vector3(0, 1, -0.35)));
      }
    }
    if (f.has('sharp_jaw')) {
      const mat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.25 });
      for (const s of [-1, 1]) {
        const p = new THREE.Vector3(s * o.R * 0.28 * o.w, -o.R * 0.05, o.L / 2 - 0.05);
        const c = add(new THREE.ConeGeometry(o.R * 0.07, o.R * 0.55, 6), mat, p);
        c.rotation.x = Math.PI * 0.92;
      }
    }
    const dots = (color, n, a0, k = 1.0, size = 0.025) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2) });
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) add(new THREE.SphereGeometry(size * (o.R / 0.36), 8, 6), mat, this.surf(0.2 + i * (0.6 / n), s > 0 ? a0 : Math.PI - a0, k));
    };
    if (f.has('glow') && this.form !== 'light') { dots('#9ff6ff', 8, -0.5); this.u.uGlow.value = Math.max(this.u.uGlow.value, 0.3); }
    if (f.has('chloroplasts')) {
      const mat = new THREE.MeshStandardMaterial({ color: '#4ac85a', roughness: 0.6, emissive: new THREE.Color('#1a6a2a'), emissiveIntensity: 0.4 });
      for (let i = 0; i < 9; i++) { const p = this.surf(0.2 + (i % 5) * 0.12, Math.PI / 2 + (i % 3 - 1) * 0.55, 0.96); const m = add(new THREE.SphereGeometry(o.R * 0.11, 10, 6), mat, p); m.scale.y = 0.35; }
    }
    if (f.has('acid')) dots('#e8ff4a', 5, 0.15, 0.98, 0.03);
    // органы моря
    if (f.has('plates') && this.form !== 'vital') {
      const plate = new THREE.MeshPhysicalMaterial({ color: '#b8a878', roughness: 0.5, clearcoat: 0.4 });
      const geo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      for (let i = 0; i < 6; i++) for (const a of [Math.PI / 2, 0.8, Math.PI - 0.8]) {
        const p = this.surf(0.18 + i * 0.09, a, 0.93);
        const m = new THREE.Mesh(geo, plate);
        m.position.copy(p); m.scale.set(o.R * 0.28, o.R * 0.1, o.R * 0.34);
        m.lookAt(p.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), 0))); m.rotateX(Math.PI / 2);
        this.root.add(m);
      }
    }
    if (f.has('venom')) {
      const mat = new THREE.MeshStandardMaterial({ color: '#d8282a', roughness: 0.35, emissive: new THREE.Color('#5a0808'), emissiveIntensity: 0.6 });
      for (let i = 0; i < 7; i++) { const p = this.surf(0.2 + i * 0.075, Math.PI / 2 + (i % 2 ? 0.25 : -0.25), 0.96); add(new THREE.ConeGeometry(o.R * 0.05, o.R * 0.6, 5), mat, p, p.clone().add(new THREE.Vector3(0, 1, -0.4))); }
    }
    if (f.has('electric') || f.has('lateral')) { this.u.uPattern.value = 1; this.u.uGlow.value = Math.max(this.u.uGlow.value, f.has('electric') ? 0.55 : 0.25); }
    if (f.has('ink')) {
      const sac = new THREE.Mesh(new THREE.SphereGeometry(o.R * 0.32, 12, 8), new THREE.MeshPhysicalMaterial({ color: '#1a1420', roughness: 0.3, clearcoat: 1 }));
      sac.position.copy(this.surf(0.42, -Math.PI / 2, 0.85)); sac.scale.set(0.8, 0.7, 1.2);
      this.root.add(sac);
    }
    if (f.has('gills')) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5affd8').multiplyScalar(1.8) });
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const p = this.surf(0.16 + i * 0.03, s > 0 ? -0.1 : Math.PI + 0.1, 1.0);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.01, o.R * 0.5, 0.015), mat);
        m.position.copy(p); this.root.add(m);
      }
    }
    if (f.has('whip')) {
      const wl = Math.min(o.L * 0.55, 1.3);
      const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -o.L / 2 + 0.05), new THREE.Vector3(0.05, 0.03, -o.L / 2 - wl * 0.5), new THREE.Vector3(-0.04, -0.02, -o.L / 2 - wl)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(tail, 20, 0.012, 5), new THREE.MeshStandardMaterial({ color: o.fin, roughness: 0.4 })));
    }
    if (f.has('regen')) { this.bodyMat.iridescence = 1; this.bodyMat.iridescenceIOR = 1.8; }
    if (f.has('slime')) { this.bodyMat.clearcoat = 1; this.bodyMat.clearcoatRoughness = 0.05; this.bodyMat.iridescence = 1; }
    if (f.has('sucker') && this.form !== 'parasite') {
      const d = new THREE.Mesh(new THREE.TorusGeometry(o.R * 0.35, o.R * 0.08, 8, 20), new THREE.MeshPhysicalMaterial({ color: '#c86a7a', roughness: 0.4 }));
      d.position.set(0, -o.R * 0.35, o.L / 2 - 0.1); d.rotation.x = Math.PI / 2.4;
      this.root.add(d);
    }
    // ---- органы морского дерева ----
    if (f.has('fangs')) {
      const mat = new THREE.MeshPhysicalMaterial({ color: '#fffaf0', roughness: 0.2, clearcoat: 1 });
      for (const s of [-1, 1]) { const c = add(new THREE.ConeGeometry(o.R * 0.09, o.R * 0.85, 8), mat, new THREE.Vector3(s * o.R * 0.3 * o.w, -o.R * 0.12, o.L / 2 - 0.06)); c.rotation.x = Math.PI * 0.9; }
    }
    if (f.has('widejaw')) {
      const pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshPhysicalMaterial({ color: o.belly, roughness: 0.5, sheen: 0.5 }));
      pouch.scale.set(o.R * 0.55 * o.w, o.R * 0.42, o.L * 0.13); pouch.position.set(0, -o.R * 0.55, o.L * 0.36);
      this.root.add(pouch);
    }
    if (f.has('ambush')) {
      const mat = new THREE.MeshStandardMaterial({ color: '#2a2a1a', roughness: 0.9 });
      for (let i = 0; i < 14; i++) { const p = this.surf(0.15 + (i % 7) * 0.1, Math.PI / 2 + (i < 7 ? 0.5 : -0.5), 1.0); const m = add(new THREE.SphereGeometry(o.R * 0.08, 8, 6), mat, p); m.scale.y = 0.3; }
    }
    if (f.has('volley')) dots('#fffbe0', 10, -0.15, 1.0, 0.03);
    if (f.has('decoy') && this.form === 'light') {
      const stalk = new THREE.CatmullRomCurve3([this.surf(0.15, Math.PI / 2, 0.9), new THREE.Vector3(o.R * 0.5, o.R * 2.6, o.L * 0.2), new THREE.Vector3(o.R * 0.8, o.R * 2.8, o.L * 0.55)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(stalk, 14, 0.015, 5), new THREE.MeshStandardMaterial({ color: '#5a2a4a', roughness: 0.5 })));
      const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe8a0').multiplyScalar(3) }));
      b2.position.copy(stalk.getPoint(1)); this.root.add(b2);
    }
    if (f.has('glowink')) {
      const sac = new THREE.Mesh(new THREE.SphereGeometry(o.R * 0.32, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#5affe8').multiplyScalar(1.6) }));
      sac.position.copy(this.surf(0.42, -Math.PI / 2, 0.85)); sac.scale.set(0.8, 0.7, 1.2); this.root.add(sac);
    }
    if (f.has('abysseye')) this.u.uGlow.value = Math.max(this.u.uGlow.value, 0.35);
    const backCones = (color, n, len, emissive) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: new THREE.Color(emissive || '#000000'), emissiveIntensity: emissive ? 0.6 : 0 });
      for (let i = 0; i < n; i++) for (const a of [Math.PI / 2, 0.9, Math.PI - 0.9]) { const p = this.surf(0.22 + i * (0.5 / n), a, 0.97); add(new THREE.ConeGeometry(o.R * 0.06, o.R * len, 5), mat, p, p.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), -0.3))); }
    };
    if (f.has('spikeshell')) backCones('#e8dcb8', 6, 0.55);
    if (f.has('frost')) backCones('#e8fbff', 5, 0.45, '#6ad8ff');
    if (f.has('ram')) {
      const crest = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#d8c8a0', roughness: 0.4, clearcoat: 0.6 }));
      crest.scale.set(o.R * 0.75 * o.w, o.R * 0.5, o.R * 0.7); crest.position.copy(this.surf(0.08, Math.PI / 2, 0.75)); crest.rotation.x = -0.4;
      this.root.add(crest);
    }
    if ((f.has('rock') || f.has('stonearmor')) && !f.has('plates')) {
      const plate = new THREE.MeshPhysicalMaterial({ color: f.has('stonearmor') ? '#4a4844' : '#8a8676', roughness: 0.9 });
      const geo = new THREE.IcosahedronGeometry(1, 0);
      for (let i = 0; i < 8; i++) for (const a of [Math.PI / 2, 0.7, Math.PI - 0.7]) { const m = new THREE.Mesh(geo, plate); m.position.copy(this.surf(0.16 + i * 0.08, a, 0.95)); m.scale.set(o.R * 0.2, o.R * 0.1, o.R * 0.24); m.rotation.set(i, a, 0); this.root.add(m); }
    }
    if (f.has('leader')) {
      const mat = new THREE.MeshStandardMaterial({ color: '#ffd24a', roughness: 0.3, emissive: new THREE.Color('#6a4a00'), emissiveIntensity: 0.6 });
      for (let i = 0; i < 4; i++) { const p = this.surf(0.06 + i * 0.035, Math.PI / 2, 0.95); add(new THREE.ConeGeometry(o.R * 0.07, o.R * (0.7 - i * 0.1), 5), mat, p, p.clone().add(new THREE.Vector3(0, 1, -0.2))); }
    }
    if (f.has('glitter') || f.has('livingshield')) { this.bodyMat.iridescence = 1; this.bodyMat.iridescenceIOR = 2; this.bodyMat.clearcoat = 1; this.bodyMat.metalness = 0.35; }
    if (f.has('keen')) { this.u.uPattern.value = 1; this.u.uGlow.value = Math.max(this.u.uGlow.value, 0.3); }
    if (f.has('iceskin') || f.has('deepvoice')) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(f.has('deepvoice') ? '#c08aff' : '#bff6ff').multiplyScalar(1.8) });
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.01, o.R * 0.55, 0.015), mat); m.position.copy(this.surf(0.07 + i * 0.025, s > 0 ? -0.1 : Math.PI + 0.1, 1.0)); this.root.add(m); }
    }
    if (f.has('acidspit')) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8ff4a').multiplyScalar(1.5) });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(new THREE.SphereGeometry(o.R * 0.06, 8, 6), mat, new THREE.Vector3(Math.cos(a) * o.R * 0.3, Math.sin(a) * o.R * 0.3 - o.R * 0.1, o.L / 2 + 0.02)); }
    }
    if (f.has('puppet') || f.has('leech')) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(o.R * (f.has('puppet') ? 0.55 : 0.42), o.R * 0.09, 8, 24), new THREE.MeshPhysicalMaterial({ color: f.has('leech') ? '#c8283a' : '#a86a7a', roughness: 0.4 }));
      ring.position.set(0, 0, o.L / 2 + 0.01); this.root.add(ring);
    }
    if (f.has('ovipositor')) {
      const tube = new THREE.CatmullRomCurve3([this.surf(0.7, -Math.PI / 2, 0.9), new THREE.Vector3(0, -o.R * 1.1, -o.L * 0.3), new THREE.Vector3(0, -o.R * 1.4, -o.L * 0.4)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(tube, 12, o.R * 0.06, 6), new THREE.MeshStandardMaterial({ color: '#c89aa0', roughness: 0.5 })));
    }
    if (f.has('blight')) { dots('#b060ff', 9, 0.4, 0.99, 0.022); this.u.uGlow.value = Math.max(this.u.uGlow.value, 0.25); }
    if (f.has('cold') && this.form !== 'cold') {
      const frill = new THREE.MeshPhysicalMaterial({ color: '#bff6ff', roughness: 0.2, transparent: true, opacity: 0.7, clearcoat: 1 });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const p = this.surf(0.1, a, 1); add(new THREE.ConeGeometry(0.03, o.R * 0.9, 4), frill, p, p.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), -0.8))); }
    }
  }

  setScale(s) { this.root.scale.setScalar(s); }

  // рана со стороны удара: from — точка в мире, откуда кусали
  wound(from, strength = 1) {
    this.object.updateMatrixWorld(true);
    const v = this.root.worldToLocal(from.clone());
    const o = this.o;
    const t = Math.max(0.1, Math.min(0.78, 0.5 - v.z / o.L + (Math.random() - 0.5) * 0.12));
    const a = Math.atan2(v.y / (o.h || 1), v.x / (o.w || 1)) + (Math.random() - 0.5) * 0.6;
    this.wounds = this.wounds || [];
    if (this.wounds.length >= 6) this.wounds.shift();
    this.wounds.push({ t, a, s: 0.07 + Math.random() * 0.03, w: Math.min(1, strength) });
    this.syncWounds();
  }
  clearWounds() { this.wounds = []; this.syncWounds(); }
  // заживление: раны бледнеют и исчезают
  healWounds(k) {
    if (!this.wounds?.length) return;
    for (const w of this.wounds) w.w -= k;
    this.wounds = this.wounds.filter((w) => w.w > 0);
    this.syncWounds();
  }
  syncWounds() {
    const arr = this.u.uWounds.value;
    for (let i = 0; i < 6; i++) { const w = this.wounds?.[i]; arr[i].set(w ? w.t : 0, w ? w.a : 0, w ? w.s : 0, w ? w.w : 0); }
  }
  get wounded() { return this.wounds?.length || 0; }

  // speed — скорость плавания (0..1+), turn — скорость поворота
  update(dt, speed = 0.5, turn = 0) {
    this.time += dt * (0.6 + Math.min(1.6, speed) * this.o.swimK * 1.2);
    this.u.uTime.value = this.time;
    this.u.uAmp.value = this.o.amp * (0.55 + Math.min(1.3, speed) * 0.6);
    this.u.uTurn.value += (Math.max(-1, Math.min(1, turn)) - this.u.uTurn.value) * Math.min(1, dt * 6);
    this.state.bite = Math.max(0, this.state.bite - dt * 2.2);
    this.u.uBite.value = Math.sin(this.state.bite * Math.PI);
    this.state.hurt = Math.max(0, this.state.hurt - dt * 5);
    this.u.uHurt.value = this.state.hurt;
    // рост мутации: тело светится и пульсирует
    if (this.glow0 === undefined) this.glow0 = this.u.uGlow.value;
    if (this.state.grow > 0) {
      this.state.grow = Math.max(0, this.state.grow - dt * 0.55);
      this.u.uGlow.value = this.glow0 + this.state.grow * (2 + Math.sin(this.time * 9) * 0.8);
    } else if (this.u.uGlow.value !== this.glow0) this.u.uGlow.value = this.glow0;
    if (this.lure) this.lure.position.y += Math.sin(this.time * 2) * 0.0015;
  }

  dispose() {
    this.root.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); } });
    this.bodyMat.dispose(); this.finMat.dispose();
  }
}
