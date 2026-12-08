import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Эпоха II: Дома в море. Те же пять родов, что в Колыбели, но уже рыбы. Помнят обиды и долги
// рода игрока (lineage.rel): Гарры нападают, если не должны; Сильвэ брезгливо уплывают; Арданы
// болтают; Тзарра ждёт у черепа на Рифе Костей; Морги нападают всегда.

const LOOK = {
  garr:   { form: 'hunter', colors: { top: '#7a1a14', belly: '#f0b8a8', stripe: '#2a0604', fin: '#ff6a4a' }, n: 2, scale: 1.0, hp: 30, speed: 7 },
  silve:  { form: 'light',  colors: { top: '#dfe8f6', belly: '#ffffff', stripe: '#a8c4ff', fin: '#f2f6ff' }, n: 2, scale: 0.95, hp: 22, speed: 6.5 },
  ardan:  { form: 'flock',  colors: { top: '#1f5aa8', belly: '#d8ecff', stripe: '#0c2a58', fin: '#5ab4ff' }, n: 3, scale: 0.85, hp: 20, speed: 6.5 },
  tzarra: { form: 'cold',   colors: { top: '#145a36', belly: '#c8f0d8', stripe: '#06301a', fin: '#4fe08a' }, n: 1, scale: 1.9, hp: 60, speed: 3 },
  morg:   { form: 'parasite', colors: { top: '#1a0a26', belly: '#4a2a5a', stripe: '#b070ff', fin: '#6a3a9a' }, n: 2, scale: 1.0, hp: 34, speed: 6.8 },
};
export const SEA_HOUSE_COLOR = { garr: '#ff6a4a', silve: '#f2f6ff', ardan: '#5ab4ff', tzarra: '#4fe08a', morg: '#b070ff' };

export class SeaHouses {
  constructor(game, lines) {
    this.g = game;
    this.lines = lines;
    this.members = [];
    const Z = SEA.zones, w = game.world;
    w.bones.updateMatrixWorld(true);
    this.tzarraSpot = w.bones.localToWorld(new THREE.Vector3(-53, 0, 27)); // у черепа, над упавшей челюстью
    this.homes = {
      garr: new THREE.Vector3(60, 0, 40),           // открытая вода между мелководьем и рифом
      silve: new THREE.Vector3(Z.reef.x, 0, Z.reef.z),
      ardan: new THREE.Vector3(Z.kelp.x + 30, 0, Z.kelp.z + 10),
      tzarra: this.tzarraSpot.clone(),
      morg: new THREE.Vector3(Z.bones.x - 30, 0, -175), // край бездны
    };
    for (const key of Object.keys(LOOK)) {
      const d = LOOK[key];
      for (let i = 0; i < d.n; i++) {
        const f = new FishBody(d.form, { features: key === 'garr' ? ['teeth'] : [], ...d.colors });
        f.setScale(d.scale);
        w.scene.add(f.object);
        const home = this.homes[key];
        const pos = home.clone().add(new THREE.Vector3(game.rng.float(-6, 6), 0, game.rng.float(-6, 6)));
        pos.y = w.heightAt(pos.x, pos.z) + 3.5;
        this.members.push({ key, f, pos, vel: new THREE.Vector3(), heading: game.rng.float(0, 6.28), wander: pos.clone(), hp: d.hp, hpMax: d.hp, alive: true, t: 0, cd: 0, chase: false, flee: 0, head: i === 0, kind: 'house', R: d.scale });
      }
    }
  }

  rel(key) { const r = this.g.lineage.rel || {}; return r[key] ?? (key === 'morg' ? -20 : 0); }
  change(key, d) {
    const r = (this.g.lineage.rel ||= { garr: 0, silve: 0, ardan: 0, tzarra: 0, morg: -20 });
    r[key] = Math.max(-100, Math.min(100, (r[key] ?? 0) + d));
  }
  name(m) { return m.head ? (this.g.houseNames?.[m.key] || this.lines.title[m.key]) : this.lines.kin[m.key]; }
  tier(key) { const v = this.rel(key); return v <= -15 ? 'hostile' : v >= 15 ? 'friendly' : 'neutral'; }
  hostile(m) { return (m.key === 'morg' && !this.g.L.blight) || (m.key === 'garr' && this.rel('garr') < 15); } // Скверна: Морги считают своей

