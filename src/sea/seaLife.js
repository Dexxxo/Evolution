import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Эпоха II, обитатели моря: медузы (жалят и замедляют, но съедобны) и своры мелких хищников
// (окружают и кидаются по одному; у атакующего открыта пасть — это подсказка, кого кусать).

// ---------- геометрия ----------
function merge(parts) {
  const out = new THREE.BufferGeometry();
  const names = Object.keys(parts[0].attributes);
  for (const n of names) {
    const it = parts[0].attributes[n].itemSize;
    out.setAttribute(n, new THREE.Float32BufferAttribute(parts.flatMap((g) => [...g.attributes[n].array]), it));
  }
  return out;
}

function bellGeometry() {
  // купол с завёрнутым краем и вогнутым низом
  const pts = [[0.001, 1.0], [0.3, 0.97], [0.58, 0.86], [0.8, 0.66], [0.94, 0.42], [1.0, 0.2], [0.98, 0.06], [0.9, 0.0], [0.8, 0.07], [0.62, 0.2], [0.35, 0.3], [0.001, 0.34]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 36);
  g.computeVertexNormals();
  return g;
}

function tentacleGeometry(rng) {
  const parts = [];
  const add = (g, ph, len) => {
    g.translate(0, -0.5, 0);
    const n = g.attributes.position.count;
    const d = new Float32Array(n), p = new Float32Array(n);
    for (let i = 0; i < n; i++) { d[i] = -g.attributes.position.getY(i); p[i] = ph; }
    g.scale(1, len, 1);
    g.setAttribute('aD', new THREE.BufferAttribute(d, 1));
    g.setAttribute('aPh', new THREE.BufferAttribute(p, 1));
    return g;
  };
  // тонкие стрекательные нити по краю
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const g = add(new THREE.CylinderGeometry(0.022, 0.006, 1, 4, 16).toNonIndexed(), rng.float(0, 6.28), rng.float(2.2, 3.6));
    g.translate(Math.cos(a) * 0.86, 0.06, Math.sin(a) * 0.86);
    parts.push(g);
  }
  // ротовые лопасти в центре — шире и короче
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const g = add(new THREE.CylinderGeometry(0.11, 0.03, 1, 6, 14).toNonIndexed(), rng.float(0, 6.28), rng.float(1.3, 1.9));
    g.scale(1, 1, 0.45); g.rotateY(a);
    g.translate(Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12);
    parts.push(g);
  }
  return merge(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
}

const FOG_V = '#include <fog_pars_vertex>';
const BELL_VS = /* glsl */ `
varying vec3 vN, vV, vP;
${FOG_V}
void main() {
  vP = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mvPosition.xyz);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BELL_FS = /* glsl */ `
