import * as THREE from 'three';
import { NOISE3 } from '../render/glsl.js';

// Объёмная живая клетка: колышущаяся мембрана, цитоплазма, ядро, органеллы
// и детали мутаций с собственной анимацией. Вперёд — локальная ось +Z.

const R = 1; // радиус в локальных единицах; итоговый размер задаётся масштабом группы

// ---------- материалы ----------

function membraneMaterial(opts) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: new THREE.Color(opts.inner) },
      uRim: { value: new THREE.Color(opts.rim) },
      uWobble: { value: 1 },
      uStretch: { value: 0 },
      uVelDir: { value: new THREE.Vector3(0, 0, 1) },
      uThick: { value: 0 },
      uSpots: { value: 0 },
      uAcid: { value: 0 },
      uCold: { value: 0 },
      uGlow: { value: 0 },
      uHurt: { value: 0 },
      uWounds: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uPulse: { value: 0 },
      uAge: { value: 0 },
      uSeed: { value: opts.seed || 0 },
      uLight: { value: new THREE.Vector3(0.3, 1, 0.4).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uWobble, uStretch, uPulse, uSeed;
      uniform vec3 uVelDir;
      varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
      ${NOISE3}
      void main(){
        vec3 p = position;
        vec3 n = normalize(position);
        float w = snoise(n*1.7 + vec3(uSeed, uTime*0.45, 0.0)) * 0.075 + snoise(n*4.2 + vec3(0.0, uTime*0.9, uSeed)) * 0.022;
        p *= 1.0 + w*uWobble + uPulse*0.06*sin(uTime*18.0);
        // вытягивание по направлению движения, нос чуть шире хвоста
        vec3 d = normalize(uVelDir);
        float along = dot(p, d);
        p += d * along * uStretch * 0.32;
        p -= (p - d*along) * uStretch * 0.12;
        p += d * smoothstep(-0.2, 1.0, along) * uStretch * 0.05;
        vLocal = p;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * n);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uThick, uSpots, uAcid, uCold, uGlow, uHurt, uAge;
      uniform vec3 uInner, uRim, uLight;
      uniform vec4 uWounds[4];
      varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
      ${NOISE3}
      void main(){
        vec3 N = normalize(vN), V = normalize(vV);
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);
        // мелкая «клеточная» фактура оболочки
        float cellTex = snoise(vLocal*7.0 + vec3(0.0, uTime*0.2, 0.0));
        float veins = smoothstep(0.06, 0.0, abs(snoise(vLocal*3.0 + uTime*0.05)));
        vec3 rim = uRim;
        rim = mix(rim, vec3(0.75, 1.0, 0.25), uAcid * (0.6 + 0.4*sin(uTime*3.0 + vLocal.y*8.0)));
        rim = mix(rim, vec3(0.55, 0.8, 1.0), uCold * 0.6);
        rim = mix(rim, vec3(0.45, 0.95, 1.0), uGlow * 0.5);
        vec3 inner = mix(uInner, uInner*0.55, uThick*0.6);
        vec3 col = inner * (0.45 + 0.2*cellTex) + rim * fres * (0.75 + uThick*0.4 + uGlow*1.1);
        col += rim * veins * 0.18;
        // пятна узора «Зов родни»
        float spot = smoothstep(0.55, 0.7, snoise(normalize(vLocal)*3.2 + 11.0));
        col = mix(col, vec3(1.0, 0.85, 0.55)*1.4, spot * uSpots * 0.65);
        // блик
        vec3 L = normalize(uLight);
        float spec = pow(max(dot(reflect(-L, N), V), 0.0), 36.0);
        col += vec3(1.0) * spec * 0.4;
        // старость — тусклее, ранение — красная вспышка
        col = mix(col, vec3(dot(col, vec3(0.33))), uAge*0.45);
        col = mix(col, vec3(1.0, 0.75, 0.7), uHurt * 0.5);
        // разрывы оболочки: тёмно-красная рваная трещина и синяк вокруг
        float tearA = 0.0;
        vec3 nl = normalize(vLocal);
        for (int i = 0; i < 4; i++) {
          vec4 w = uWounds[i];
          if (w.w <= 0.0) continue;
          float m = dot(nl, normalize(w.xyz));
          if (m < 0.8) continue;
          float cap = smoothstep(0.8, 0.97, m);
          float crack = smoothstep(0.09, 0.0, abs(snoise(vLocal * 6.0 + w.xyz * 9.0))) * smoothstep(0.84, 0.95, m);
          col = mix(col, col * vec3(0.6, 0.3, 0.3), cap * 0.6 * w.w);
          col = mix(col, vec3(0.45, 0.02, 0.03), crack * w.w);
          tearA = max(tearA, (crack * 0.6 + cap * 0.15) * w.w);
        }
        float a = clamp(0.1 + fres*0.72 + uThick*0.16 + veins*0.05 + spot*uSpots*0.3 + tearA, 0.0, 0.95);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

// Стандартный материал, в который встраивается волнообразное движение (жгутики, реснички).
function waveMaterial(params, inject) {
  const mat = new THREE.MeshStandardMaterial(params);
  const uniforms = { uTime: { value: 0 }, uAmp: { value: 1 }, uFreq: { value: 6 } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uAmp; uniform float uFreq;\n' + (inject.head || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + inject.body);
  };
  mat.customProgramCacheKey = () => inject.key;
  mat.userData.u = uniforms;
  return mat;
}

const chitin = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.2, emissive: new THREE.Color(color).multiplyScalar(0.08) });

