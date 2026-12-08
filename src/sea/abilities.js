import * as THREE from 'three';
import { FishBody } from './fishBody.js';

// Главное умение формы (кнопка Q / стрелка). У каждой из шести рыб своё:
// хищник бросается и кусает на лету, удильщик ослепляет вспышкой, панцирник сжимается,
// стайная рыба зовёт родню, морской змей обвивает и сжимает, угорь присасывается и пьёт жизнь.

export const ABILITY = {
  hunter:   { name: 'Рывок-бросок', cd: 4,  desc: 'бросок вперёд с укусом на лету',
    icon: '<path d="M4 12h11M11 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' },
  light:    { name: 'Вспышка', cd: 10, desc: 'ослепляет всех хищников рядом',
    icon: '<circle cx="12" cy="12" r="3.6" fill="currentColor"/><path d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2M5.3 5.3l2.2 2.2M16.5 16.5l2.2 2.2M5.3 18.7l2.2-2.2M16.5 7.5l2.2-2.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
  vital:    { name: 'Сжаться', cd: 12, desc: 'урон в 4 раза меньше на 4 секунды',
    icon: '<path d="M12 3l7.5 3v5.4c0 4.4-3.2 8.2-7.5 9.6-4.3-1.4-7.5-5.2-7.5-9.6V6z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M8.5 12h7M12 8.5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
  flock:    { name: 'Зов стаи', cd: 16, desc: 'родня плывёт рядом и принимает удары на себя',
    icon: '<g fill="currentColor"><ellipse cx="7" cy="8" rx="3.4" ry="1.9"/><ellipse cx="16" cy="11" rx="3.4" ry="1.9"/><ellipse cx="8.5" cy="16" rx="3.4" ry="1.9"/></g>' },
  cold:     { name: 'Кольцо', cd: 10, desc: 'обвить хищника, сжать и заморозить',
    icon: '<path d="M12 4a8 8 0 1 1-7.7 5.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M12 8.5a3.5 3.5 0 1 1-3.4 2.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
  parasite: { name: 'Присосаться', cd: 9, desc: 'присосаться к хищнику и пить его жизнь',
    icon: '<path d="M12 3.5c3 4 5.5 7.2 5.5 10.2a5.5 5.5 0 0 1-11 0C6.5 10.7 9 7.5 12 3.5z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="14" r="2" fill="currentColor"/>' },
};

const RADIUS = { shadow: 2.6, pack: 0.8, house: 1.1 };

export class Abilities {
  constructor(game) {
    this.g = game;
    this.kin = [];
    this.reset();
  }

  get a() { return ABILITY[this.g.form] || ABILITY.hunter; }

  reset() {
    this.t = 0;         // сколько ещё длится умение
    this.target = null; // кого обвили или к кому присосались
    this.bit = false;
    for (const k of this.kin) { this.g.world.scene.remove(k.f.object); k.f.dispose(); }
    this.kin = [];
  }

  // хищники рядом, которых можно ослепить, обвить или высосать
  enemies(r) {
    const g = this.g, p = g.p, out = [];
    const add = (kind, o) => { const d = o.pos.distanceTo(p.pos) - (RADIUS[kind] || 1); if (d < r) out.push({ kind, o, d }); };
    for (const sh of g.shadows) add('shadow', sh);
    for (const pk of g.life.packs) for (const m of pk.members) if (m.alive) add('pack', m);
    for (const m of g.houses.members) if (m.alive && g.houses.hostile(m)) add('house', m);
    return out.sort((a, b) => a.d - b.d);
  }

  cast() {
    const g = this.g, p = g.p, A = this.a;
    if (p.dead || p.dashCd > 0 || g.cine) return;
    const key = g.form;
    // Хвост-хлыст срабатывает на любое умение
    g.whipHit = new Set(); p.whipT = 0.45;
    if (key === 'hunter') {
      p.dashT = 0.42; this.bit = false;
      // бросок наводится на ближнего хищника или рыбу впереди-сбоку
      const e = this.enemies(9)[0] || (() => { const t = g.acquire(); return t && t.kind !== 'jelly' && t.o.pos.distanceTo(p.pos) < 9 ? t : null; })();
      this.aim = e;
      if (e) p.heading = Math.atan2(e.o.pos.x - p.pos.x, e.o.pos.z - p.pos.z);
      g.audio.dash?.();
      g.effects.burst(p.pos, '#bff6ff', 14, 2.5, 0.3);
    } else if (key === 'light') {
      const L = g.L, R = L.volley ? 18 : 12, T = L.volley ? 4 : 2.6;
      const list = this.enemies(R);
      for (const e of list) {
        e.o.stun = T; e.o.f.state.hurt = 1;
        if (e.kind === 'shadow') { e.o.chasing = false; e.o.flee = 4; }
        if (e.kind === 'house') e.o.chase = false;
      }
      const at = p.pos.clone();
      g.effects.burst(at, '#fff6d8', 60, 9, 0.6);
      g.effects.ring(at, '#fff0c0', 48, R, 0.7);
      g.flash = 1;
      // Ложный огонёк: светящийся двойник, за которым погонятся хищники
      if (L.decoy) {
        if (g.decoy) g.world.scene.remove(g.decoy.mesh);
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4c0').multiplyScalar(3), transparent: true }));
        const pos = p.pos.clone().add(new THREE.Vector3(Math.sin(p.heading + Math.PI) * 3, 0.5, Math.cos(p.heading + Math.PI) * 3));
        mesh.position.copy(pos); g.world.scene.add(mesh);
        g.decoy = { pos, mesh, t: 4 };
      }
      [1047, 1319, 1568].forEach((f, i) => g.audio.tone?.(f, 0.6, 'sine', 0.05, 1, i * 0.05));
      if (list.length) g.hud.toast(`Ослеплено: ${list.length}`, 1.6);
    } else if (key === 'vital') {
      this.t = 4; this.spikeT = 0;
      if (g.L.ram) { p.dashT = 0.35; this.rammed = new Set(); }
      g.effects.ring(p.pos, '#e8c870', 28, 2.6, 0.5);
      g.audio.tone?.(160, 0.5, 'triangle', 0.08, 0.7);
    } else if (key === 'flock') {
      this.t = g.L.livingshield ? 20 : 14;
      this.respawnT = 4;
      this.summon();
      for (const sh of g.shadows) if (sh.pos.distanceTo(p.pos) < 22) { sh.chasing = false; sh.flee = 2.5; }
      g.audio.tone?.(523, 0.3, 'sine', 0.05, 1.2); g.audio.tone?.(659, 0.3, 'sine', 0.05, 1.2, 0.12);
    } else if (key === 'cold' || key === 'parasite') {
      const e = this.enemies(key === 'cold' ? 7 : 6)[0];
      if (!e) { g.hud.toast(key === 'cold' ? 'Рядом некого обвить' : 'Рядом не к кому присосаться', 1.6); return; }
      this.target = e;
      this.t = key === 'cold' ? (g.L.strangle ? 5 : 3) : 5;
      this.drained = 0;
      this.ang = Math.atan2(p.pos.x - e.o.pos.x, p.pos.z - e.o.pos.z);
      g.atk = null;
      if (key === 'cold') {
        g.effects.burst(e.o.pos, '#bff0ff', 30, 3, 0.5); g.audio.tone?.(1200, 0.8, 'sine', 0.04, 0.5);
        // Иней: мелочь замерзает сразу
        if (g.L.frost && e.kind === 'pack') { g.strike(e.kind, e.o, 999); g.effects.burst(e.o.pos, '#ffffff', 40, 4, 0.6); this.target = null; this.t = 0; }
      }
      else { g.audio.suck?.(); }
    }
    p.dashCd = key === 'hunter' ? Math.max(1.4, (g.L.dashCd + 1) * (g.L.cdMul || 1)) : A.cd;
  }

  summon() {
    const g = this.g, p = g.p;
    for (const k of this.kin) { g.world.scene.remove(k.f.object); k.f.dispose(); }
    this.kin = [];
    const n = g.L.kinCount || 5;
    for (let i = 0; i < n; i++) this.addKin(i);
  }

  addKin(i) {
    const g = this.g, p = g.p, n = g.L.kinCount || 5;
    const f = new FishBody(g.form, { features: [...g.lineage.mutations, ...(g.lineage.seaMuts || [])] });
    f.setScale(0.55);
    g.world.scene.add(f.object);
    const a = (i / n) * Math.PI * 2;
    const pos = p.pos.clone().add(new THREE.Vector3(Math.cos(a) * 6, 0, Math.sin(a) * 6));
    this.kin.push({ f, pos, heading: p.heading, a, vel: new THREE.Vector3() });
    g.effects.burst(pos, '#ffe8a0', 8, 2, 0.3);
  }

  // стая принимает удар на себя
  absorb() {
    if (this.g.form !== 'flock' || this.t <= 0 || !this.kin.length) return false;
    const k = this.kin.pop();
    this.g.effects.burst(k.pos, '#ffd0a0', 16, 2.5, 0.4);
    this.g.world.scene.remove(k.f.object); k.f.dispose();
    this.g.audio.kinLost?.();
    return true;
  }

  hurtMul() { return this.g.form === 'vital' && this.t > 0 ? 0.25 : 1; }
  speedMul() { return this.g.form === 'vital' && this.t > 0 ? 0.45 : 1; }
  // игрок привязан к цели: движение задаёт умение
  locked() { return !!this.target && this.t > 0; }

  update(dt, move) {
    const g = this.g, p = g.p, key = g.form;
    p.whipT = Math.max(0, (p.whipT || 0) - dt);
    // змей разворачивается из кольца
    if (g.fish.u.uCoil && !(key === 'cold' && this.target)) g.fish.u.uCoil.value = Math.max(0, g.fish.u.uCoil.value - dt * 2);
    // бросок хищника: первый, кто на пути, получает укус
    if (key === 'hunter' && p.dashT > 0 && !this.bit) {
      if (this.aim && (this.aim.kind === 'shadow' || this.aim.o.alive)) p.heading = Math.atan2(this.aim.o.pos.x - p.pos.x, this.aim.o.pos.z - p.pos.z);
      const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
      const hit = this.enemies(1.6 + p.radius).find((e) => fwd.dot(e.o.pos.clone().sub(p.pos).setY(0).normalize()) > 0.3)
        || (() => { const t = g.acquire(); return t && t.kind === 'fish' && t.o.pos.distanceTo(p.pos) < 1.8 + p.radius ? t : null; })();
      if (hit) {
        this.bit = true;
        g.fish.state.bite = 1;
        g.audio.bite?.();
        g.strike(hit.kind, hit.o, p.biteDmg * 1.6 * g.L.pierce);
      }
    }
    // таран панцирника: кого задел — оглушён и отброшен
    if (key === 'vital' && p.dashT > 0 && this.rammed) {
      for (const e of this.enemies(1.6 + p.radius)) if (!this.rammed.has(e.o)) {
        this.rammed.add(e.o); g.strike(e.kind, e.o, 6); e.o.stun = Math.max(e.o.stun || 0, 2);
        e.o.pos.addScaledVector(e.o.pos.clone().sub(p.pos).setY(0).normalize(), 3);
        g.effects.burst(e.o.pos, '#e8d8a0', 16, 3, 0.4); g.camera.shake = 0.3;
      }
    }
    // шипастый панцирь: сжатый ранит всех вокруг
    if (key === 'vital' && this.t > 0 && g.L.spikeshell) {
      this.spikeT -= dt;
      if (this.spikeT <= 0) { this.spikeT = 1; for (const e of this.enemies(3.5)) { g.strike(e.kind, e.o, 6); g.effects.burst(e.o.pos, '#e8d0a0', 6, 2, 0.3); } }
    }
    if (this.t <= 0) { if (this.target) this.target = null; if (this.kin.length && key === 'flock') this.dismiss(); return; }
    this.t -= dt;
    if (key === 'flock') this.updateKin(dt);
    if (this.target) {
      const e = this.target, o = e.o;
      const gone = (e.kind !== 'shadow' && !o.alive) || p.dead;
      if (gone) { this.target = null; this.t = 0; return; }
      const R = RADIUS[e.kind] || 1;
      if (key === 'cold') {
        // кольцо: обвивает, держит, сжимает
        o.stun = 0.3;
        // тело сворачивается дугой вокруг цели и медленно проворачивается
        const sc = p.visual || 1, L = g.fish.o.L;
        const k = Math.min(sc / (R + 0.35), (Math.PI * 2 * 0.92) / L);
        g.fish.u.uCoil.value = k;
        this.ang += dt * 2.2;
        p.heading = this.ang;
        const r = 1 / g.fish.u.uCoil.value, ch = Math.cos(p.heading), shh = Math.sin(p.heading);
        const lx = r * sc, lz = (L / 2) * sc;
        p.pos.set(o.pos.x - (lx * ch + lz * shh), o.pos.y, o.pos.z - (-lx * shh + lz * ch));
        p.turn = 0;
        if (g.strike(e.kind, o, 6 * dt * g.L.pierce * (g.L.strangle ? 2 : 1))) { this.target = null; this.t = 0; return; }
        if (Math.random() < dt * 8) g.effects.burst(o.pos, '#d8f8ff', 3, 1.5, 0.3);
        if (this.t <= 0) { g.strike(e.kind, o, 8); g.effects.burst(o.pos, '#bff0ff', 24, 3, 0.4); if (o.stun !== undefined) o.stun = 1.5; }
      } else {
        // присоска: висит на боку цели и пьёт жизнь
        const side = new THREE.Vector3(Math.cos(o.heading || 0), 0, -Math.sin(o.heading || 0));
        p.pos.copy(o.pos).addScaledVector(side, R + 0.35);
        p.heading = (o.heading || 0) - Math.PI / 2;
        g.fish.state.bite = Math.max(g.fish.state.bite, 0.7);
        const L = g.L;
        const killed = g.strike(e.kind, o, 6 * dt * (L.acidspit ? 1.6 : 1), { drain: true });
        p.shell = Math.min(p.shellMax, p.shell + 4 * dt * (L.leech ? 2 : 1));
        p.satiety = Math.min(100, p.satiety + 5 * dt);
        if (Math.random() < dt * 6) g.effects.burst(p.pos, L.acidspit ? '#d8ff4a' : '#ff7a8a', 2, 1, 0.3);
        // Чужое тело: присосавшись к Тени, ведёшь её джойстиком
        if (L.puppet && e.kind === 'shadow' && move && move.lengthSq() > 0.05) {
          o.stun = 0.25; o.heading = Math.atan2(move.x, move.y);
          o.pos.x += Math.sin(o.heading) * 7 * dt; o.pos.z += Math.cos(o.heading) * 7 * dt;
          o.f.object.position.copy(o.pos); o.f.object.rotation.y = o.heading; o.f.update(dt, 1.2, 0);
        }
        const done = killed || this.t <= 0;
        if (done) {
          if (L.acidspit && !killed) g.strike(e.kind, o, 8);
          if (L.ovipositor && (g.oviT || 0) <= g.world.time) { g.oviT = g.world.time + 60; g.brood.layAt(o.pos.clone(), true); }
          this.target = null; this.t = 0;
        }
      }
    }
  }

  updateKin(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    // Живой щит: погибшие родичи возвращаются
    if (g.L.livingshield && this.kin.length < (g.L.kinCount || 5)) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) { this.respawnT = 4; this.addKin(this.kin.length); }
    }
    // Охотничья стая: родичи бросаются на твою цель
    const prey = g.L.huntpack && g.atk && g.atk.kind !== 'jelly' && (g.atk.kind === 'shadow' || g.atk.o.alive) ? g.atk : null;
    this.kin.forEach((k, i) => {
      const a = k.a + t * 0.6;
      const base = prey ? prey.o.pos : p.pos, rr = prey ? 1.2 : 2.4;
      const tgt = base.clone().add(new THREE.Vector3(Math.cos(a) * rr, Math.sin(t * 1.3 + i) * 0.5, Math.sin(a) * rr));
      if (prey && k.pos.distanceTo(prey.o.pos) < 2.2) { if (g.strike(prey.kind, prey.o, 2 * dt)) g.atk = null; if (Math.random() < dt * 3) g.effects.burst(prey.o.pos, '#ff9a8a', 2, 1, 0.2); }
      k.vel.lerp(tgt.clone().sub(k.pos).multiplyScalar(3), Math.min(1, dt * 4));
      k.pos.addScaledVector(k.vel, dt);
      if (k.vel.lengthSq() > 0.1) k.heading = Math.atan2(k.vel.x, k.vel.z);
      k.f.object.position.copy(k.pos);
      k.f.object.rotation.y = k.heading;
      k.f.update(dt, Math.min(2, k.vel.length() / 5), 0);
    });
  }

  dismiss() {
    for (const k of this.kin) { this.g.effects.burst(k.pos, '#e8f4ff', 6, 1.5, 0.3); this.g.world.scene.remove(k.f.object); k.f.dispose(); }
    this.kin = [];
  }
}