  reset() {
    this.greeted = new Set();
    for (const m of this.members) { m.chase = false; m.flee = 0; }
  }

  update(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    const zoneP = seaZoneAt(p.pos.x, p.pos.z);
    for (const m of this.members) {
      if (!m.alive) {
        m.t -= dt;
        if (m.t <= 0 && p.pos.distanceTo(this.homes[m.key]) > 50) { m.alive = true; m.hp = m.hpMax; m.f.object.visible = true; m.pos.copy(this.homes[m.key]); m.pos.y = g.world.heightAt(m.pos.x, m.pos.z) + 3.5; }
        continue;
      }
      m.cd = Math.max(0, m.cd - dt);
      m.flee = Math.max(0, m.flee - dt);
      if ((m.stun = Math.max(0, (m.stun || 0) - dt)) > 0) { m.chase = false; m.f.update(dt, 0, 0); continue; }
      const d = LOOK[m.key];
      const home = this.homes[m.key];
      const dP = m.pos.distanceTo(p.pos);
      const fromHome = Math.hypot(m.pos.x - home.x, m.pos.z - home.z);
      // приветствие: раз за жизнь на Дом
      if (!g.cine && !p.dead && dP < 9 && !this.greeted.has(m.key) && !(m.key === 'tzarra' && !g.lineage.era2.k07)) {
        this.greeted.add(m.key);
        g.say(this.name(m), SEA_HOUSE_COLOR[m.key], g.rng.pick(this.lines.say[m.key][this.tier(m.key)]));
      }
      let target = m.wander, sp = d.speed * 0.45, ty = g.world.heightAt(m.pos.x, m.pos.z) + 3.5;
      // охота на род игрока
      if (this.hostile(m) && !g.cine && !p.dead && zoneP !== 'shallows') {
        if (!m.chase && dP < 13 * g.L.hidden) m.chase = true;
        if (m.chase && (dP > 32 || fromHome > 90)) m.chase = false;
      } else m.chase = false;
      if (m.flee > 0 || (m.key === 'silve' && this.tier('silve') !== 'friendly' && dP < 7)) {
        target = m.pos.clone().add(m.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(10)); sp = d.speed;
      } else if (m.chase) {
        target = g.preyPos(); sp = d.speed; ty = p.pos.y;
        if (dP < 1.4 + p.radius && m.cd <= 0) {
          m.cd = 1.6; m.f.state.bite = 1;
          g.hurt(6 * g.L.armor, this.lines.title[m.key], m);
          if (m.key === 'morg') { p.slowT = 2; g.effects.burst(p.pos, '#c8a0ff', 14, 2, 0.4); }
          else g.effects.burst(p.pos, '#ff6a5a', 10, 2.5, 0.3);
          if (g.L.thorns) this.damage(m, g.L.thorns);
        }
        if (dP < 5) m.f.state.bite = Math.max(m.f.state.bite, 0.6);
      } else if (m.key === 'tzarra') {
        // Тзарра медленно кружит у черепа
        const a = t * 0.15 + (m.head ? 0 : 3);
        m.wander.set(home.x + Math.cos(a) * 4, 0, home.z + Math.sin(a) * 4);
        sp = d.speed * 0.5;
      } else if (Math.hypot(m.pos.x - m.wander.x, m.pos.z - m.wander.z) < 2 || g.rng.chance(dt * 0.05)) {
        const a = g.rng.float(0, 6.28), r = g.rng.float(0, m.key === 'silve' || m.key === 'ardan' ? 40 : 28);
        m.wander.set(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
      }
      const want = Math.atan2(target.x - m.pos.x, target.z - m.pos.z);
      let dd = want - m.heading;
      while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      m.heading += Math.max(-dt * 3.5, Math.min(dt * 3.5, dd));
      const dist = Math.hypot(target.x - m.pos.x, target.z - m.pos.z);
      const k = Math.min(1, dist / 3);
      m.vel.x += (Math.sin(m.heading) * sp * k - m.vel.x) * Math.min(1, dt * 3);
      m.vel.z += (Math.cos(m.heading) * sp * k - m.vel.z) * Math.min(1, dt * 3);
      m.pos.x += m.vel.x * dt; m.pos.z += m.vel.z * dt;
      const r = Math.hypot(m.pos.x, m.pos.z);
      if (r > SEA.radius - 20) { m.pos.x *= (SEA.radius - 20) / r; m.pos.z *= (SEA.radius - 20) / r; }
      if (m.chase && seaZoneAt(m.pos.x, m.pos.z) === 'shallows') { m.pos.x -= m.vel.x * dt * 1.5; m.pos.z -= m.vel.z * dt * 1.5; }
      const floor = g.world.heightAt(m.pos.x, m.pos.z);
      m.pos.y += (Math.max(floor + 1.3, ty) - m.pos.y) * Math.min(1, dt * 2);
      m.f.object.position.copy(m.pos);
      m.f.object.rotation.y = m.heading;
      m.f.update(dt, m.vel.length() / 6, Math.max(-1, Math.min(1, dd)));
      if (m.chase && (!g.threat || dP < g.threat.dist)) g.threat = { x: m.pos.x, z: m.pos.z, dist: dP, level: 0.55 };
    }
  }

  // укус игрока по рыбе Дома: Дом это запомнит
  damage(m, n, byOther) {
    const g = this.g;
    if (!m.alive) return;
    m.hp -= n;
    m.f.state.hurt = 1;
    if (byOther) {
      // съедена Тенью: Дом скорбит, но на род не сердится
      if (m.hp <= 0) {
        m.alive = false; m.t = 90; m.f.object.visible = false;
        const d = LOOK[m.key], body = new FishBody(d.form, { ...d.colors });
        body.setScale(d.scale); g.world.scene.add(body.object);
        g.fauna?.addCorpse(body, m.pos, 3, 45);
        if (m.pos.distanceTo(g.p.pos) < 40) g.say(this.lines.title[m.key], SEA_HOUSE_COLOR[m.key], 'Тень забрала нашу!');
      }
      return;
    }
    const first = !m.hit;
    m.hit = true;
    if (!this.hostile(m)) {
      m.flee = 5;
      if (first) {
        this.change(m.key, m.key === 'tzarra' ? -25 : -10);
        g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.hurt[m.key]);
      }
    } else m.chase = true;
    if (m.hp <= 0) {
      m.alive = false; m.t = 90; m.f.object.visible = false; m.hit = false;
      this.change(m.key, -15);
      g.lineage.era2.blood = (g.lineage.era2.blood || 0) + 2;
      const d = LOOK[m.key], body = new FishBody(d.form, { ...d.colors });
      body.setScale(d.scale); g.world.scene.add(body.object);
      g.fauna?.addCorpse(body, m.pos, 3, 45);
      g.effects.burst(m.pos, SEA_HOUSE_COLOR[m.key], 20, 3, 0.5);
      g.eat({ sat: 20, dna: 12, grow: 14 });
      g.hud.toast(`${this.lines.title[m.key]} запомнит это`, 2.6);
    }
  }

  targets() { return this.members.filter((m) => m.alive && !(m.key === 'tzarra' && this.g.cine)).map((m) => ({ o: m, bias: m.chase ? 2.5 : 0.5 })); }

  tzarra() { return this.members.find((m) => m.key === 'tzarra' && m.head); }

  dots(see) {
    const p = this.g.p, out = [];
    for (const m of this.members) if (m.alive && (m.pos.distanceTo(p.pos) < see || (m.key === 'tzarra' && m.head))) {
      out.push({ x: m.pos.x, z: m.pos.z, c: SEA_HOUSE_COLOR[m.key], r: m.head ? 2 : 1.6, scale: 1.1, pulse: m.chase, label: m.head && m.key === 'tzarra' && !this.g.lineage.era2.k07 ? 'Тзарра' : undefined });
    }
    return out;
  }
}