// ---------- детали мутаций ----------

function makeFlagellum(len = 1.9, offsetX = 0, phase = 0) {
  const geo = new THREE.CylinderGeometry(0.006, 0.07, len, 10, 48);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -len / 2);
  const mat = waveMaterial(
    { color: '#bfe9ff', roughness: 0.35, emissive: new THREE.Color('#2a6b8a'), emissiveIntensity: 0.6 },
    {
      key: 'flag',
      head: 'uniform float uLen; uniform float uPhase;',
      body: `
        float s = clamp(-transformed.z / uLen, 0.0, 1.0);
        float ph = s*7.5 - uTime*uFreq + uPhase;
        transformed.x += sin(ph) * 0.42 * uAmp * s;
        transformed.y += cos(ph*0.7) * 0.12 * uAmp * s;
      `,
    }
  );
  mat.userData.u.uLen = { value: len };
  mat.userData.u.uPhase = { value: phase };
  const m = new THREE.Mesh(geo, mat);
  m.position.set(offsetX, 0, -R * 0.93);
  return {
    object: m,
    update(t, st) {
      const u = mat.userData.u;
      u.uTime.value = t;
      u.uFreq.value = 5 + st.speed * 12;
      u.uAmp.value = 0.55 + st.speed * 0.6;
    },
  };
}

function makeCilia(count = 44) {
  const len = 0.24;
  const geo = new THREE.CylinderGeometry(0.004, 0.016, len, 5, 6);
  geo.translate(0, len / 2, 0);
  const phases = new Float32Array(count);
  const mat = waveMaterial(
    { color: '#d8f4ff', roughness: 0.5, emissive: new THREE.Color('#3b7f9a'), emissiveIntensity: 0.7 },
    {
      key: 'cilia',
      head: 'attribute float aPhase;',
      body: `
        float s = clamp(transformed.y / 0.24, 0.0, 1.0);
        transformed.z += sin(aPhase*6.0 - uTime*uFreq) * 0.1 * s*s * uAmp;
        transformed.x += cos(aPhase*6.0 - uTime*uFreq) * 0.03 * s*s * uAmp;
      `,
    }
  );
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const ring = i % 2 === 0 ? 0 : 0.28;
    const dir = new THREE.Vector3(Math.sin(a), ring * (i % 4 === 1 ? 1 : -1), Math.cos(a)).normalize();
    d.position.copy(dir).multiplyScalar(R * 0.97);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    phases[i] = a;
  }
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  return {
    object: mesh,
    update(t, st) {
      const u = mat.userData.u;
      u.uTime.value = t;
      u.uFreq.value = 6 + st.speed * 10;
      u.uAmp.value = 0.6 + st.speed * 0.6;
    },
  };
}

