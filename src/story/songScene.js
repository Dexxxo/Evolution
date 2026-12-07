import * as THREE from 'three';
import { NOISE3 } from '../render/glsl.js';
import { LightDragon } from './lightDragon.js';
import { LightCloud, sculpt, treeBeingParts, treeParts, landPoints, waterPoints, towerParts, cityParts, strangerParts } from './lightShapes.js';

// Сцена «Песни»: пространство прошлого, где Древние и всё сущее сотканы из света.
// Кадры пролога К-00 — методы f_<имя>(t, p): t — секунды, p — доля кадра 0..1.

const COLORS = { gold: '#ffc25a', violet: '#a35cff', crimson: '#ff4a2a', white: '#dfe8ff', azure: '#3f9bff', emerald: '#3fd67a' };
const e = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const k = (p, a, b) => e((p - a) / (b - a));

export class SongScene {
  constructor(density = 1) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 2000);
    this.time = 0;
    this.items = [];

    // небо-купол
    this.skyU = { uTime: { value: 0 }, uTop: { value: new THREE.Color('#04040c') }, uBottom: { value: new THREE.Color('#0a0614') }, uNeb: { value: new THREE.Color('#2a1a50') }, uNeb2: { value: new THREE.Color('#0c3a48') }, uNebK: { value: 1 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uNebK; uniform vec3 uTop, uBottom, uNeb, uNeb2; varying vec3 vD; ${NOISE3}
        void main(){
          vec3 c = mix(uBottom, uTop, smoothstep(-0.3, 0.6, vD.y));
          float n = snoise(vD*2.2 + vec3(0.0, uTime*0.01, 0.0))*0.5+0.5;
          float n2 = snoise(vD*5.0 - vec3(uTime*0.02))*0.5+0.5;
          c += uNeb * pow(n, 3.0) * 0.9 * uNebK + uNeb2 * pow(n2, 4.0) * 0.6 * uNebK;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.scene.add(this.sky);

    // звёзды
    const n = 2600, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(120 + Math.random() * 500);
      p.set([v.x, v.y, v.z], i * 3); ph[i] = Math.random() * 6.28;
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    this.starU = { uTime: { value: 0 }, uScale: { value: innerHeight * 0.5 }, uA: { value: 1 } };
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.starU,
      vertexShader: 'attribute float aPh; uniform float uTime, uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; vA = 0.35+0.65*(0.5+0.5*sin(uTime*1.3+aPh*7.0)); gl_PointSize = (1.0+fract(aPh)*1.8) * uScale / -mv.z * 0.9; }',
      fragmentShader: 'uniform float uA; varying float vA; void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5))*vA*uA; gl_FragColor = vec4(vec3(1.0,0.92,0.8)*a, a); }',
    }));
    this.scene.add(this.stars);

    // яркие сгустки света (Песнь, сердце, бездна)
    this.cores = [];
    this.core = this.makeCore('#ffcf7a');
    this.heart = this.makeCore('#ffd890');
    this.abyss = this.makeCore('#9a4dff');

    // шесть Древних
    this.dragons = Object.entries(COLORS).map(([key, c], i) => {
      const d = new LightDragon(c, i + 1, Math.floor(16000 * density));
      d.key = key;
      d.baseColor = new THREE.Color(c);
      this.add(d);
      return d;
    });
    this.D = Object.fromEntries(this.dragons.map((d) => [d.key, d]));

    // мир, существа-деревья, Древо, Странник, башни, вода, город, души
    this.land = this.add(new LightCloud(landPoints(240, Math.floor(46000 * density))));
    this.sapling = this.add(new LightCloud(sculpt([
      { curve: [[0, 0, 0], [-1, 10, 0], [1.5, 20, 0.5], [0, 30, 0]], r0: 1.3, r1: 0.4, n: 2600, b: 0.9 },
      { ell: [0, 32, 0, 3.2, 2.6, 3.2], n: 1400, b: 1.1 }, { ell: [2.6, 24, 0.6, 2.2, 1.8, 2.2], n: 700, b: 1.0 },
      { ell: [-2.4, 19, -0.4, 2.0, 1.6, 2.0], n: 600, b: 1.0 }, { ell: [1.8, 13, 0.4, 1.4, 1.2, 1.4], n: 400, b: 0.9 },
    ], '#b8ff8a', 11, density), { sway: 1 }));
    this.beings = [];
    for (let i = 0; i < 6; i++) this.beings.push(this.add(new LightCloud(sculpt(treeBeingParts(1 + (i % 3) * 0.08), '#7fd06a', 20 + i, density), { sway: 2 })));
    this.tree = this.add(new LightCloud(sculpt(treeParts(3, 1.15), '#ffb35a', 31, density * 0.9), { sway: 0.6 }));
    this.stranger = this.add(new LightCloud(sculpt(strangerParts(), '#b8c2d0', 41, density), { sway: 0.4 }));
    this.towers = this.add(new LightCloud(sculpt(towerParts(), '#cfe0ff', 51, density)));
    this.water = this.add(new LightCloud(waterPoints(220, Math.floor(30000 * density)), { wave: 1 }));
    this.city = this.add(new LightCloud(sculpt(cityParts(), '#eef2ff', 61, density)));
    // души — яркие точки, летящие к Ноктаре
    const souls = [];
    for (let i = 0; i < 700; i++) souls.push({ p: [(Math.random() - 0.5) * 70, Math.random() * 6, (Math.random() - 0.5) * 20], c: new THREE.Color('#fff6dc'), b: 1.6, o: 0 });
    this.souls = this.add(new LightCloud(souls, { size: 2.2 }));
    this.soulBase = this.souls.points.geometry.attributes.position.array.slice();
  }

  add(it) { this.items.push(it); this.scene.add(it.object); if (it.uniforms.uSize) it.baseSize = it.uniforms.uSize.value; return it; }

  makeCore(color) {
    const u = { uColor: { value: new THREE.Color(color) }, uStr: { value: 0 }, uTime: { value: 0 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uStr, uTime; void main(){ vec2 d = vUv-0.5; float r = length(d)*2.0; float ang = atan(d.y,d.x); float rays = 0.5+0.5*sin(ang*12.0+uTime*0.3)*sin(ang*7.0-uTime*0.2); float a = (exp(-r*8.0)*1.4 + exp(-r*3.0)*0.22 + rays*exp(-r*4.0)*0.18) * uStr * smoothstep(1.0, 0.55, r); gl_FragColor = vec4(mix(uColor, vec3(1.0), exp(-r*12.0))*a, a); }',
    }));
    m.renderOrder = 5;
    this.scene.add(m);
    const c = { mesh: m, u, base: new THREE.Color(color) };
    this.cores.push(c);
    return c;
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.starU.uScale.value = innerHeight * 0.5;
    this.items.forEach((d) => d.resize());
  }

  // перед каждым кадром всё скрыто и в исходном положении
  reset() {
    for (const it of this.items) {
      it.object.visible = false;
      it.object.position.set(0, 0, 0); it.object.rotation.set(0, 0, 0); it.object.scale.setScalar(1);
      const u = it.uniforms;
      u.uAlpha.value = 1; u.uDissolve.value = 0;
      if (u.uReveal) u.uReveal.value = 1;
      if (u.uTint) u.uTint.value.set(1, 1, 1);
      if (u.uSize) u.uSize.value = it.baseSize ?? u.uSize.value;
      if (u.uColor && it.baseColor) u.uColor.value.copy(it.baseColor);
    }
    for (const c of this.cores) { c.u.uStr.value = 0; c.mesh.position.set(0, 0, 0); c.mesh.scale.setScalar(30); c.u.uColor.value.copy(c.base); }
    this.skyU.uNebK.value = 1; this.starU.uA.value = 1;
    this.skyU.uTop.value.set('#04040c'); this.skyU.uBottom.value.set('#0a0614');
  }

  show(...its) { its.forEach((i) => (i.object.visible = true)); }

  frame(name, t, p) {
    this.time = t;
    this.skyU.uTime.value = t; this.starU.uTime.value = t;
    this.cores.forEach((c) => (c.u.uTime.value = t));
    this.reset();
    this.items.forEach((i) => i.update(t));
    this['f_' + name]?.(t, p);
  }

  // 1. До света было Безмолвие
  f_spark(t, p) {
    this.skyU.uNebK.value = 0.1; this.starU.uA.value = 0.1 + p * 0.25;
    this.core.u.uStr.value = 0.3 + p * 0.6 + Math.sin(t * 3) * 0.05;
    this.core.mesh.scale.setScalar(6 + p * 22);
    this.camera.position.set(0, 0, 60 - p * 14);
    this.camera.lookAt(0, 0, 0);
  }

  // 2. А потом шестеро запели
  f_six(t, p) {
    this.skyU.uNebK.value = 0.4 + p * 0.6; this.starU.uA.value = 0.5 + p * 0.5;
    this.core.u.uStr.value = 0.5 + e(p * 1.4) * 0.6;
    this.core.mesh.scale.setScalar(26 + p * 20);
    this.core.mesh.position.set(0, 4, 0);
    this.dragons.forEach((d, i) => {
      d.object.visible = true;
      const kk = e(p * 1.5 - i * 0.07);
      const a = (i / 6) * Math.PI * 2 + t * 0.06;
      const r = 26 - kk * 4;
      d.object.position.set(Math.cos(a) * r, -30 + kk * 30 + Math.sin(t * 0.8 + i) * 1.5, Math.sin(a) * r);
      d.object.rotation.set(0, -a - Math.PI / 2 + 0.5, 0.15);
      d.object.scale.setScalar(1.15);
      d.uniforms.uAlpha.value = kk;
      d.update(t);
    });
    const cr = 64 - p * 8;
    this.camera.position.set(Math.sin(t * 0.04) * cr, 10 + p * 6, Math.cos(t * 0.04) * cr);
    this.camera.lookAt(0, 2, 0);
  }

  // 3. Из Песни родился Вельмир
  f_world(t, p) {
    this.skyU.uTop.value.set('#071c2c'); this.skyU.uBottom.value.set('#3a2a1a'); this.skyU.uNebK.value = 0.5;
    this.show(this.land);
    this.land.set('uReveal', e(p * 1.3)); this.land.set('uSize', 2.0);
    this.core.u.uStr.value = 0.8; this.core.mesh.position.set(0, 50, -170); this.core.mesh.scale.setScalar(150);
    ['gold', 'white', 'azure'].forEach((key, i) => {
      const d = this.D[key];
      d.object.visible = true;
      d.object.position.set(-34 + i * 34, 30 + Math.sin(t * 0.6 + i) * 2, -40 - i * 8);
      d.object.rotation.set(0, Math.PI * 0.1 * (i - 1), 0);
      d.object.scale.setScalar(1.8);
      d.uniforms.uAlpha.value = 0.7;
      d.update(t);
    });
    this.camera.position.set(Math.sin(t * 0.05) * 16, 22 - p * 6, 84 - p * 20);
    this.camera.lookAt(0, 12, -14);
  }

  // 4. Первые выросли до самого неба...
  f_rootwar(t, p) {
    this.skyU.uTop.value.set('#06140c'); this.skyU.uBottom.value.set('#1c140a'); this.skyU.uNebK.value = 0.4;
    this.show(this.land, this.sapling);
    this.land.set('uAlpha', 0.6); this.land.set('uSize', 1.6);
    this.land.object.position.y = -4;
    this.sapling.object.scale.setScalar(1.1);
    this.core.u.uStr.value = 0.3; this.core.mesh.position.set(0, 34, -6); this.core.mesh.scale.setScalar(40);
    this.core.u.uColor.value.set('#c8ff9a');
    this.beings.forEach((b, i) => {
      b.object.visible = true;
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const strike = Math.sin(t * 3 + i * 1.7);
      b.object.position.set(Math.cos(a) * (16 + strike * 1.2), 0, Math.sin(a) * (16 + strike * 1.2));
      b.object.rotation.set(0, -a + Math.PI / 2 + strike * 0.15, strike * 0.08);
      b.object.scale.setScalar(1.5);
    });
    this.camera.position.set(Math.sin(t * 0.08) * 52, 16, Math.cos(t * 0.08) * 52);
    this.camera.lookAt(0, 12, 0);
  }

  // 5. ...а сильнейший из них решил, что больше никогда не увянет
  f_rooting(t, p) {
    this.skyU.uTop.value.set('#0a0806'); this.skyU.uBottom.value.set('#2a1406'); this.skyU.uNebK.value = 0.3;
    this.show(this.land, this.tree);
    this.land.set('uAlpha', 0.6); this.land.set('uSize', 1.6); this.land.object.position.y = -4;
    this.land.set('uTint', new THREE.Color(1, 0.7, 0.45));
    this.beings.forEach((b, i) => {
      b.object.visible = true;
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const center = i === 0;
      b.object.position.set(center ? 0 : Math.cos(a) * 18, center ? -k(p, 0, 0.5) * 6 : 0, center ? 0 : Math.sin(a) * 18);
      b.object.scale.setScalar(1.5);
      b.uniforms.uDissolve.value = center ? k(p, 0.2, 0.6) : k(p, 0.35, 0.95) * 0.9;
      if (center) b.set('uTint', new THREE.Color(1, 0.8, 0.5));
    });
    this.tree.set('uReveal', k(p, 0.15, 1.0) * 1.05); this.tree.set('uAlpha', 0.6);
    this.tree.object.scale.setScalar(1 + p * 0.25);
    this.core.u.uStr.value = 0.15 + p * 0.2; this.core.u.uColor.value.set('#ffb05a'); this.core.mesh.position.set(0, 26, -60); this.core.mesh.scale.setScalar(90);
    this.camera.position.set(Math.sin(t * 0.05 + 0.6) * 58, 10 + p * 14, Math.cos(t * 0.05 + 0.6) * 58);
    this.camera.lookAt(0, 14 + p * 6, 0);
  }

  // 6. Я заключил сделку
  f_deal(t, p) {
    this.skyU.uTop.value.set('#0c0716'); this.skyU.uBottom.value.set('#1e1206'); this.skyU.uNebK.value = 0.7;
    const d = this.D.gold;
    this.show(d, this.stranger, this.land);
    this.land.set('uAlpha', 0.2); this.land.object.position.y = -2;
    d.object.position.set(14, 4, 0); d.object.rotation.set(0, Math.PI, -0.25 - Math.sin(k(p, 0.5, 0.8) * Math.PI) * 0.18); d.object.scale.setScalar(2.1);
    d.update(t, Math.sin(t * 0.7) * 0.25 - 0.3);
    this.stranger.object.position.set(-10, 0, 3);
    this.stranger.object.rotation.y = 0.5;
    this.stranger.object.scale.setScalar(1.15);
    this.core.u.uStr.value = 0.45; this.core.mesh.position.set(20, 30, -40); this.core.mesh.scale.setScalar(90);
    this.camera.position.set(-4 + Math.sin(t * 0.06) * 4, 9, 46 - p * 8);
    this.camera.lookAt(2, 9, 0);
  }

  // 7. Мир рос — и тонул. И снова рос
  f_sinking(t, p) {
    this.skyU.uTop.value.set('#050c18'); this.skyU.uBottom.value.set('#0c1e34'); this.skyU.uNebK.value = 0.6;
    this.show(this.towers, this.water, this.tree);
    this.towers.object.position.y = -k(p, 0.1, 1) * 48; this.towers.set('uSize', 1.6);
    this.water.object.position.y = 2; this.water.set('uSize', 1.8);
    this.water.set('uAlpha', 1);
    this.tree.object.position.set(60, -6, -120); this.tree.object.scale.setScalar(2.6); this.tree.set('uAlpha', 0.25);
    this.core.u.uStr.value = 0.6; this.core.u.uColor.value.set('#bcd4ff'); this.core.mesh.position.set(-30, 70, -150); this.core.mesh.scale.setScalar(80);
    this.camera.position.set(Math.sin(t * 0.04) * 10, 16, 70 - p * 10);
    this.camera.lookAt(0, 14, -10);
  }

  // 8. Одна из нас попыталась спасти их
  f_city(t, p) {
    this.skyU.uTop.value.set('#0a0716'); this.skyU.uBottom.value.set('#141026');
    const d = this.D.violet;
    this.show(this.city, d, this.souls);
    d.object.position.set(0, 30, -4); d.object.rotation.set(0, Math.PI / 2 - 0.3, 0.1); d.object.scale.setScalar(2.0);
    d.update(t, 0.35 + Math.sin(t * 1.1) * 0.25);
    const target = new THREE.Vector3(1.0, 31, -4);
    const arr = this.souls.points.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      const ph = (t * 0.12 + (i / 3) * 0.0137) % 1;
      const q = ph * ph * (3 - 2 * ph);
      arr[i] = this.soulBase[i] + (target.x - this.soulBase[i]) * q + Math.sin(i + t) * (1 - q) * 1.5;
      arr[i + 1] = this.soulBase[i + 1] + (target.y - this.soulBase[i + 1]) * q;
      arr[i + 2] = this.soulBase[i + 2] + (target.z - this.soulBase[i + 2]) * q;
    }
    this.souls.points.geometry.attributes.position.needsUpdate = true;
    this.core.u.uStr.value = 0.4; this.core.u.uColor.value.set('#e8e0ff'); this.core.mesh.position.set(0, 8, -20); this.core.mesh.scale.setScalar(90);
    this.camera.position.set(Math.sin(t * 0.05) * 16, 12, 66 - p * 10);
    this.camera.lookAt(0, 16, 0);
  }

  // 9. Мы сражались не с тем врагом
  f_battle(t, p) {
    this.skyU.uTop.value.set('#0d0408'); this.skyU.uBottom.value.set('#1a0a06');
    const D = this.D;
    this.show(D.violet, D.crimson, D.white, D.azure, D.emerald, this.tree, this.water);
    this.water.object.position.y = -26; this.water.set('uAlpha', 0.5);
    this.tree.object.position.set(0, -26, -90); this.tree.object.scale.setScalar(3); this.tree.set('uAlpha', 0.35);
    D.violet.object.position.set(0, 4, 0); D.violet.object.rotation.set(0, Math.PI / 2, 0); D.violet.object.scale.setScalar(1.7);
    D.violet.update(t, Math.sin(t * 2.6) * 0.7);
    // багровый падает и каменеет
    const f1 = k(p, 0.05, 0.45);
    D.crimson.object.position.set(-24, 14 - f1 * 40, 4); D.crimson.object.rotation.set(0, 0.4, f1 * 1.2); D.crimson.object.scale.setScalar(1.3);
    D.crimson.update(t, f1 > 0.5 ? 0.6 : Math.sin(t * 3) * 0.6);
    D.crimson.uniforms.uColor.value.set('#ff4a2a').lerp(new THREE.Color('#6a2a1a'), f1);
    // белая гаснет вспышкой
    const f2 = k(p, 0.3, 0.6);
    D.white.object.position.set(24, 16, -4); D.white.object.rotation.set(0, Math.PI + 0.4, 0); D.white.object.scale.setScalar(1.3);
    D.white.uniforms.uDissolve.value = f2; D.white.update(t);
    // лазурная застывает кристаллом
    const f3 = k(p, 0.5, 0.75);
    D.azure.object.position.set(20, -10, 8); D.azure.object.rotation.set(0, Math.PI - 0.3, 0); D.azure.object.scale.setScalar(1.2);
    D.azure.update(t * (1 - f3) + f3 * 3, (1 - f3) * Math.sin(t * 2) * 0.5 + f3 * 0.7);
    D.azure.uniforms.uColor.value.set('#3f9bff').lerp(new THREE.Color('#d8f4ff'), f3);
    // изумрудный ложится в море
    const f4 = k(p, 0.65, 1.0);
    D.emerald.object.position.set(-20, -6 - f4 * 18, 10); D.emerald.object.rotation.set(0, 0.3, -f4 * 0.3); D.emerald.object.scale.setScalar(1.2);
    D.emerald.update(t, (1 - f4) * Math.sin(t * 2) * 0.5);
    this.core.u.uStr.value = 0.35 + f2 * (1 - f2) * 3; this.core.u.uColor.value.set('#ffffff'); this.core.mesh.position.set(24, 16, -4); this.core.mesh.scale.setScalar(38);
    this.camera.position.set(Math.sin(t * 0.07) * 70, 12, Math.cos(t * 0.07) * 70);
    this.camera.lookAt(0, 2, 0);
  }

  // 10. Мы проиграли. Но сердце осталось биться
  f_heart(t, p) {
    this.skyU.uTop.value.set('#05040a'); this.skyU.uBottom.value.set('#02020a'); this.skyU.uNebK.value = 0.4;
    const d = this.D.gold;
    this.show(d, this.water);
    d.object.position.set(0, 10, 0); d.object.rotation.set(0, Math.PI / 2 + 0.2, -0.15); d.object.scale.setScalar(2.2);
    d.update(t, 0.5 + Math.sin(t * 0.9) * 0.2);
    d.uniforms.uDissolve.value = k(p, 0.55, 0.9);
    const fall = k(p, 0.3, 0.75);
    this.heart.u.uStr.value = 1.4 + Math.sin(t * 6) * 0.2;
    this.heart.mesh.position.set(1.5, 12 - fall * 40, 3);
    this.heart.mesh.scale.setScalar(26);
    this.abyss.u.uStr.value = 0.6 + fall * 0.8; this.abyss.mesh.position.set(0, -30, 0); this.abyss.mesh.scale.setScalar(70);
    this.water.object.position.y = -30 + k(p, 0.6, 1.0) * 46;
    this.water.set('uAlpha', 0.8);
    this.camera.position.set(Math.sin(t * 0.05) * 10, 6, 62);
    this.camera.lookAt(0, 0 - fall * 8, 0);
  }

  // 11. И в нём — последняя искра
  f_ember(t, p) {
    this.skyU.uNebK.value = 0.05; this.starU.uA.value = 0.05;
    this.skyU.uTop.value.set('#01030a'); this.skyU.uBottom.value.set('#02050e');
    this.core.u.uStr.value = 0.9 + Math.sin(t * 2.2) * 0.1; this.core.mesh.scale.setScalar(10);
    this.camera.position.set(0, 0, 40 - p * 6);
    this.camera.lookAt(0, 0, 0);
  }
}