uniform vec3 uCol, uCol2;
uniform float uGlow;
varying vec3 vN, vV, vP;
#include <fog_pars_fragment>
void main() {
  float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float ang = atan(vP.z, vP.x);
  // радиальные каналы и четыре половые дуги, как у ушастой медузы
  float canals = smoothstep(0.9, 1.0, abs(sin(ang * 8.0))) * smoothstep(0.15, 0.5, vP.y) * 0.6;
  float rings = smoothstep(0.08, 0.0, abs(length(vP.xz - 0.32 * vec2(cos(floor(ang / 1.5708 + 0.5) * 1.5708), sin(floor(ang / 1.5708 + 0.5) * 1.5708))) - 0.16)) * step(0.5, vP.y);
  float rim = smoothstep(0.22, 0.04, vP.y) * smoothstep(0.0, 0.05, vP.y);
  vec3 c = uCol * (0.3 + fr * 1.5) + uCol2 * (canals * 0.6 + rings * 1.1 + rim * 1.3) * uGlow;
  float a = 0.16 + fr * 0.6 + canals * 0.15 + rings * 0.35 + rim * 0.35;
  gl_FragColor = vec4(c, min(0.92, a));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const TENT_VS = /* glsl */ `
uniform float uTime, uPh, uPulse;
uniform vec2 uTrail;
attribute float aD, aPh;
varying float vD;
${FOG_V}
void main() {
  vD = aD;
  vec3 p = position;
  float k = aD * aD;
  p.x += sin(uTime * 1.3 + aD * 5.0 + aPh + uPh) * aD * 0.35 + uTrail.x * k;
  p.z += cos(uTime * 1.1 + aD * 4.0 + aPh * 1.7 + uPh) * aD * 0.3 + uTrail.y * k;
  p.y *= 1.0 - uPulse * 0.12;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const TENT_FS = /* glsl */ `
uniform vec3 uCol, uCol2;
varying float vD;
#include <fog_pars_fragment>
void main() {
  vec3 c = mix(uCol2 * 1.1, uCol * 0.7, vD);
  gl_FragColor = vec4(c, 0.62 - vD * 0.4);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const JELLY_COLORS = [
  ['#a8c8ff', '#ff8ad8'], // голубая с розовыми дугами
  ['#ffb0d8', '#ffe0f0'],
  ['#9affea', '#5ad8ff'],
  ['#d8b0ff', '#ffb07a'],
];

export class SeaLife {
  constructor(game) {
    this.g = game;
    const q = game.quality || { particles: 0.75 };
    this.time = { value: 0 };
    this.buildJellies(Math.round(10 + 14 * q.particles));
    this.buildPacks(q.particles < 0.5 ? 2 : 3);
  }

  // ---------- медузы ----------
  randomJellySpot(awayFrom) {
    const g = this.g;
    for (let i = 0; i < 30; i++) {
      const a = g.rng.float(0, 6.28), r = g.rng.float(20, SEA.radius - 40);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const zn = seaZoneAt(x, z);
      if (zn === 'shallows' || zn === 'kelp') continue; // в лесу и на отмели их нет
      if (awayFrom && Math.hypot(x - awayFrom.x, z - awayFrom.z) < 45) continue;
      return new THREE.Vector3(x, g.world.heightAt(x, z) + g.rng.float(4, 10), z);
    }
    return new THREE.Vector3(0, g.world.heightAt(0, 0) + 6, 0);
  }

  buildJellies(n) {
    const g = this.g;
    this.jellies = [];
    const bellGeo = bellGeometry();
    const tentGeo = tentacleGeometry(g.rng);
    const fog = THREE.UniformsLib.fog;
    for (let i = 0; i < n; i++) {
      const [c1, c2] = JELLY_COLORS[i % JELLY_COLORS.length];
      const u = { uCol: { value: new THREE.Color(c1) }, uCol2: { value: new THREE.Color(c2) } };
      const bellMat = new THREE.ShaderMaterial({ vertexShader: BELL_VS, fragmentShader: BELL_FS, uniforms: THREE.UniformsUtils.merge([fog, { uGlow: { value: 1 } }]), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
      Object.assign(bellMat.uniforms, u);
      const tentMat = new THREE.ShaderMaterial({ vertexShader: TENT_VS, fragmentShader: TENT_FS, uniforms: THREE.UniformsUtils.merge([fog, { uPh: { value: g.rng.float(0, 6) }, uPulse: { value: 0 }, uTrail: { value: new THREE.Vector2() } }]), transparent: true, depthWrite: false, fog: true });
      Object.assign(tentMat.uniforms, u, { uTime: this.time });
      const root = new THREE.Group();
      const bell = new THREE.Mesh(bellGeo, bellMat);
      const tent = new THREE.Mesh(tentGeo, tentMat);
      tent.frustumCulled = false;
      bell.renderOrder = 2; tent.renderOrder = 1;
      root.add(tent, bell);
      const R = g.rng.float(0.55, 1.25);
      root.scale.setScalar(R);
      const pos = this.randomJellySpot();
      g.world.scene.add(root);
      this.jellies.push({ root, bell, tentMat, bellMat, R, pos, vel: new THREE.Vector3(), ph: g.rng.float(0, 1), alive: true, t: 0, cd: 0, kind: 'jelly' });
    }
  }

  updateJellies(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    for (const j of this.jellies) {
      if (!j.alive) {
        j.t -= dt;
        if (j.t <= 0) { j.alive = true; j.pos.copy(this.randomJellySpot(p.pos)); j.root.visible = true; }
        else continue;
      }
      j.cd = Math.max(0, j.cd - dt);
      // пульс: быстрое сжатие купола и медленное расслабление
      const s = (t * 0.5 + j.ph) % 1;
      const con = s < 0.22 ? Math.sin((s / 0.22) * Math.PI) : 0;
      j.bell.scale.set(1 - con * 0.17, 1 + con * 0.12, 1 - con * 0.17);
      j.tentMat.uniforms.uPulse.value = con;
      const floor = g.world.heightAt(j.pos.x, j.pos.z);
      j.vel.y += (con * 2.2 - 0.45) * dt;
      j.vel.y *= Math.pow(0.4, dt);
      j.vel.x = Math.sin(t * 0.13 + j.ph * 9) * 0.35;
      j.vel.z = Math.cos(t * 0.11 + j.ph * 7) * 0.35;
      j.pos.addScaledVector(j.vel, dt);
      if (j.pos.y < floor + 3) j.vel.y += dt * 2;
      if (j.pos.y > Math.min(SEA.surfaceY - 3, floor + 12)) j.vel.y -= dt * 1.5;
      j.tentMat.uniforms.uTrail.value.set(-j.vel.x * 0.5, -j.vel.z * 0.5);
      j.root.position.copy(j.pos);
      j.root.rotation.y = j.ph * 6;
      if (p.dead) continue;
      const dx = j.pos.x - p.pos.x, dz = j.pos.z - p.pos.z, dh = Math.hypot(dx, dz);
      if (!g.saidJelly && dh < 12) {
        g.saidJelly = true;
        g.hud.showHint('Медуза: щупальца жалят и замедляют. Её можно укусить — сытно, но обожжёшься. Ядовитые шипы защищают от жала', 7);
      }
      // касание щупалец
      const dy = p.pos.y - j.pos.y;
      if (j.cd <= 0 && dh < j.R * 0.95 + p.radius * 0.8 && dy < j.R * 1.1 && dy > -j.R * 3.2) {
        j.cd = 1.4;
        this.sting(j.pos, 5);
      }
    }
  }

  sting(at, dmg) {
    const g = this.g, p = g.p;
    if (g.L.venom) { g.effects.burst(at, '#ffd0f0', 6, 1.5, 0.25); return; }
    g.hurt(dmg * g.L.armor, 'Медуза');
    p.slowT = 1.6;
    g.effects.burst(p.pos, '#ff9ae0', 16, 2.5, 0.4);
    if (!g.saidSting) { g.saidSting = true; g.hud.toast('Ожог медузы', 1.6); }
  }

  // ---------- своры мелких хищников ----------
  buildPacks(n) {
    const g = this.g, Z = SEA.zones;
    const homes = [Z.kelp, Z.bones, Z.reef].slice(0, n);
    this.packs = homes.map((h, k) => {
      // логово — у края укрытия, со стороны открытой воды
      const a = Math.atan2(-h.z, -h.x) + (k - 1) * 0.6;
      const home = new THREE.Vector3(h.x + Math.cos(a) * h.r * 0.8, 0, h.z + Math.sin(a) * h.r * 0.8);
      const members = [];
      for (let i = 0; i < 5; i++) {
        // вожак крупнее, темнее, с алым плавником-шрамом
        const lead = i === 0;
        const f = new FishBody('hunter', lead ? { top: '#22282e', belly: '#9aa4aa', stripe: '#d8d0c0', fin: '#b02a22', features: ['teeth', 'fangs'] } : { top: '#3a4450', belly: '#c4ccd2', stripe: '#141a20', fin: '#7a3a34' });
        f.setScale(lead ? 1.05 : 0.78);
        const pos = home.clone().add(new THREE.Vector3(g.rng.float(-4, 4), 0, g.rng.float(-4, 4)));
        pos.y = g.world.heightAt(pos.x, pos.z) + 3.5;
        g.world.scene.add(f.object);
        members.push({ f, pos, vel: new THREE.Vector3(), heading: g.rng.float(0, 6.28), hp: lead ? 34 : 16, hpMax: lead ? 34 : 16, size: lead ? 3 : 2, leader: lead, alive: true, t: 0, state: 'form', st: 0, i, kind: 'pack' });
      }
      return { home, c: home.clone(), wander: home.clone(), members, mode: 'roam', orbitA: 0, dartCd: 1.5, flee: 0, angry: 0, rest: 0, hunger: g.rng.float(0.2, 0.6) };
    });
    for (const pk of this.packs) for (const m of pk.members) m.pack = pk;
  }

  updatePacks(dt) {
    const g = this.g, p = g.p, L = g.L;
    const zoneP = seaZoneAt(p.pos.x, p.pos.z);
    for (const pk of this.packs) {
      pk.flee = Math.max(0, pk.flee - dt);
      pk.angry = Math.max(0, pk.angry - dt);
      pk.rest = Math.max(0, pk.rest - dt);
      const alive = pk.members.filter((m) => m.alive);
      // центр своры
      if (alive.length) { pk.c.set(0, 0, 0); for (const m of alive) pk.c.add(m.pos); pk.c.multiplyScalar(1 / alive.length); }
      const dP = Math.hypot(pk.c.x - p.pos.x, pk.c.z - p.pos.z);
      const fromHome = Math.hypot(pk.c.x - pk.home.x, pk.c.z - pk.home.z);
      // голод растёт; рядом Тень — свора разбегается
      pk.hunger = Math.min(1, pk.hunger + dt * 0.008);
      if (pk.flee <= 0 && g.shadows.some((sh) => sh.pos.distanceTo(pk.c) < 18)) pk.flee = 4;
      const blood = g.fauna?.bloodNear(p.pos, 30);
      const weak = p.shell < p.shellMax * 0.5 || !!blood;
      // нападает на игрока: на мелкого, если злится, или если голодна и чует кровь
      const wantPlayer = p.size < 3 || pk.angry > 0 || (pk.hunger > 0.6 && weak);
      // выбор поведения
      if (pk.flee > 0) { pk.mode = 'flee'; pk.raid = null; pk.preyH = null; }
      else if (pk.mode === 'prey') {
        pk.preyT -= dt;
        const h = pk.preyH;
        if (!h || !h.alive || pk.preyT <= 0 || alive.length < 2 || h.escort) {
          if (h && !h.alive) { pk.hunger = 0; pk.rest = 30; }
          if (alive.length < 2) pk.flee = 6;
          pk.mode = 'roam'; pk.preyH = null;
          for (const m of alive) if (m.foe?.o === h) m.foe = null;
        } else for (const m of alive) if (!m.foe) m.foe = { kind: 'house', o: h };
        // игрок рядом и злит свору — переключаются на него
        if (pk.mode === 'prey' && !p.dead && pk.angry > 0 && dP < 14) { pk.mode = 'hunt'; pk.preyH = null; pk.dartCd = 1; for (const m of alive) m.foe = null; }
      }
      else if (pk.mode === 'raid') {
        // набег на кладку: родитель рядом — бой или бегство
        if (!pk.raid || alive.length < 2 || p.dead) { pk.mode = 'roam'; pk.raid = null; }
        else if (dP < 16) {
          pk.raid = null;
          if (p.size >= 3 && pk.angry <= 0) { pk.flee = 5; pk.mode = 'flee'; }
          else { pk.mode = 'hunt'; pk.angry = 10; pk.dartCd = 1.2; }
        }
      } else if (pk.mode === 'hunt') {
        if (p.dead || zoneP === 'shallows' || alive.length < 2 || fromHome > 95 || dP > 34 || !wantPlayer) {
          pk.mode = 'roam'; pk.rest = 8;
          if (alive.length < 2 && !p.dead) { pk.flee = 6; pk.mode = 'flee'; }
        }
      } else {
        if (pk.mode !== 'feed') pk.mode = 'roam';
        // голодная свора охотится на косяк — это видно со стороны
        if (pk.mode === 'roam' && pk.hunger > 0.5) {
          let best = null, bd = 70;
          for (const s of g.schools) { if (!s.fish.some((f) => f.alive)) continue; const d = s.c.distanceTo(pk.c); if (d < bd) { bd = d; best = s; } }
          if (best) { pk.mode = 'feed'; pk.school = best; }
        }
        if (pk.mode === 'feed' && (pk.hunger < 0.15 || !pk.school || !pk.school.fish.some((f) => f.alive))) { pk.mode = 'roam'; pk.school = null; }
        // голодная свора нападает на рыбу Дома — та зовёт на помощь
        if (pk.mode === 'roam' && pk.hunger > 0.55 && pk.rest <= 0 && alive.length >= 3 && g.rng.chance(dt / 50)) {
          let best = null, bd = 75;
          for (const m of g.houses.members) {
            if (!m.alive || m.hunter || m.key === 'tzarra' || m.size > 3 || m.escort) continue;
            const d = m.pos.distanceTo(pk.c);
            if (d < bd) { bd = d; best = m; }
          }
          if (best) { pk.mode = 'prey'; pk.preyH = best; pk.preyT = 45; }
        }
        if (!p.dead && !g.cine && pk.rest <= 0 && zoneP !== 'shallows' && alive.length >= 2 && dP < (blood ? 30 : 22) * L.hidden && wantPlayer) {
          pk.mode = 'hunt'; pk.dartCd = 1.6;
          if (!g.saidPack) { g.saidPack = true; g.hud.showHint('Свора! Мелкие хищники окружают и кидаются по одному — у того, кто бросается, открыта пасть. Кусай его в ответ или уходи на отмель', 8); }
        }
      }
      // возрождение погибших, когда игрок далеко
      for (const m of pk.members) if (!m.alive) {
        m.t -= dt;
        if (m.t <= 0 && dP > 45) { m.alive = true; m.hp = m.hpMax; m.f.object.visible = true; m.f.clearWounds?.(); m.pos.copy(pk.home); m.pos.y = g.world.heightAt(m.pos.x, m.pos.z) + 3.5; m.state = 'form'; }
      }
      // бросок: по одному
      if (pk.mode === 'hunt') {
        pk.orbitA += dt * 0.7;
        pk.dartCd -= dt;
        if (pk.dartCd <= 0 && !alive.some((m) => m.state === 'dart')) {
          const cand = alive.filter((m) => m.state === 'form');
          if (cand.length) { const m = cand[Math.floor(g.rng.float(0, cand.length - 0.001))]; m.state = 'dart'; m.st = 1.3; }
          pk.dartCd = 1.2 + g.rng.float(0, 0.7);
        }
        if (!g.threat || dP < g.threat.dist) g.threat = { x: pk.c.x, z: pk.c.z, dist: dP, level: 0.45 };
      } else if (pk.mode === 'roam' && (pk.wander.distanceTo(pk.c) < 5 || g.rng.chance(dt * 0.08))) {
        const a = g.rng.float(0, 6.28), r = g.rng.float(0, 16);
        pk.wander.set(pk.home.x + Math.cos(a) * r, 0, pk.home.z + Math.sin(a) * r);
      }
      const n = Math.max(1, alive.length);
      alive.forEach((m, k) => this.updateMember(m, pk, k, n, dt));
    }
  }

  updateMember(m, pk, k, n, dt) {
    const g = this.g, p = g.p, L = g.L;
    m.st = Math.max(0, m.st - dt);
    // хлыст на рывке
    if (L.whip && p.whipT > 0 && g.whipHit && !g.whipHit.has(m) && m.pos.distanceTo(p.pos) < 3) {
      g.whipHit.add(m); this.damage(m, 10);
      if (!m.alive) return;
    }
    if ((m.stun = Math.max(0, (m.stun || 0) - dt)) > 0) { m.f.update(dt, 0, 0); return; }
    let target, sp, ty;
    const floor = g.world.heightAt(m.pos.x, m.pos.z);
    // драка с рыбой Дома или потомком игрока: кто укусил — тому и ответ
    const fo = m.foe?.o;
    if (m.foe && (!fo.alive || fo.pos.distanceTo(m.pos) > (pk.mode === 'prey' ? 90 : 18) || pk.mode === 'flee')) m.foe = null;
    if (m.foe && m.state !== 'dart' && m.state !== 'hold') {
      target = fo.pos; sp = 8.8; ty = fo.pos.y; m.state = 'form';
      m.rcd = (m.rcd || 0) - dt;
      if (fo.pos.distanceTo(m.pos) < 3) m.f.state.bite = Math.max(m.f.state.bite, 0.6);
      if (m.rcd <= 0 && fo.pos.distanceTo(m.pos) < 1.3 + (fo.R || 0.4) * 0.5) {
        m.rcd = 1.4 + g.rng.float(0, 0.6); m.f.state.bite = 1;
        const dmg = m.leader ? 6 : 4;
        if (m.foe.kind === 'kin') g.brood.hurtKin(fo, dmg, 'Свора');
        else { fo.attacker = m; g.houses.damage(fo, dmg, 'pack'); fo.f.wound?.(m.pos, 0.55); }
        g.effects.burst(fo.pos, '#ff9a8a', 6, 1.4, 0.25);
        g.fauna?.bleed?.(fo.pos, 0.4);
        if (!fo.alive) m.foe = null;
      }
    } else if (pk.mode === 'hunt') {
      const a = pk.orbitA + (k / n) * Math.PI * 2;
      const rO = 4.6 + p.radius;
      const prey = g.preyPos();
      const slot = new THREE.Vector3(prey.x + Math.cos(a) * rO, 0, prey.z + Math.sin(a) * rO);
      ty = p.pos.y;
      if (m.state === 'dart') {
        target = prey; sp = 11.5;
        m.f.state.bite = Math.max(m.f.state.bite, 0.8); // открытая пасть — знак атаки
        const reach = 0.7 + p.radius;
        if (!p.dead && g.mouthReach(m, reach, m.leader ? 1 : 0.8)) {
          m.f.state.bite = 1;
          g.hurt(5 * L.armor, 'Свора', m);
          g.effects.burst(p.pos, '#ff6a5a', 10, 2.5, 0.3);
          if (L.thorns) { this.damage(m, L.thorns); g.effects.burst(m.pos, '#e8d0a0', 8, 2, 0.3); }
          m.state = 'hold'; m.st = 0.45; // вцепилась на миг — окно для ответного укуса
        } else if (m.st <= 0) { m.state = 'back'; m.st = 0.7; }
      } else {
        if (m.state === 'hold' && m.st <= 0) { m.state = 'back'; m.st = 0.9; }
        if (m.state === 'back' && m.st <= 0) m.state = 'form';
        if (m.state === 'hold') { target = p.pos; sp = 1.5; } else { target = slot; sp = m.state === 'back' ? 9.5 : 8.6; }
      }
    } else if (pk.mode === 'feed' && pk.school) {
      // врезается в косяк и хватает рыбок
      let fish = null, bd = 99;
      for (const f of pk.school.fish) if (f.alive) { const d = f.pos.distanceTo(m.pos); if (d < bd) { bd = d; fish = f; } }
      target = fish ? fish.pos : pk.school.c; sp = 9; ty = (fish ? fish.pos.y : floor + 4); m.state = 'form';
      if (fish && bd < 1.4) {
        fish.alive = false; fish.t = 30; m.f.state.bite = 1;
        pk.hunger = Math.max(0, pk.hunger - 0.12);
        g.effects.burst(fish.pos, '#ffe0c0', 6, 1.5, 0.3);
        pk.school.flee = 1.5;
      }
    } else if (pk.mode === 'raid') {
      const a = (k / n) * Math.PI * 2 + g.world.time * 0.6;
      const rc = (pk.raid.hatched && pk.raid.focus) || pk.raid.pos;
      const rr = pk.raid.hatched ? 3.2 + Math.sin(g.world.time * 1.7 + k) * 2 : 1.6; // у мальков — кружат и выхватывают
      target = new THREE.Vector3(rc.x + Math.cos(a) * rr, 0, rc.z + Math.sin(a) * rr);
      sp = 6.5; ty = floor + 1.4; m.state = 'form';
      if (Math.hypot(rc.x - m.pos.x, rc.z - m.pos.z) < 3) m.f.state.bite = Math.max(m.f.state.bite, 0.5 + 0.5 * Math.sin(g.world.time * 9 + k));
    } else if (pk.mode === 'flee') {
      const away = new THREE.Vector3(m.pos.x - p.pos.x, 0, m.pos.z - p.pos.z).normalize().multiplyScalar(12);
      target = m.pos.clone().add(away); sp = 9.5; ty = floor + 3.5; m.state = 'form';
    } else {
      const a = (k / n) * Math.PI * 2 + g.world.time * 0.2;
      target = new THREE.Vector3(pk.wander.x + Math.cos(a) * 2.2, 0, pk.wander.z + Math.sin(a) * 2.2);
      sp = 3.4; ty = floor + 3.5; m.state = 'form';
    }
    const want = Math.atan2(target.x - m.pos.x, target.z - m.pos.z);
    let dd = want - m.heading;
    while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
    const rate = m.state === 'dart' ? 7 : 4;
    m.heading += Math.max(-dt * rate, Math.min(dt * rate, dd));
    const dist = Math.hypot(target.x - m.pos.x, target.z - m.pos.z);
    const k2 = Math.min(1, dist / 2.5); // у цели притормаживает
    m.vel.x += (Math.sin(m.heading) * sp * k2 - m.vel.x) * Math.min(1, dt * 4);
    m.vel.z += (Math.cos(m.heading) * sp * k2 - m.vel.z) * Math.min(1, dt * 4);
    // не слипаются
    for (const o of pk.members) if (o !== m && o.alive) {
      const dx = m.pos.x - o.pos.x, dz = m.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.4 && d > 0.001) { m.vel.x += (dx / d) * dt * 12; m.vel.z += (dz / d) * dt * 12; }
    }
    m.pos.x += m.vel.x * dt; m.pos.z += m.vel.z * dt;
    const r = Math.hypot(m.pos.x, m.pos.z);
    if (r > SEA.radius - 22) { m.pos.x *= (SEA.radius - 22) / r; m.pos.z *= (SEA.radius - 22) / r; }
    // на отмель не заходят
    if (seaZoneAt(m.pos.x, m.pos.z) === 'shallows') { m.pos.x -= m.vel.x * dt * 1.5; m.pos.z -= m.vel.z * dt * 1.5; }
    m.pos.y += (Math.max(floor + 1.2, ty) - m.pos.y) * Math.min(1, dt * 2.5);
    m.f.object.position.copy(m.pos);
    m.f.object.rotation.y = m.heading;
    m.f.update(dt, m.vel.length() / 6, Math.max(-1, Math.min(1, dd)));
  }

  // укус игрока по члену своры
  // byOther — убита не игроком (Тенью): без награды и злости
  damage(m, n, byOther) {
    const g = this.g;
    if (!m.alive) return;
    m.hp -= n;
    m.f.state.hurt = 1;
    if (!byOther) m.pack.angry = 12;
    if (m.state === 'dart' || m.state === 'hold') { m.state = 'back'; m.st = 0.8; }
    if (m.hp <= 0) {
      m.alive = false; m.t = m.leader ? 70 : 35; m.f.object.visible = false;
      g.effects.burst(m.pos, '#ff9a8a', 18, 3, 0.4);
      // тело тонет — его доедят крабы
      const body = new FishBody('hunter', m.leader ? { top: '#22282e', belly: '#9aa4aa', stripe: '#d8d0c0', fin: '#b02a22' } : { top: '#3a4450', belly: '#c4ccd2', stripe: '#141a20', fin: '#7a3a34' });
      body.setScale(m.leader ? 1.05 : 0.78);
      g.world.scene.add(body.object);
      g.fauna?.addCorpse(body, m.pos, m.leader ? 3 : 2, 40);
      if (!byOther) {
        g.eat({ sat: m.leader ? 22 : 14, dna: m.leader ? 14 : 8, grow: m.leader ? 16 : 10 });
        g.lineage.era2.blood = (g.lineage.era2.blood || 0) + 1;
      }
      // без вожака свора разбегается
      if (m.leader) {
        m.pack.flee = 15; m.pack.raid = null;
        if (!byOther) g.hud.toast('Вожак убит — свора разбегается', 2.4);
      }
    }
  }

  // ---------- кадр ----------
  update(dt) {
    this.time.value = this.g.world.time;
    if (this.g.p.slowT) this.g.p.slowT = Math.max(0, this.g.p.slowT - dt);
    this.updateJellies(dt);
    this.updatePacks(dt);
  }

  // ближайшие цели для укуса
  targets() {
    const out = [];
    for (const j of this.jellies) if (j.alive) out.push({ o: j, bias: j.R });
    for (const pk of this.packs) for (const m of pk.members) if (m.alive) out.push({ o: m, bias: m.state === 'dart' || m.state === 'hold' ? 3 : 1 });
    return out;
  }

  dots(see) {
    const p = this.g.p, out = [];
    for (const j of this.jellies) if (j.alive && j.pos.distanceTo(p.pos) < see * 0.6) out.push({ x: j.pos.x, z: j.pos.z, c: '#ff9ae0', r: 1.1, scale: 0.8 });
    for (const pk of this.packs) {
      const n = pk.members.filter((m) => m.alive).length;
      if (!n || pk.c.distanceTo(p.pos) > see) continue;
      out.push({ x: pk.c.x, z: pk.c.z, c: '#ffa040', r: 1.9, scale: 1.1, pulse: pk.mode === 'hunt', label: 'Свора' });
    }
    return out;
  }
}