function hornGeometry(len, radius, bend) {
  const geo = new THREE.CylinderGeometry(0.008, radius, len, 12, 20);
  geo.translate(0, len / 2, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / len;
    p.setX(i, p.getX(i) + y * y * bend);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeJaws(sharp = false) {
  const g = new THREE.Group();
  const scale = sharp ? 1.45 : 1;
  const mat = chitin(sharp ? '#f2c9a0' : '#efe2c4');
  if (sharp) { mat.emissive = new THREE.Color('#5a1a10'); }
  const geo = hornGeometry(0.55 * scale, 0.085 * scale, -0.22 * scale);
  const left = new THREE.Mesh(geo, mat);
  const right = new THREE.Mesh(geo, mat);
  right.scale.x = -1;
  // основание — спереди, рога смотрят вперёд (+Z) и загибаются внутрь
  for (const [m, sx] of [[left, 1], [right, -1]]) {
    m.rotation.x = Math.PI / 2;
    m.position.set(0.24 * sx, -0.05, R * 0.82);
    g.add(m);
  }
  if (sharp) {
    // зубцы
    const tooth = new THREE.ConeGeometry(0.028, 0.1, 6);
    for (const [m, sx] of [[left, 1], [right, -1]]) {
      for (let k = 1; k <= 3; k++) {
        const t = new THREE.Mesh(tooth, mat);
        t.position.set(-0.03 * sx + (k * k) * 0.004 * -sx, 0.18 * k * scale * 0.9, 0);
        t.rotation.z = (Math.PI / 2) * sx;
        m.add(t);
      }
    }
  }
  return {
    object: g,
    update(t, st) {
      const open = 0.25 + Math.max(st.bite, 0.12 + Math.sin(t * 3) * 0.06);
      left.rotation.y = -open * 0.6;
      right.rotation.y = open * 0.6;
    },
  };
}

function fibSphere(n) {
  const pts = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    pts.push(new THREE.Vector3(Math.cos(i * g) * r, y, Math.sin(i * g) * r));
  }
  return pts;
}

function makeSpikes() {
  const pts = fibSphere(40).filter((p) => p.z < 0.75); // не перед «лицом»
  const geo = new THREE.ConeGeometry(0.045, 0.34, 8);
  geo.translate(0, 0.17, 0);
  const mat = chitin('#c98f4a');
  mat.emissive = new THREE.Color('#3a1c06');
  const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
  const d = new THREE.Object3D();
  pts.forEach((p, i) => {
    d.position.copy(p).multiplyScalar(R * 0.95);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p);
    d.scale.setScalar(0.8 + ((i * 37) % 10) / 20);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  return { object: mesh, update(t, st) { mesh.scale.setScalar(1 + st.hurt * 0.15); } };
}

function makeEye() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#d11f2c', roughness: 0.15, clearcoat: 1, emissive: new THREE.Color('#5a0008') }));
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.0, transmission: 0, clearcoat: 1, emissive: new THREE.Color('#ffb0a0'), emissiveIntensity: 0.6 }));
  lens.position.set(0, 0.03, 0.07);
  g.add(ball, lens);
  g.position.set(0.18, R * 0.5, R * 0.72);
  return { object: g, update(t) { g.rotation.y = Math.sin(t * 0.7) * 0.25; } };
}

function makeSucker() {
  const len = 0.7;
  const geo = new THREE.CylinderGeometry(0.06, 0.12, len, 16, 24);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, len / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const ring = 1 + Math.max(0, Math.sin(z * 40)) * 0.12;
    p.setX(i, p.getX(i) * ring); p.setY(i, p.getY(i) * ring);
  }
  geo.computeVertexNormals();
  const mat = waveMaterial(
    { color: '#ff8fb5', roughness: 0.35, emissive: new THREE.Color('#5a1030') },
    { key: 'sucker', body: 'float s = clamp(transformed.z/0.7,0.0,1.0); transformed.x += sin(uTime*2.5 + s*3.0)*0.08*s*uAmp; transformed.y += cos(uTime*2.0 + s*2.0)*0.05*s*uAmp;' }
  );
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, -0.12, R * 0.85);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 8, 18), new THREE.MeshStandardMaterial({ color: '#ff5c8a', emissive: new THREE.Color('#8a0a35') }));
  mouth.position.z = len;
  m.add(mouth);
  return { object: m, update(t, st) { mat.userData.u.uTime.value = t; mat.userData.u.uAmp.value = 1 + st.bite * 2; } };
}

