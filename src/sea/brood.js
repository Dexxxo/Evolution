import * as THREE from 'three';
import { seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Эпоха II, шаг 3: кладка икры и мальки. Вместо деления рыба копит Запас, прячет икру в рифе
// или водорослях; через минуту вылупляются 3–5 мальков с чертами. Своры охотятся на кладки.
// После смерти игрок выбирает наследника среди выживших мальков (Чертог).

export const SEA_TRAITS = [
  { id: 'fast',   w: 3, name: 'Быстрая',          desc: 'Плавает на 10% быстрее', fx: { speed: 1.1 } },
  { id: 'tough',  w: 3, name: 'Крепкая',          desc: 'Оболочка +12', fx: { shell: 12 } },
  { id: 'sharp',  w: 3, name: 'Острозубая',       desc: 'Укус +3', fx: { bite: 3 } },
  { id: 'long',   w: 2, name: 'Долгожительница',  desc: 'Живёт на 20% дольше', fx: { life: 1.2 } },
  { id: 'calm',   w: 2, name: 'Неторопливая',     desc: 'Голод на 20% медленнее', fx: { hunger: 0.8 } },
  { id: 'keen',   w: 2, name: 'Чуткая',           desc: 'Хищники видны на карте дальше', fx: { sight: 1.5 } },
  { id: 'fertile',w: 2, name: 'Плодовитая',       desc: 'Запас для икры копится быстрее', fx: { reserve: 1.35 } },
  { id: 'none',   w: 3, name: 'Без особых черт',  desc: '', fx: {} },
  { id: 'golden', w: 0.6, name: 'Золотая',        desc: 'Редкая: быстрее, крепче и зубастее', fx: { speed: 1.06, shell: 8, bite: 2, golden: true } },
];

function rollTrait(rng) {
  const sum = SEA_TRAITS.reduce((s, t) => s + t.w, 0);
  let r = rng.float(0, sum);
  for (const t of SEA_TRAITS) { r -= t.w; if (r <= 0) return t.id === 'none' ? null : t; }
  return null;
}
export const traitById = (id) => SEA_TRAITS.find((t) => t.id === id) || null;

const GOLD = { top: '#a8782a', belly: '#fff0c0', stripe: '#ffe08a', fin: '#e8b850' };

// ---------- икра ----------
const eggGeo = new THREE.SphereGeometry(0.2, 16, 12);
const dotGeo = new THREE.SphereGeometry(0.055, 8, 6);
const eggMat = new THREE.MeshPhysicalMaterial({ color: '#ffb27a', emissive: '#ff7a30', emissiveIntensity: 0.9, transparent: true, opacity: 0.85, roughness: 0.15, clearcoat: 1, depthWrite: false });
const dotMat = new THREE.MeshBasicMaterial({ color: '#2a0e08' });

function buildEggs(rng, n) {
  const eggs = new THREE.InstancedMesh(eggGeo, eggMat, n);
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, n);
  const d = new THREE.Object3D();
  const list = [];
  for (let i = 0; i < n; i++) {
    // горка икры: плотнее в центре, выше к середине
    const a = rng.float(0, 6.28), r = Math.sqrt(rng.float(0, 1)) * 0.95;
    const p = new THREE.Vector3(Math.cos(a) * r, 0.18 + (0.95 - r) * 0.55 * rng.float(0.4, 1), Math.sin(a) * r);
    list.push({ p, ph: rng.float(0, 6), dot: new THREE.Vector3(rng.float(-0.06, 0.06), 0.05, 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rng.float(0, 6.28)) });
  }
  const g = new THREE.Group();
  // мягкое свечение вокруг кладки — её видно издалека
  const glow = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Color('#ff9a50') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; varying vec2 vU; void main(){ float d = length(vU - 0.5) * 2.0; gl_FragColor = vec4(uC * pow(max(0.0, 1.0 - d), 2.0) * 0.55, 1.0); }',
  }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06;
  g.add(glow, eggs, dots);
  const set = (t, k, shown) => {
    list.forEach((e, i) => {
      const s = i < shown ? 1 + Math.sin(t * (3 + k * 10) + e.ph) * (0.04 + k * 0.08) : 0.0001;
      d.position.copy(e.p); d.scale.setScalar(s); d.rotation.set(0, 0, 0); d.updateMatrix(); eggs.setMatrixAt(i, d.matrix);
      d.position.copy(e.p).add(e.dot); d.updateMatrix(); dots.setMatrixAt(i, d.matrix);
    });
    eggs.instanceMatrix.needsUpdate = true; dots.instanceMatrix.needsUpdate = true;
  };
  return { g, set, n };
}

