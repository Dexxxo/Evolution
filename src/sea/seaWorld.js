import * as THREE from 'three';
import { NOISE3, CAUSTICS } from '../render/glsl.js';
import { Rng, makeNoise2D } from '../core/random.js';
import { buildTharax } from './bones.js';

// Мир эпохи II «Безбрежье»: открытое море с зонами, дно, свет сверху, риф, водорослевый лес,
// Риф Костей, бездна. Север — -Z.

// масштаб карты: море стало почти вдвое шире (площадь ×3,3) — между зонами открытая вода для угодий,
// объектов и войн Домов. MAP_K растягивает расстановку, зоны растут меньше (ZR), чтобы между ними был простор
export const MAP_K = 1.8;
const K = MAP_K, ZR = 1.35;

export const SEA = {
  radius: 420,
  surfaceY: 26,
  zones: {
    shallows: { x: 0, z: 140 * K, r: 70 * ZR, name: 'Мелководье Восхода' },
    reef: { x: 140 * K, z: 10 * K, r: 70 * ZR, name: 'Коралловый риф' },
    kelp: { x: -140 * K, z: 0, r: 75 * ZR, name: 'Водорослевый лес' },
    bones: { x: 105 * K, z: -125 * K, r: 50, name: 'Риф Костей' },
    abyss: { x: 0, z: -200 * K, r: 90 * ZR, name: 'Синяя бездна' },
  },
};

export function seaZoneAt(x, z) {
  const Z = SEA.zones;
  const d = (k) => Math.hypot(x - Z[k].x, z - Z[k].z) / Z[k].r;
  if (z < -150 * K && d('bones') > 1) return 'abyss';
  let best = 'open', bd = 1;
  for (const k of ['shallows', 'reef', 'kelp', 'bones']) { const v = d(k); if (v < bd) { bd = v; best = k; } }
  return best;
}

const FOG = { shallows: '#1690b4', reef: '#127aa6', kelp: '#0e5a6a', bones: '#0d3c5c', abyss: '#04122a', open: '#0c6290' };

export class SeaWorld {
  constructor(q = { fronds: 1, particles: 1 }) {
    this.q = q;
    this.scene = new THREE.Scene();
    this.fogColor = new THREE.Color(FOG.shallows);
    this.scene.fog = new THREE.FogExp2(this.fogColor.clone(), 0.009);
    this.rng = new Rng(4242);
    this.noise = makeNoise2D(77);
    this.ticks = [];
    this.time = 0;
    const hemi = new THREE.HemisphereLight('#9fe2f2', '#0f2e36', 1.2);
    const sun = new THREE.DirectionalLight('#e8f6ff', 1.7);
    sun.position.set(30, 80, 20);
    this.scene.add(hemi, sun);
    this.hemi = hemi; this.sun = sun;
    this.solids = []; // твёрдое: кораллы, камни, кости — их надо оплывать
    this.buildDome();
    this.buildFloor();
    this.buildSurface();
    this.buildRays();
    this.buildKelp();
    this.buildShallowsLife();
    this.buildReef();
    this.buildBones();
    this.buildRocks();
    this.buildSnow();
  }