// Щупальца хваталки: четыре гибких отростка спереди, хватают добычу.
function makeTentacles() {
  const g = new THREE.Group();
  const len = 1.5;
  const items = [];
  for (let i = 0; i < 4; i++) {
    const geo = new THREE.CylinderGeometry(0.012, 0.075, len, 10, 32);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, len / 2);
    const mat = waveMaterial(
      { color: '#ff7a96', roughness: 0.4, emissive: new THREE.Color('#5a0a20'), emissiveIntensity: 0.8 },
      {
        key: 'tent',
        head: 'uniform float uPhase; uniform float uReach;',
        body: `
          float s = clamp(transformed.z / 1.5, 0.0, 1.0);
          transformed.z *= uReach;
          float ph = s*4.0 - uTime*uFreq + uPhase;
          transformed.x += sin(ph) * 0.28 * s * uAmp;
          transformed.y += cos(ph*0.8) * 0.16 * s * uAmp;
          // кончик загибается внутрь — хватательное движение
          transformed.x -= sign(uPhase - 3.0) * s*s*0.3*(1.0 - uAmp*0.6);
        `,
      }
    );
    mat.userData.u.uPhase = { value: i * 1.6 };
    mat.userData.u.uReach = { value: 1 };
    const m = new THREE.Mesh(geo, mat);
    const a = (i - 1.5) * 0.42;
    m.position.set(Math.sin(a) * 0.55, (i % 2 ? 0.12 : -0.12), R * 0.82);
    m.rotation.y = a * 0.7;
    g.add(m);
    items.push(mat);
  }
  return {
    object: g,
    update(t, st) {
      for (const mat of items) {
        const u = mat.userData.u;
        u.uTime.value = t;
        u.uFreq.value = 2.5 + st.speed * 5;
        u.uAmp.value = 0.6 + st.bite * 0.8;
        u.uReach.value = 1 + st.bite * 0.45;
      }
    },
  };
}