export class Brood {
  constructor(game, lines) {
    this.g = game;
    this.lines = lines;
    this.clutches = [];
    this.raidCd = 40;
  }

  reset() {
    for (const c of this.clutches) this.dispose(c);
    this.clutches = [];
    this.raidCd = 40;
  }

  dispose(c) {
    this.g.world.scene.remove(c.root);
    for (const f of c.fry) f.f.dispose();
  }

  // кнопка «Икра»
  lay() {
    const g = this.g, p = g.p, L = this.lines;
    if (p.dead) return;
    if (p.reserve < p.divideCost) return;
    if (p.size < 2) { g.hud.toast(L.young, 2.2); return; }
    const zn = seaZoneAt(p.pos.x, p.pos.z);
    if (zn !== 'reef' && zn !== 'kelp') { g.hud.toast(L.notHere, 2.6); return; }
    p.reserve = 0;
    p.satiety = Math.max(5, p.satiety - 15);
    this.layAt(p.pos, false);
  }

  // кладка в точке: обычная (кнопка «Икра») или в теле жертвы (Яйцеклад угря)
  layAt(at, inVictim) {
    const g = this.g, p = g.p, L = this.lines;
    if (this.clutches.length >= 3) this.removeClutch(this.clutches[0]);
    g.stats.clutches++;
    const n = 3 + Math.floor(g.rng.float(0, 2.99)) + (p.size >= 3 ? 1 : 0) + (g.L.extraFry || 0);
    const pos = new THREE.Vector3(at.x, g.world.heightAt(at.x, at.z), at.z);
    const eggs = buildEggs(g.rng, 26);
    const root = new THREE.Group();
    root.position.copy(pos);
    root.add(eggs.g);
    g.world.scene.add(root);
    const c = { pos, root, eggs, count: n, traits: Array.from({ length: n }, () => rollTrait(g.rng)), n0: n, t: 55, T: 55, fry: [], hatched: false, eatT: 2.5, id: Math.random() };
    this.clutches.push(c);
    g.effects.burst(pos.clone().setY(pos.y + 0.5), '#ffc890', 24, 2.5, 0.5);
    g.effects.ring(pos.clone().setY(pos.y + 0.2), '#ffd8a0', 30, 3, 0.6);
    g.audio.grow?.();
    g.hud.showHint(inVictim ? 'Яйцеклад: икра отложена в тело жертвы' : L.laid, 6);
    this.raidCd = Math.max(this.raidCd, 30);
  }

  removeClutch(c) {
    this.dispose(c);
    this.clutches = this.clutches.filter((x) => x !== c);
    for (const pk of this.g.life.packs) if (pk.raid === c) { pk.raid = null; pk.mode = 'roam'; }
  }

