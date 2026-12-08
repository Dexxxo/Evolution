import * as THREE from 'three';
import { NOISE3, CAUSTICS } from '../render/glsl.js';
import { Rng, makeNoise2D } from '../core/random.js';

// Мир эпохи II «Безбрежье»: открытое море с зонами, дно, свет сверху, риф, водорослевый лес,
// Риф Костей, бездна. Север — -Z.

export const SEA = {
  radius: 230,
  surfaceY: 26,
  zones: {
    shallows: { x: 0, z: 140, r: 70, name: 'Мелководье Восхода' },
    reef: { x: 140, z: 10, r: 70, name: 'Коралловый риф' },
    kelp: { x: -140, z: 0, r: 75, name: 'Водорослевый лес' },
    bones: { x: 105, z: -125, r: 42, name: 'Риф Костей' },
    abyss: { x: 0, z: -200, r: 90, name: 'Синяя бездна' },
  },
};

export function seaZoneAt(x, z) {
  const Z = SEA.zones;
  const d = (k) => Math.hypot(x - Z[k].x, z - Z[k].z) / Z[k].r;
  if (z < -150 && d('bones') > 1) return 'abyss';
  let best = 'open', bd = 1;
  for (const k of ['shallows', 'reef', 'kelp', 'bones']) { const v = d(k); if (v < bd) { bd = v; best = k; } }
  return best;
}

const FOG = { shallows: '#1d7894', reef: '#16648a', kelp: '#124a58', bones: '#10344c', abyss: '#061628', open: '#0f5476' };

export class SeaWorld {
  constructor(q = { fronds: 1, particles: 1 }) {
    this.q = q;
    this.scene = new THREE.Scene();
    this.fogColor = new THREE.Color(FOG.shallows);
    this.scene.fog = new THREE.FogExp2(this.fogColor.clone(), 0.012);
    this.scene.background = this.fogColor.clone();
    this.rng = new Rng(4242);
    this.noise = makeNoise2D(77);
    this.ticks = [];
    this.time = 0;
    const hemi = new THREE.HemisphereLight('#9fe2f2', '#0f2e36', 1.2);
    const sun = new THREE.DirectionalLight('#e8f6ff', 1.7);
    sun.position.set(30, 80, 20);
    this.scene.add(hemi, sun);
    this.hemi = hemi; this.sun = sun;
    this.buildFloor();
    this.buildSurface();
    this.buildRays();
    this.buildKelp();
    this.buildReef();
    this.buildBones();
    this.buildRocks();
    this.buildSnow();
  }