function makeInnerSwarm(count, geo, mat, radius, speed) {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const seeds = [];
  for (let i = 0; i < count; i++) seeds.push([Math.random() * 100, Math.random() * 100, Math.random() * 100, 0.4 + Math.random() * 0.6]);
  const d = new THREE.Object3D();
  return {
    object: mesh,
    update(t) {
      for (let i = 0; i < count; i++) {
        const [a, b, c, r] = seeds[i];
        const tt = t * speed;
        d.position.set(Math.sin(tt + a) * Math.cos(tt * 0.7 + b), Math.sin(tt * 0.9 + c) * 0.45, Math.cos(tt * 0.8 + a) * Math.sin(tt * 0.6 + c)).multiplyScalar(radius * r);
        d.rotation.set(tt + a, tt * 1.3 + b, c);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function makeHalo(color = '#6fe8ff') {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uStr: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uTime; uniform float uStr;
      void main(){ float r = length(vUv-0.5)*2.0; float a = exp(-r*3.2)*0.55*uStr*(0.85+0.15*sin(uTime*2.0)); gl_FragColor = vec4(uColor*a, a); }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), mat);
  m.renderOrder = -1;
  return { object: m, mat, update(t) { mat.uniforms.uTime.value = t; } };
}

// ---------- сама клетка ----------

export const PALETTES = {
  player: { inner: '#3fb6a8', rim: '#a8fff0', nucleus: '#6b4bd6' },
  garr:   { inner: '#a8352c', rim: '#ff9a7a', nucleus: '#4a1010' },
  silve:  { inner: '#cfd8ff', rim: '#ffffff', nucleus: '#8b9cff' },
  ardan:  { inner: '#2f6fd6', rim: '#9fd0ff', nucleus: '#1b2f7a' },
  tzarra: { inner: '#2f8a4e', rim: '#a6f0a0', nucleus: '#1f4a1a' },
  morg:   { inner: '#2a1238', rim: '#b06cff', nucleus: '#09030f' },
  bubbler: { inner: '#b56fd1', rim: '#ffc4f4', nucleus: '#5b2a8a' },
  thorn:  { inner: '#8a6a2a', rim: '#ffd27a', nucleus: '#3a2408' },
  grabber: { inner: '#6a1030', rim: '#ff5c7a', nucleus: '#1a0208' },
  ink:    { inner: '#1a2350', rim: '#6f7cff', nucleus: '#05081a' },
};

export class CellBody {
  constructor(palette = PALETTES.player, seed = Math.random() * 10, opts = {}) {
    const detail = opts.detail ?? 5;
    this.group = new THREE.Group();   // позиция и поворот в мире
    this.root = new THREE.Group();    // масштаб
    this.group.add(this.root);
    this.palette = palette;
    this.parts = {};
    this.state = { speed: 0, bite: 0, hurt: 0, velLocal: new THREE.Vector3(0, 0, 1) };
    this.time = seed;

    // цитоплазма — мягкий объём изнутри
    this.cyto = new THREE.Mesh(
      new THREE.SphereGeometry(R * 0.93, 32, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.inner).multiplyScalar(0.3), transparent: true, opacity: 0.55, side: THREE.BackSide, depthWrite: false })
    );
    this.root.add(this.cyto);

    // ядро
    const nucGeo = new THREE.IcosahedronGeometry(0.34, 4);
    const np = nucGeo.attributes.position;
    for (let i = 0; i < np.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(np, i);
      const k = 1 + Math.sin(v.x * 9 + seed) * Math.sin(v.y * 8) * Math.sin(v.z * 7) * 0.08;
      v.multiplyScalar(k);
      np.setXYZ(i, v.x, v.y, v.z);
    }
    nucGeo.computeVertexNormals();
    this.nucleus = new THREE.Mesh(nucGeo, new THREE.MeshPhysicalMaterial({ color: palette.nucleus, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, emissive: new THREE.Color(palette.nucleus).multiplyScalar(0.25), sheen: 0.6, sheenColor: new THREE.Color('#c9b8ff') }));
    this.nucleus.position.set(-0.08, 0.05, -0.12);
    this.root.add(this.nucleus);
    const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: '#d9c8ff', emissive: new THREE.Color(palette.rim), emissiveIntensity: 0.35 }));
    nucleolus.position.set(0.1, 0.18, 0.12);
    this.nucleus.add(nucleolus);

    // митохондрии
    const mito = makeInnerSwarm(9, new THREE.CapsuleGeometry(0.045, 0.13, 4, 8), new THREE.MeshStandardMaterial({ color: '#ff9b6a', roughness: 0.4, emissive: new THREE.Color('#7a2a10'), emissiveIntensity: 0.6 }), 0.68, 0.35);
    this.root.add(mito.object);
    this.inner = [mito];

    // мембрана
    this.membrane = new THREE.Mesh(new THREE.IcosahedronGeometry(R, detail), membraneMaterial({ inner: palette.inner, rim: palette.rim, seed }));
    this.membrane.renderOrder = 2;
    this.root.add(this.membrane);
    this.mu = this.membrane.material.uniforms;

    this.halo = makeHalo(palette.rim);
    this.halo.mat.uniforms.uStr.value = 0.14;
    this.root.add(this.halo.object);
  }

  get object() { return this.group; }

  setScale(s) { this.root.scale.setScalar(s); }

  // разрыв оболочки со стороны удара
  wound(from, strength = 1) {
    this.group.updateMatrixWorld(true);
    const v = this.root.worldToLocal(from.clone());
    v.y = Math.max(v.y, 0.4); // сверху камера — рану видно
    v.x += (Math.random() - 0.5) * 0.4; v.z += (Math.random() - 0.5) * 0.4;
    this.wounds = this.wounds || [];
    if (this.wounds.length >= 4) this.wounds.shift();
    this.wounds.push({ d: v.normalize(), w: Math.min(1, strength) });
    this.syncWounds();
  }
  clearWounds() { this.wounds = []; this.syncWounds(); }
  healWounds(k) {
    if (!this.wounds?.length) return;
    for (const w of this.wounds) w.w -= k;
    this.wounds = this.wounds.filter((w) => w.w > 0);
    this.syncWounds();
  }
  syncWounds() {
    const arr = this.mu.uWounds.value;
    for (let i = 0; i < 4; i++) { const w = this.wounds?.[i]; if (w) arr[i].set(w.d.x, w.d.y, w.d.z, w.w); else arr[i].set(0, 1, 0, 0); }
  }
  get wounded() { return this.wounds?.length || 0; }

  // Набор мутаций (id и количество для накопительных)
  setMutations(list) {
    const has = (id) => list.filter((m) => m === id).length;
    const want = new Set();
    const ensure = (key, factory) => {
      want.add(key);
      if (!this.parts[key]) {
        const p = factory();
        this.parts[key] = p;
        this.root.add(p.object);
        p.grow = 0; // анимация «прорастания»
      }
    };
    if (has('flagellum')) ensure('flagellum', () => makeFlagellum(1.9, has('dash') ? 0.18 : 0));
    if (has('dash')) ensure('dash', () => makeFlagellum(1.6, -0.2, 1.7));
    if (has('cilia')) ensure('cilia', () => makeCilia());
    if (has('tentacles')) ensure('tentacles', () => makeTentacles());
    if (has('jaw') && !has('sharp_jaw')) ensure('jaw', () => makeJaws(false));
    if (has('sharp_jaw')) ensure('sharp_jaw', () => makeJaws(true));
    if (has('spikes')) ensure('spikes', () => makeSpikes());
    if (has('eyespot')) ensure('eyespot', () => makeEye());
    if (has('sucker')) ensure('sucker', () => makeSucker());
    if (has('chloroplasts')) ensure('chloroplasts', () => makeInnerSwarm(11, new THREE.SphereGeometry(0.08, 12, 8).scale(1, 0.55, 0.7), new THREE.MeshStandardMaterial({ color: '#5cff7a', emissive: new THREE.Color('#1f9a2c'), emissiveIntensity: 1.1, roughness: 0.4 }), 0.62, 0.22));
    if (has('vacuole')) ensure('vacuole', () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#bff3ff', roughness: 0.05, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false }));
      m.position.set(0.3, -0.1, 0.25);
      return { object: m, update(t) { m.scale.setScalar(1 + Math.sin(t * 1.2) * 0.05); } };
    });
    if (has('longlife')) ensure('longlife', () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.8) }));
      m.position.set(-0.08, 0.05, -0.12);
      return { object: m, update(t) { m.scale.setScalar(0.8 + (Math.sin(t * 0.9) * 0.5 + 0.5) * 0.6); } };
    });
    if (has('slime')) ensure('slime', () => {
      const mat = membraneMaterial({ inner: '#000000', rim: '#d0fff8', seed: 3 });
      mat.uniforms.uWobble.value = 1.6;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 1.09, 4), mat);
      m.renderOrder = 3;
      return { object: m, mat, update(t, st) { mat.uniforms.uTime.value = t * 1.3; mat.uniforms.uStretch.value = st.stretch; mat.uniforms.uVelDir.value.copy(st.velLocal); } };
    });

    for (const key of Object.keys(this.parts)) {
      if (!want.has(key)) { this.root.remove(this.parts[key].object); delete this.parts[key]; }
    }

    // мутации, которые меняют саму мембрану
    this.mu.uThick.value = Math.min(has('dense') * 0.45, 1);
    this.mu.uSpots.value = has('kin') ? 1 : 0;
    this.mu.uAcid.value = has('acid') ? 1 : 0;
    this.mu.uCold.value = has('cold') ? 1 : 0;
    this.mu.uGlow.value = has('glow') ? 1 : 0;
    this.halo.mat.uniforms.uStr.value = has('glow') ? 0.8 : 0.14;
    if (has('glow')) this.halo.mat.uniforms.uColor.value.set('#6fe8ff');
  }

  // Короткая анимация «прорастания» новой детали
  sprout(id) {
    const p = this.parts[id] || this.parts[id === 'sharp_jaw' ? 'sharp_jaw' : id];
    if (p) p.grow = 0.001;
    this.mu.uPulse.value = 1;
  }

  // velocityWorld — скорость в мире (Vector3), speed01 — 0..1
  update(dt, velocityWorld, speed01, opts = {}) {
    this.time += dt;
    const t = this.time;
    const st = this.state;
    st.speed += (speed01 - st.speed) * Math.min(1, dt * 6);
    st.bite = Math.max(0, st.bite - dt * 3);
    st.hurt = Math.max(0, st.hurt - dt * 2.5);
    // скорость в локальных координатах (для вытягивания мембраны)
    const inv = this.group.quaternion.clone().invert();
    const vl = velocityWorld.clone().applyQuaternion(inv);
    if (vl.lengthSq() > 0.0001) st.velLocal.lerp(vl.normalize(), Math.min(1, dt * 8)).normalize();
    st.stretch = Math.min(1, st.speed);

    const mu = this.mu;
    mu.uTime.value = t;
    mu.uStretch.value = st.stretch;
    mu.uVelDir.value.copy(st.velLocal);
    mu.uHurt.value = st.hurt * 0.6;
    mu.uPulse.value = Math.max(0, mu.uPulse.value - dt * 1.5);
    mu.uAge.value = opts.age || 0;
    this.halo.update(t);

    // ядро слегка плавает
    this.nucleus.position.y = 0.05 + Math.sin(t * 0.8) * 0.03;
    this.nucleus.rotation.y += dt * 0.15;
    for (const s of this.inner) s.update(t);
    for (const key in this.parts) {
      const p = this.parts[key];
      p.update(t, st);
      if (p.grow > 0 && p.grow < 1) {
        p.grow = Math.min(1, p.grow + dt * 1.4);
        const e = 1 - Math.pow(1 - p.grow, 3);
        p.object.scale.setScalar(Math.max(0.001, e * (1 + Math.sin(p.grow * Math.PI) * 0.25)));
      }
    }
  }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); });
  }
}