  // купол воды: светлая поверхность сверху, глубина темнеет вниз
  buildDome() {
    this.domeU = { uHorizon: { value: new THREE.Color(FOG.shallows) }, uTime: { value: 0 } };
    this.ticks.push(this.domeU);
    const m = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.domeU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 uHorizon; uniform float uTime; varying vec3 vD; ${NOISE3}
        void main(){
          float y = vD.y;
          vec3 up = mix(uHorizon, vec3(0.55, 0.92, 1.0), 0.75);
          vec3 down = uHorizon * 0.25;
          vec3 c = y > 0.0 ? mix(uHorizon, up, pow(y, 0.7)) : mix(uHorizon, down, pow(-y, 0.6));
          // мерцание солнца сквозь воду
          float sun = pow(max(0.0, dot(vD, normalize(vec3(0.3, 1.0, 0.2)))), 24.0);
          c += vec3(1.0, 0.98, 0.9) * sun * 0.6;
          c += up * 0.08 * (snoise(vD * 6.0 + vec3(0.0, uTime * 0.1, 0.0)) * 0.5 + 0.5) * smoothstep(0.2, 0.9, y);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    m.frustumCulled = false;
    m.renderOrder = -10;
    this.dome = m;
    this.scene.add(m);
  }

  // высота дна
  heightAt(x, z) {
    const n = this.noise;
    let h = -12 + n(x * 0.02, z * 0.02) * 2.5 + n(x * 0.07, z * 0.07) * 0.8;
    // мелководье выше, к северу дно уходит в бездну
    h += Math.max(0, (z - 60 * K) / (80 * K)) * 5;
    h -= Math.max(0, (-z - 120 * K) / (60 * K)) ** 1.6 * 22;
    // риф бугрится
    const Z = SEA.zones;
    const dr = Math.hypot(x - Z.reef.x, z - Z.reef.z) / Z.reef.r;
    if (dr < 1) h += (1 - dr) * 4 * (0.5 + 0.5 * n(x * 0.12, z * 0.12));
    const db = Math.hypot(x - Z.bones.x, z - Z.bones.z) / Z.bones.r;
    if (db < 1.2) h = Math.max(h, -16 + (1.2 - db) * 3);
    // край мира — высокие стены
    const r = Math.hypot(x, z);
    if (r > SEA.radius - 25) h += ((r - SEA.radius + 25) / 25) ** 2 * 18;
    return h;
  }

  buildFloor() {
    const size = SEA.radius * 2 + 60, seg = this.q.fronds < 0.5 ? 170 : 290;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.heightAt(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]);
    this.ticks.push(u);
    const Z = SEA.zones;
    const mat = new THREE.ShaderMaterial({
      fog: true, uniforms: u,
      vertexShader: `varying vec3 vW; varying vec3 vN;
        #include <fog_pars_vertex>
        void main(){
          vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vN = normal;
          vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; varying vec3 vW; varying vec3 vN;
        ${NOISE3}
        ${CAUSTICS}
        #include <fog_pars_fragment>
        float zone(vec2 p, vec2 c, float r){ return 1.0 - smoothstep(0.6, 1.0, length(p - c) / r); }
        void main(){
          vec2 p = vW.xz;
          float n = snoise(vec3(p * 0.08, 0.0)) * 0.5 + 0.5;
          float ripple = sin(p.x * 1.3 + snoise(vec3(p * 0.15, 1.0)) * 3.0) * 0.5 + 0.5;
          vec3 sand = mix(vec3(0.72, 0.62, 0.44), vec3(0.88, 0.78, 0.56), n) * (0.82 + ripple * 0.18);
          // тёмные пятна ила и зелёные заросли на песке
          float patchN = snoise(vec3(p * 0.05, 3.0)) * 0.5 + 0.5;
          sand = mix(sand, vec3(0.36, 0.5, 0.26), smoothstep(0.65, 0.85, patchN) * 0.45);
          sand = mix(sand, vec3(0.3, 0.26, 0.2), smoothstep(0.35, 0.2, patchN) * 0.5);
          vec3 rock = mix(vec3(0.42, 0.36, 0.38), vec3(0.62, 0.42, 0.46), n);
          vec3 mud = mix(vec3(0.16, 0.22, 0.14), vec3(0.24, 0.3, 0.18), n);
          vec3 deep = vec3(0.1, 0.14, 0.2);
          vec3 c = sand;
          c = mix(c, rock, zone(p, vec2(${Z.reef.x.toFixed(1)}, ${Z.reef.z.toFixed(1)}), ${Z.reef.r.toFixed(1)}) * 0.8);
          c = mix(c, mud, zone(p, vec2(${Z.kelp.x.toFixed(1)}, ${Z.kelp.z.toFixed(1)}), ${Z.kelp.r.toFixed(1)}) * 0.85);
          c = mix(c, vec3(0.55, 0.52, 0.48), zone(p, vec2(${Z.bones.x.toFixed(1)}, ${Z.bones.z.toFixed(1)}), ${Z.bones.r.toFixed(1)}) * 0.6);
          c = mix(c, deep, smoothstep(-16.0, -34.0, vW.y));
          float light = 0.35 + 0.65 * clamp(dot(normalize(vN), normalize(vec3(0.3, 1.0, 0.2))), 0.0, 1.0);
          // каустика ярче на мелководье
          float depthK = smoothstep(-30.0, -6.0, vW.y);
          float cs = caustics(p * 0.95, uTime * 1.1) * depthK;
          c *= light;
          // вода поглощает красный: дно синеет с глубиной
          c *= mix(vec3(0.4, 0.62, 0.8), vec3(0.78, 0.92, 0.96), depthK);
          // цвета заданы в sRGB — переводим в линейное пространство, как ждёт конвейер
          c = pow(c, vec3(2.2));
          c += vec3(0.45, 0.8, 0.85) * cs * 0.22;
          gl_FragColor = vec4(c, 1.0);
          #include <fog_fragment>
        }`,
    });
    this.floor = new THREE.Mesh(g, mat);
    this.scene.add(this.floor);
  }