  // высота дна
  heightAt(x, z) {
    const n = this.noise;
    let h = -12 + n(x * 0.02, z * 0.02) * 2.5 + n(x * 0.07, z * 0.07) * 0.8;
    // мелководье выше, к северу дно уходит в бездну
    h += Math.max(0, (z - 60) / 80) * 5;
    h -= Math.max(0, (-z - 120) / 60) ** 1.6 * 22;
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
    const size = 560, seg = this.q.fronds < 0.5 ? 150 : 220;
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
          vec3 sand = mix(vec3(0.5, 0.46, 0.36), vec3(0.62, 0.56, 0.42), n) * (0.86 + ripple * 0.14);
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
          float cs = caustics(p * 0.22, uTime * 1.1) * depthK;
          c *= light;
          // вода поглощает красный: дно синеет с глубиной
          c *= mix(vec3(0.42, 0.72, 0.82), vec3(0.62, 0.86, 0.9), depthK);
          c += vec3(0.6, 0.9, 1.0) * cs * 0.3;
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
          gl_FragColor = vec4(c, (0.35 + cell * 0.5) * fade);
        }`,
    }));
    m.rotation.x = Math.PI / 2;
    m.position.y = SEA.surfaceY;
    this.surface = m;
    this.scene.add(m);
  }

  // лучи света от поверхности
  buildRays() {
    const n = Math.round(26 * this.q.particles + 6);
    const u = { uTime: { value: 0 } };
    this.ticks.push(u);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u,
      vertexShader: 'varying vec2 vUv; varying float vSeed; attribute float aSeed; void main(){ vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying float vSeed; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = (1.0 - x * x) * smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y)); a *= 0.5 + 0.5 * sin(uTime * 0.5 + vSeed * 20.0); gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * a * 0.09, a * 0.09); }',
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    const seeds = new Float32Array(n);
    const im = new THREE.InstancedMesh(geo, mat, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      seeds[i] = Math.random();
      const x = this.rng.float(-200, 200), z = this.rng.float(-160, 200);
      const y = this.heightAt(x, z);
      d.position.set(x, y, z);
      d.rotation.set(0, this.rng.float(0, Math.PI), 0.25);
      d.scale.set(this.rng.float(5, 14), SEA.surfaceY - y + 4, 1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // водорослевый лес: высокие качающиеся ленты
  buildKelp() {
    const Z = SEA.zones.kelp;
    const n = Math.round(420 * this.q.fronds + 80);
    const seg = this.q.fronds < 0.5 ? 10 : 18;
    const geo = new THREE.PlaneGeometry(1, 1, 1, seg);
    geo.translate(0, 0.5, 0);
    const u = { uTime: { value: 0 } };
    this.ticks.push(u);
    const mat = new THREE.MeshStandardMaterial({ color: '#5a7a2a', roughness: 0.7, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = u.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = position.y;
          float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.11;
          float k = position.y * position.y;
          transformed.x += (sin(uTime * 0.6 + ph + position.y * 2.5) * 0.18 + 0.12) * k * 1.2;
          transformed.z += cos(uTime * 0.45 + ph * 1.3 + position.y * 2.0) * 0.12 * k;
          transformed.x *= 1.0 - position.y * 0.4;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(vec3(0.18,0.24,0.08), vec3(0.62,0.66,0.22), vH) * (0.85 + 0.15 * sin(vH * 60.0));');
    };
    const im = new THREE.InstancedMesh(geo, mat, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      let x, z;
      if (i < n * 0.85) { const a = this.rng.float(0, Math.PI * 2), r = Math.sqrt(this.rng.float(0, 1)) * Z.r; x = Z.x + Math.cos(a) * r; z = Z.z + Math.sin(a) * r; }
      else { x = this.rng.float(-200, 200); z = this.rng.float(-140, 200); }
      const y = this.heightAt(x, z);
      const h = this.rng.float(14, 30) * (i < n * 0.85 ? 1 : 0.5);
      d.position.set(x, y - 0.3, z);
      d.rotation.set(0, this.rng.float(0, Math.PI), 0);
      d.scale.set(this.rng.float(0.9, 1.6), Math.min(h, SEA.surfaceY - y - 2), 1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.frustumCulled = false;
    this.scene.add(im);
  }

  // коралловый риф: ветвистые, мозговые и веерные кораллы
  buildReef() {
    const Z = SEA.zones.reef;
    const k = this.q.fronds;
    const pal = ['#ff6a7a', '#ff9a4a', '#ffd24a', '#b46aff', '#4ad0c0', '#ff5ab0', '#f0f0e0'];
    const place = (im, count, scale, inside = 1) => {
      const d = new THREE.Object3D(), c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const a = this.rng.float(0, Math.PI * 2), r = Math.sqrt(this.rng.float(0, 1)) * Z.r * inside;
        const x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r;
        d.position.set(x, this.heightAt(x, z) - 0.2, z);
        d.rotation.set(this.rng.float(-0.2, 0.2), this.rng.float(0, 6.28), this.rng.float(-0.2, 0.2));
        d.scale.setScalar(this.rng.float(...scale));
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
        im.setColorAt(i, c.set(pal[this.rng.int(0, pal.length - 1)]));
      }
      im.frustumCulled = false;
      this.scene.add(im);
    };
    // ветвистые
    const branch = [];
    const cyl = (x0, y0, z0, x1, y1, z1, r) => {
      const v0 = new THREE.Vector3(x0, y0, z0), v1 = new THREE.Vector3(x1, y1, z1);
      const g = new THREE.CylinderGeometry(r * 0.7, r, v0.distanceTo(v1), 6, 1);
      g.translate(0, v0.distanceTo(v1) / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v1.clone().sub(v0).normalize()));
      g.translate(x0, y0, z0);
      branch.push(g);
    };
    cyl(0, 0, 0, 0, 1.2, 0, 0.18);
    for (let i = 0; i < 5; i++) { const a = i * 1.26; const x = Math.cos(a) * 0.7, z = Math.sin(a) * 0.7; cyl(0, 0.9, 0, x, 2.0, z, 0.12); cyl(x, 2.0, z, x * 1.4, 2.8, z * 1.4 + 0.2, 0.08); }
    const bg = mergeGeos(branch);
    place(new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.round(160 * k + 40)), Math.round(160 * k + 40), [0.8, 2.2]);
    // мозговые
    const brain = new THREE.IcosahedronGeometry(1, 3);
    const bp = brain.attributes.position;
    for (let i = 0; i < bp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(bp, i); const f = 1 + Math.sin(v.x * 9 + Math.sin(v.z * 7) * 2) * 0.06; v.multiplyScalar(f); v.y = Math.max(-0.2, v.y) * 0.75; bp.setXYZ(i, v.x, v.y, v.z); }
    brain.computeVertexNormals();
    place(new THREE.InstancedMesh(brain, new THREE.MeshStandardMaterial({ roughness: 0.75 }), Math.round(90 * k + 30)), Math.round(90 * k + 30), [0.8, 2.6]);
    // веера
    const fan = new THREE.CircleGeometry(1.4, 24, 0, Math.PI);
    const fm = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    fm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n float net = max(smoothstep(0.85, 1.0, sin(atan(vP.y, vP.x) * 40.0)), smoothstep(0.85, 1.0, sin(length(vP) * 30.0))); diffuseColor.rgb *= 0.55 + net * 0.7;');
    };
    place(new THREE.InstancedMesh(fan, fm, Math.round(70 * k + 20)), Math.round(70 * k + 20), [1, 2.5]);
  }

  // Риф Костей: рёбра древнего существа, поросшие кораллом
  buildBones() {
    const Z = SEA.zones.bones;
    const mat = new THREE.MeshStandardMaterial({ color: '#e8dcc0', roughness: 0.85 });
    const parts = [];
    const spine = new THREE.CatmullRomCurve3([new THREE.Vector3(-30, 1, 8), new THREE.Vector3(-10, 4, 2), new THREE.Vector3(10, 4, -2), new THREE.Vector3(32, 1, -8)]);
    parts.push(new THREE.TubeGeometry(spine, 60, 1.4, 10));
    for (let i = 0; i < 9; i++) {
      const t = 0.12 + i * 0.09;
      const p = spine.getPoint(t);
      for (const s of [-1, 1]) {
        const h = 16 - Math.abs(i - 4) * 1.6;
        const rib = new THREE.CatmullRomCurve3([p.clone(), p.clone().add(new THREE.Vector3(1, h * 0.55, s * 7)), p.clone().add(new THREE.Vector3(2, h, s * 12)), p.clone().add(new THREE.Vector3(3, h * 0.9, s * 17)), p.clone().add(new THREE.Vector3(3, h * 0.3, s * 19))]);
        parts.push(new THREE.TubeGeometry(rib, 30, 0.7 - Math.abs(i - 4) * 0.04, 8));
      }
    }
    // череп
    const skull = new THREE.SphereGeometry(7, 20, 14);
    skull.scale(1.3, 0.8, 1);
    skull.translate(-36, 3, 10);
    parts.push(skull);
    const g = mergeGeos(parts);
    const m = new THREE.Mesh(g, mat);
    m.position.set(Z.x, this.heightAt(Z.x, Z.z) - 1, Z.z);
    m.rotation.y = 0.6;
    this.scene.add(m);
    this.bones = m;
  }

  buildRocks() {
    const n = Math.round(60 * this.q.fronds + 20);
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + this.noise(v.x * 2 + 5, v.z * 2) * 0.25); p.setXYZ(i, v.x, v.y * 0.7, v.z); }
    geo.computeVertexNormals();
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#6a6a72', roughness: 0.9 }), n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = this.rng.float(0, 6.28), r = this.rng.float(20, 210);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      d.position.set(x, this.heightAt(x, z), z);
      d.rotation.set(0, this.rng.float(0, 6.28), 0);
      d.scale.set(this.rng.float(1.5, 6), this.rng.float(1, 5), this.rng.float(1.5, 6));
      d.updateMatrix(); im.setMatrixAt(i, d.matrix);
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
    const depth = Math.max(0, -focus.y - 10) / 30;
    target.lerp(new THREE.Color('#06142a'), Math.min(0.8, depth));
    this.fogColor.lerp(target, Math.min(1, dt * 0.8));
    this.scene.fog.color.copy(this.fogColor);
    this.scene.background.copy(this.fogColor);
    const dens = zone === 'abyss' ? 0.022 : zone === 'kelp' ? 0.016 : 0.011;
    this.scene.fog.density += (dens - this.scene.fog.density) * Math.min(1, dt);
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