  hatch(c) {
    const g = this.g, L = g.lineage;
    c.hatched = true;
    c.eggs.g.visible = false;
    g.effects.burst(c.pos.clone().setY(c.pos.y + 0.4), '#fff0d0', 30, 2.5, 0.6);
    for (let i = 0; i < c.count; i++) {
      const tr = c.traits[i];
      const f = new FishBody(g.form, { features: [...L.mutations, ...(L.seaMuts || [])], ...(tr?.fx.golden ? GOLD : {}) });
      f.setScale(0.45);
      g.world.scene.add(f.object);
      const a = g.rng.float(0, 6.28);
      const pos = c.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6));
      c.fry.push({ f, pos, heading: a, trait: tr, alive: true, wander: pos.clone(), ph: g.rng.float(0, 6) });
    }
    if (g.p.pos.distanceTo(c.pos) < 40) g.hud.toast(this.lines.hatched, 2.2);
  }

  // ---------- кадр ----------
  update(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    for (const c of [...this.clutches]) {
      if (!c.hatched) {
        c.t -= dt;
        const k = 1 - c.t / c.T;
        c.eggs.set(t, k, Math.ceil(26 * c.count / c.n0));
        if (c.t <= 0) this.hatch(c);
      } else this.updateFry(c, dt, t);
    }
    this.updateRaids(dt);
  }

  updateFry(c, dt, t) {
    const g = this.g;
    for (const m of c.fry) {
      if (!m.alive) continue;
      // держатся у кладки, при опасности бросаются врассыпную
      let danger = null;
      for (const pk of g.life.packs) for (const e of pk.members) if (e.alive && e.pos.distanceTo(m.pos) < 7) danger = e.pos;
      if (m.pos.distanceTo(m.wander) < 0.4 || g.rng.chance(dt * 0.4)) {
        const a = g.rng.float(0, 6.28), r = g.rng.float(0.5, 4);
        m.wander.set(c.pos.x + Math.cos(a) * r, 0, c.pos.z + Math.sin(a) * r);
      }
      const target = danger ? m.pos.clone().add(m.pos.clone().sub(danger).setY(0).normalize().multiplyScalar(3)) : m.wander;
      const want = Math.atan2(target.x - m.pos.x, target.z - m.pos.z);
      let dd = want - m.heading;
      while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      m.heading += Math.max(-dt * 5, Math.min(dt * 5, dd));
      const sp = danger ? 4 : 1.3;
      m.pos.x += Math.sin(m.heading) * sp * dt; m.pos.z += Math.cos(m.heading) * sp * dt;
      // далеко от кладки не уплывают
      const off = new THREE.Vector3(m.pos.x - c.pos.x, 0, m.pos.z - c.pos.z);
      if (off.length() > 7) { off.setLength(7); m.pos.x = c.pos.x + off.x; m.pos.z = c.pos.z + off.z; }
      const floor = g.world.heightAt(m.pos.x, m.pos.z);
      m.pos.y += (floor + 1.1 + Math.sin(t * 1.3 + m.ph) * 0.25 - m.pos.y) * Math.min(1, dt * 2);
      m.f.object.position.copy(m.pos);
      m.f.object.rotation.y = m.heading;
      m.f.update(dt, sp / 3, Math.max(-1, Math.min(1, dd)));
    }
  }

  alive(c) { return c.hatched ? c.fry.filter((m) => m.alive).length : c.count; }

  // своры находят кладки, если рядом нет родителя
  updateRaids(dt) {
    const g = this.g, p = g.p;
    this.raidCd -= dt;
    if (this.raidCd <= 0 && this.clutches.length && !p.dead) {
      this.raidCd = g.rng.float(40, 70);
      const c = this.clutches.find((x) => p.pos.distanceTo(x.pos) > 28);
      if (c) {
        let best = null, bd = 160;
        for (const pk of g.life.packs) {
          if (pk.mode !== 'roam' || pk.members.filter((m) => m.alive).length < 2) continue;
          const d = pk.c.distanceTo(c.pos);
          if (d < bd) { bd = d; best = pk; }
        }
        if (best) { best.mode = 'raid'; best.raid = c; g.hud.toast(this.lines.raid, 3); g.audio.tone?.(98, 0.6, 'sawtooth', 0.04, 0.8); }
      }
    }
    for (const pk of g.life.packs) {
      if (pk.mode !== 'raid' || !pk.raid) continue;
      const c = pk.raid;
      const dC = p.pos.distanceTo(c.pos);
      if (!g.threat || dC < g.threat.dist) g.threat = { x: c.pos.x, z: c.pos.z, dist: dC, level: 0.5 };
      const near = pk.members.some((m) => m.alive && Math.hypot(m.pos.x - c.pos.x, m.pos.z - c.pos.z) < 3.5);
      if (!near) continue;
      c.eatT -= dt;
      if (c.eatT > 0) continue;
      c.eatT = 2.5;
      if (!c.hatched) {
        c.count--; c.traits.pop();
        g.effects.burst(c.pos.clone().setY(c.pos.y + 0.4), '#ffb27a', 8, 1.5, 0.3);
        if (c.count <= 0) { g.hud.toast(this.lines.eatenEggs, 2.4); this.removeClutch(c); }
      } else {
        const m = c.fry.filter((x) => x.alive).sort((a, b) => a.pos.distanceTo(pk.c) - b.pos.distanceTo(pk.c))[0];
        if (m) { m.alive = false; m.f.object.visible = false; g.effects.burst(m.pos, '#ff9a8a', 8, 1.5, 0.3); if (dC < 60) g.hud.toast(this.lines.eatenFry, 2); }
        if (!this.alive(c)) this.removeClutch(c);
      }
    }
  }

  // наследники для Чертога: выжившие мальки и невылупившаяся икра
  survivors() {
    const out = [];
    for (const c of this.clutches) {
      if (c.hatched) { for (const m of c.fry) if (m.alive) out.push({ trait: m.trait, pos: m.pos.clone() }); }
      else for (let i = 0; i < c.count; i++) out.push({ trait: c.traits[i], pos: c.pos.clone(), egg: true });
    }
    return out;
  }

  marks() {
    return this.clutches.map((c) => ({ x: c.pos.x, z: c.pos.z, type: 'star', c: this.g.life.packs.some((pk) => pk.raid === c) ? '#ff5a3a' : '#ffc890' }));
  }
}