  // поверхность воды снизу: мерцающее окно света
  buildSurface() {
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]);
    this.ticks.push(u);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 1, 1), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float uTime; varying vec3 vW; ${NOISE3}
        void main(){
          float n = snoise(vec3(vW.xz * 0.04, uTime * 0.12)) * 0.5 + 0.5;
          float n2 = snoise(vec3(vW.xz * 0.11, uTime * 0.2 + 3.0)) * 0.5 + 0.5;
          float cell = pow(1.0 - abs(n - n2), 6.0);
          vec3 c = mix(vec3(0.3, 0.75, 0.85), vec3(0.85, 1.0, 1.0), cell);
          float fade = 1.0 - smoothstep(60.0, 300.0, length(vW.xz - cameraPosition.xz));
          gl_FragColor = vec4(pow(c, vec3(2.2)), (0.35 + cell * 0.5) * fade);
        }`,
    }));
    m.rotation.x = Math.PI / 2;
    m.position.y = SEA.surfaceY;
    this.surface = m;
    this.scene.add(m);
  }

  // лучи света от поверхности
  buildRays() {
    const n = Math.round(150 * this.q.particles + 30); // лучей больше — море шире
    const u = { uTime: { value: 0 } };
    this.ticks.push(u);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u,
      vertexShader: 'varying vec2 vUv; varying float vSeed; varying float vD; attribute float aSeed; void main(){ vUv = uv; vSeed = aSeed; vec4 mv = modelViewMatrix*instanceMatrix*vec4(position,1.0); vD = -mv.z; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vD; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = (1.0 - x * x) * smoothstep(0.0, 0.6, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y)); a *= 0.55 + 0.45 * sin(uTime * 0.5 + vSeed * 20.0); a *= smoothstep(10.0, 40.0, vD) * 0.09; gl_FragColor = vec4(vec3(0.8, 0.97, 1.0) * a, a); }',
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    const seeds = new Float32Array(n);
    const im = new THREE.InstancedMesh(geo, mat, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      seeds[i] = Math.random();
      const x = this.rng.float(-200, 200) * K, z = i < n * 0.45 ? this.rng.float(80, 210) * K : this.rng.float(-160, 200) * K;
      const y = this.heightAt(x, z);
      d.position.set(x, y, z);
      d.rotation.set(0, this.rng.float(0, Math.PI), 0.25);
      d.scale.set(this.rng.float(3, 8), SEA.surfaceY - y + 4, 1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // водорослевый лес: стебли с листьями-лопастями и пузырьками-поплавками, как настоящая ламинария
  kelpGeometry() {
    // в настоящих размерах: высота 24, листья ~2 единицы
    const H = 24, parts = [];
    const stem = new THREE.CylinderGeometry(0.1, 0.2, H, 6, 24, true);
    stem.translate(0, H / 2, 0);
    parts.push(stem);
    const leaf = (y, side, len, wid) => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.bezierCurveTo(len * 0.25, wid, len * 0.7, wid * 0.8, len, 0);
      sh.bezierCurveTo(len * 0.7, -wid * 0.6, len * 0.25, -wid * 0.7, 0, 0);
      const g = new THREE.ShapeGeometry(sh, this.q.fronds < 0.5 ? 4 : 7);
      g.rotateX(0.5 * (side > Math.PI ? 1 : -1));
      g.rotateZ(0.55);
      g.rotateY(side);
      g.translate(0, y, 0);
      return g;
    };
    for (let i = 0; i < 15; i++) {
      const y = 2.5 + i * 1.45;
      const len = 2.6 * (1 - i / 22), wid = 0.55 * (1 - i / 26);
      const side = (i % 2 ? 0 : Math.PI) + i * 0.9;
      parts.push(leaf(y, side, len, wid));
      const bub = new THREE.IcosahedronGeometry(0.16, 0); // поплавок: мало треугольников, их сотни
      bub.translate(Math.cos(side) * 0.25, y, -Math.sin(side) * 0.25);
      parts.push(bub);
    }
    return mergeGeos(parts);
  }

  buildKelp() {
    const Z = SEA.zones.kelp;
    const n = Math.round(480 * this.q.fronds + 90);
    const geo = this.kelpGeometry();
    const u = { uTime: { value: 0 } };
    this.ticks.push(u);
    const mat = new THREE.MeshStandardMaterial({ color: '#7a8a2a', roughness: 0.55, side: THREE.DoubleSide, emissive: new THREE.Color('#2a3a08'), emissiveIntensity: 0.6 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = u.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.11;
          float yy = position.y / 24.0;
          vH = yy;
          float k = yy * yy;
          transformed.x += (sin(uTime * 0.55 + ph + yy * 2.5) * 1.4 + 1.1) * k;
          transformed.z += cos(uTime * 0.42 + ph * 1.3 + yy * 2.0) * 1.1 * k;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(vec3(0.32,0.26,0.08), vec3(0.72,0.7,0.2), vH);');
    };
    const im = new THREE.InstancedMesh(geo, mat, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      let x, z;
      if (i < n * 0.85) { const a = this.rng.float(0, Math.PI * 2), r = Math.sqrt(this.rng.float(0, 1)) * Z.r; x = Z.x + Math.cos(a) * r; z = Z.z + Math.sin(a) * r; }
      else { x = this.rng.float(-200, 200); z = this.rng.float(-140, 200); }
      const y = this.heightAt(x, z);
      const h = Math.min(this.rng.float(0.6, 1.35) * (i < n * 0.85 ? 1 : 0.5), (SEA.surfaceY - y - 2) / 24);
      d.position.set(x, y - 0.3, z);
      d.rotation.set(0, this.rng.float(0, Math.PI * 2), 0);
      d.scale.setScalar(h);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // жизнь мелководья: морская трава, актинии, морские звёзды, ракушки, кусты кораллов
  buildShallowsLife() {
    const Z = SEA.zones.shallows, k = this.q.fronds;
    const inShallows = () => { const a = this.rng.float(0, Math.PI * 2), r = Math.sqrt(this.rng.float(0, 1)) * Z.r * 1.3; return [Z.x + Math.cos(a) * r, Z.z + Math.sin(a) * r]; };
    const d = new THREE.Object3D(), c = new THREE.Color();
    // трава
    const gN = Math.round(3600 * k + 800);
    const blade = new THREE.PlaneGeometry(0.22, 1, 1, 4);
    blade.translate(0, 0.5, 0);
    const gu = { uTime: { value: 0 } };
    this.ticks.push(gu);
    const gm = new THREE.MeshStandardMaterial({ color: '#7ad04a', roughness: 0.55, side: THREE.DoubleSide, emissive: new THREE.Color('#1a4a10'), emissiveIntensity: 0.5 });
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = gu.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vH = position.y; float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5; transformed.x += sin(uTime * 1.2 + ph) * 0.25 * position.y * position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.45 + vH * 0.75;');
    };
    const grass = new THREE.InstancedMesh(blade, gm, gN);
    for (let i = 0; i < gN; i++) {
      // трава кустиками
      const [x0, z0] = i % 12 === 0 || !this._g ? (this._g = inShallows()) : this._g;
      const x = x0 + this.rng.float(-2.5, 2.5), z = z0 + this.rng.float(-2.5, 2.5);
      d.position.set(x, this.heightAt(x, z) - 0.05, z);
      d.rotation.set(this.rng.float(-0.2, 0.2), this.rng.float(0, 6.28), 0);
      d.scale.set(1, this.rng.float(0.8, 2.2), 1);
      d.updateMatrix(); grass.setMatrixAt(i, d.matrix);
      grass.setColorAt(i, c.setHSL(0.25 + this.rng.float(-0.06, 0.04), 0.65, this.rng.float(0.45, 0.62)));
    }
    grass.frustumCulled = false;
    this.scene.add(grass);
    // актинии: ножка и венчик щупалец
    const an = [];
    const base = new THREE.CylinderGeometry(0.16, 0.24, 0.35, 10); base.translate(0, 0.17, 0); an.push(base);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + (i % 2) * 0.1;
      const t = new THREE.ConeGeometry(0.03, 0.75 + (i % 3) * 0.15, 4);
      t.translate(0, 0.3, 0); t.rotateZ(0.6); t.rotateY(a); t.translate(Math.cos(a) * 0.18, 0.38, -Math.sin(a) * 0.18);
      an.push(t);
    }
    const aN = Math.round(140 * k + 30);
    const anem = new THREE.InstancedMesh(mergeGeos(an), new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: new THREE.Color('#200818'), emissiveIntensity: 0.5 }), aN);
    const apal = ['#ff6aa0', '#ffa04a', '#c86aff', '#5ae0c8', '#ff4a5a'];
    for (let i = 0; i < aN; i++) {
      const [x, z] = inShallows();
      d.position.set(x, this.heightAt(x, z) - 0.05, z); d.rotation.set(0, this.rng.float(0, 6.28), 0); d.scale.setScalar(this.rng.float(0.8, 2));
      d.updateMatrix(); anem.setMatrixAt(i, d.matrix); anem.setColorAt(i, c.set(apal[i % apal.length]));
    }
    anem.frustumCulled = false;
    this.scene.add(anem);
    // морские звёзды
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.16 : 0.5; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const sg = new THREE.ExtrudeGeometry(star, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2 });
    sg.rotateX(-Math.PI / 2);
    const sN = Math.round(90 * k + 20);
    const stars = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ roughness: 0.7 }), sN);
    const spal = ['#ff7a3a', '#ff4a5a', '#ffc04a', '#a04aff'];
    for (let i = 0; i < sN; i++) {
      const [x, z] = inShallows();
      d.position.set(x, this.heightAt(x, z) + 0.02, z); d.rotation.set(0, this.rng.float(0, 6.28), 0); d.scale.setScalar(this.rng.float(0.7, 1.4));
      d.updateMatrix(); stars.setMatrixAt(i, d.matrix); stars.setColorAt(i, c.set(spal[i % spal.length]));
    }
    stars.frustumCulled = false;
    this.scene.add(stars);
    // кусты кораллов на мелководье, чтобы с самого начала было красиво
    this.reefPatch = true;
  }

  // коралловый риф: ветвистые, мозговые и веерные кораллы
  buildReef() {
    const Z = SEA.zones.reef;
    const k = this.q.fronds;
    const pal = ['#ff6a7a', '#ff9a4a', '#ffd24a', '#b46aff', '#4ad0c0', '#ff5ab0', '#f0f0e0'];
    // shape — форма для столкновений: [радиус, высота] на единицу масштаба
    const place = (im, count, scale, inside = 1, shape) => {
      const d = new THREE.Object3D(), c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        // четверть кораллов — на мелководье, чтобы с первых секунд было ярко
        const C = i < count * 0.25 ? SEA.zones.shallows : Z;
        const a = this.rng.float(0, Math.PI * 2), r = Math.sqrt(this.rng.float(0, 1)) * C.r * inside * (C === Z ? 1 : 1.2);
        const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
        d.position.set(x, this.heightAt(x, z) - 0.2, z);
        d.rotation.set(this.rng.float(-0.2, 0.2), this.rng.float(0, 6.28), this.rng.float(-0.2, 0.2));
        d.scale.setScalar(this.rng.float(...scale));
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
        im.setColorAt(i, c.set(pal[this.rng.int(0, pal.length - 1)]));
        if (shape) { const s = d.scale.x; this.solids.push({ x, z, r: shape[0] * s, y0: d.position.y, y1: d.position.y + shape[1] * s }); }
      }
      im.frustumCulled = false;
      this.scene.add(im);
    };
    // ветвистые
    const branch = [];
    const cyl = (x0, y0, z0, x1, y1, z1, r) => {
      const v0 = new THREE.Vector3(x0, y0, z0), v1 = new THREE.Vector3(x1, y1, z1);
      const g = new THREE.CylinderGeometry(r * 0.7, r, v0.distanceTo(v1), 7, 1, true);
      g.translate(0, v0.distanceTo(v1) / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v1.clone().sub(v0).normalize()));
      g.translate(x0, y0, z0);
      branch.push(g);
    };
    cyl(0, 0, 0, 0, 1.2, 0, 0.18);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26; const x = Math.cos(a) * 0.7, z = Math.sin(a) * 0.7;
      cyl(0, 0.9, 0, x, 2.0, z, 0.12); cyl(x, 2.0, z, x * 1.4, 2.8, z * 1.4 + 0.2, 0.08);
      // скруглённые кончики веток
      const tip = new THREE.SphereGeometry(0.075, 6, 4); tip.translate(x * 1.4, 2.8, z * 1.4 + 0.2); branch.push(tip);
    }
    const bg = mergeGeos(branch);
    place(new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.round(240 * k + 60)), Math.round(240 * k + 60), [0.8, 2.2], 1, [0.45, 2.6]);
    // мозговые
    const brain = new THREE.IcosahedronGeometry(1, 3);
    const bp = brain.attributes.position;
    for (let i = 0; i < bp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(bp, i); const f = 1 + Math.sin(v.x * 9 + Math.sin(v.z * 7) * 2) * 0.06; v.multiplyScalar(f); v.y = Math.max(-0.2, v.y) * 0.75; bp.setXYZ(i, v.x, v.y, v.z); }
    brain.computeVertexNormals();
    place(new THREE.InstancedMesh(brain, new THREE.MeshStandardMaterial({ roughness: 0.75 }), Math.round(135 * k + 45)), Math.round(135 * k + 45), [0.8, 2.6], 1, [0.95, 0.5]);
    // веера
    const fan = new THREE.CircleGeometry(1.4, 24, 0, Math.PI);
    const fm = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    fm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n float net = max(smoothstep(0.85, 1.0, sin(atan(vP.y, vP.x) * 40.0)), smoothstep(0.85, 1.0, sin(length(vP) * 30.0))); diffuseColor.rgb *= 0.55 + net * 0.7;');
    };
    place(new THREE.InstancedMesh(fan, fm, Math.round(105 * k + 30)), Math.round(105 * k + 30), [1, 2.5], 1, [0.35, 1.6]);
  }

  // Риф Костей: скелет Тхаракса (src/sea/bones.js)
  buildBones() {
    const Z = SEA.zones.bones;
    const m = buildTharax(new Rng(4242));
    m.position.set(Z.x, this.heightAt(Z.x, Z.z) - 1, Z.z);
    m.rotation.y = 0.6;
    this.scene.add(m);
    this.bones = m;
    m.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const s of m.userData.solids || []) { v.set(s.x, s.y, s.z); m.localToWorld(v); this.solids.push({ x: v.x, z: v.z, r: s.r, y0: v.y, y1: v.y, bone: true }); }
    // глаза черепа медленно тлеют
    const eyes = m.userData.eyes, base = eyes.color.clone();
    this.ticks.push({ uTime: { set value(t) { eyes.color.copy(base).multiplyScalar(0.7 + 0.3 * Math.sin(t * 0.8)); } } });
  }

  buildRocks() {
    const n = Math.round(150 * this.q.fronds + 50); // камни по всему морю — ориентиры и укрытия
    const geo = new THREE.IcosahedronGeometry(1, this.q.fronds < 0.5 ? 1 : 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + this.noise(v.x * 2 + 5, v.z * 2) * 0.25); p.setXYZ(i, v.x, v.y * 0.7, v.z); }
    geo.computeVertexNormals();
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#6a6a72', roughness: 0.9 }), n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = this.rng.float(0, 6.28), r = this.rng.float(20, SEA.radius - 30);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      d.position.set(x, this.heightAt(x, z), z);
      d.rotation.set(0, this.rng.float(0, 6.28), 0);
      d.scale.set(this.rng.float(1.5, 6), this.rng.float(1, 5), this.rng.float(1.5, 6));
      d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      const rr = (d.scale.x + d.scale.z) * 0.5 * 0.95;
      this.solids.push({ x, z, r: rr, y0: d.position.y + d.scale.y * 0.7 - rr, y1: d.position.y + d.scale.y * 0.7 - rr, round: true });
    }
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // морской снег — медленно опускающиеся частицы рядом с камерой
  buildSnow() {
    const n = Math.round(2200 * this.q.particles + 400);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([this.rng.float(-50, 50), this.rng.float(-30, 30), this.rng.float(-50, 50)], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snowU = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uScale: { value: innerHeight * 0.5 } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.snowU,
      vertexShader: `uniform float uTime, uScale; uniform vec3 uCenter; varying float vA;
        void main(){ vec3 p = position; p.y -= uTime * 0.25; p.x += sin(uTime * 0.3 + position.z) * 0.6;
          p = mod(p - uCenter + 50.0, 100.0) - 50.0 + uCenter; p.y = mod(position.y - uTime * 0.25 - uCenter.y + 30.0, 60.0) - 30.0 + uCenter.y;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 1.6 * uScale / -mv.z * 0.18; vA = smoothstep(60.0, 8.0, -mv.z); }`,
      fragmentShader: 'varying float vA; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA * 0.5; gl_FragColor = vec4(vec3(0.85, 0.95, 1.0) * a, a); }',
    }));
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  update(dt, focus) {
    this.time += dt;
    for (const u of this.ticks) u.uTime.value = this.time;
    this.snowU.uTime.value = this.time;
    this.snowU.uCenter.value.copy(focus);
    // туман по зоне и глубине
    const zone = seaZoneAt(focus.x, focus.z);
    const target = new THREE.Color(FOG[zone] || FOG.open);
    // события моря: муть и ночь (плавно)
    this.murkK = (this.murkK || 0) + ((this.murk || 0) - (this.murkK || 0)) * Math.min(1, dt * 0.5);
    this.nightK = (this.nightK || 0) + ((this.night || 0) - (this.nightK || 0)) * Math.min(1, dt * 0.3);
    if (this.murkK > 0.01) target.lerp(new THREE.Color('#3e4a34'), this.murkK * 0.55);
    if (this.nightK > 0.01) target.lerp(new THREE.Color('#020812'), this.nightK * 0.75);
    this.hemi.intensity = 1.2 * (1 - 0.6 * this.nightK);
    this.sun.intensity = 1.7 * (1 - 0.75 * this.nightK);
    const depth = Math.max(0, -focus.y - 10) / 30;
    target.lerp(new THREE.Color('#06142a'), Math.min(0.8, depth));
    this.fogColor.lerp(target, Math.min(1, dt * 0.8));
    this.scene.fog.color.copy(this.fogColor);
    this.domeU.uHorizon.value.copy(this.fogColor);
    this.dome.position.copy(focus);
    const dens = zone === 'abyss' ? 0.02 : zone === 'kelp' ? 0.013 : 0.0085;
    this.scene.fog.density += (dens * (1 + this.murkK * 2.4) - this.scene.fog.density) * Math.min(1, dt);
    this.zone = zone;
  }

  resize() { this.snowU.uScale.value = innerHeight * 0.5; }
}

// простое слияние геометрий (позиции, нормали, индексы)
function mergeGeos(list) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (let g of list) {
    if (!g.index) g = g.toNonIndexed ? g : g;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
