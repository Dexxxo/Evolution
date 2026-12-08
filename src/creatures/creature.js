import * as THREE from 'three';
import { CellBody, PALETTES } from './cellBody.js';
import { WORLD, zoneAt } from '../world/cradle.js';
import { clamp } from '../core/random.js';

// Существо Колыбели под управлением ИИ: тело, движение и поведение.
// Поведения: grazer (пасётся), drifter (дрейфует), hunter (охотник), ambusher (засада),
// и основатели родов: garr, silve, ardan, tzarra.

const tmp = new THREE.Vector3();

export class Creature {
  constructor(def, key, pos, rng, opts = {}) {
    this.def = def;
    this.key = key;
    this.name = def.name;
    this.rng = rng;
    this.founder = !!opts.founder;
    this.radius = opts.radius ?? rng.float(def.radius?.[0] ?? 0.6, def.radius?.[1] ?? 0.6);
    this.maxHp = def.hp ?? 999;
    this.hp = this.maxHp;
    this.speed = def.speed ?? 3;
    this.pos = new THREE.Vector3(pos.x, 0, pos.z);
    this.vel = new THREE.Vector3();
    this.heading = rng.float(0, Math.PI * 2);
    this.home = new THREE.Vector3(pos.x, 0, pos.z);
    this.wander = new THREE.Vector3(pos.x, 0, pos.z);
    this.alive = true;
    this.t = rng.float(0, 10);
    this.cd = 0;          // перезарядка атаки
    this.lungeCd = rng.float(1, 4);
    this.lungeT = 0;
    this.fleeT = 0;
    this.hideT = 0;
    this.state = 'idle';
    this.hiddenK = 0;     // для засадника: 1 — спрятан
    this.body = new CellBody(PALETTES[def.palette], rng.float(0, 50), { detail: 4 });
    this.body.setMutations(def.mutations);
    this.body.setScale(this.radius);
    this.body.object.position.copy(this.pos);
    this.active = true;
  }

  get object() { return this.body.object; }
  get zone() { return zoneAt(this.pos.x, this.pos.z); }

  pickWander(r0, r1) {
    for (let i = 0; i < 8; i++) {
      const [x, z] = this.rng.ring(r0, r1);
      if (zoneAt(x, z) !== 'rift') { this.wander.set(x, 0, z); return; }
    }
  }

  steer(target, speed, dt, k = 2.5) {
    tmp.subVectors(target, this.pos); tmp.y = 0;
    const l = tmp.length();
    if (l > 0.001) tmp.multiplyScalar(speed / l);
    this.vel.x += (tmp.x - this.vel.x) * Math.min(1, dt * k);
    this.vel.z += (tmp.z - this.vel.z) * Math.min(1, dt * k);
    return l;
  }

  flee(from, speed, dt) {
    tmp.subVectors(this.pos, from); tmp.y = 0;
    const l = tmp.length() || 1;
    tmp.multiplyScalar(speed / l);
    this.vel.x += (tmp.x - this.vel.x) * Math.min(1, dt * 4);
    this.vel.z += (tmp.z - this.vel.z) * Math.min(1, dt * 4);
  }

  damage(n) {
    if (this.founder) { this.body.state.hurt = 0.5; return false; }
    this.hp -= n;
    this.body.state.hurt = 1;
    this.fleeT = 2.5;
    if (this.hp <= 0) { this.alive = false; return true; }
    return false;
  }

  // ctx: { player, prey (другие существа), events }
  update(dt, ctx) {
    this.t += dt;
    if (this.frozen) {
      // Застывшая: не двигается, не меняется, только мерцает изнутри
      this.vel.set(0, 0, 0);
      if (this.active) { this.body.object.position.copy(this.pos); this.body.update(0.0001, this.vel, 0, { age: 0.55 }); }
      return;
    }
    this.cd = Math.max(0, this.cd - dt);
    this.fleeT = Math.max(0, this.fleeT - dt);
    this.lungeCd = Math.max(0, this.lungeCd - dt);
    this.lungeT = Math.max(0, this.lungeT - dt);
    const p = ctx.player;
    const toP = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    const B = this.behaviors[this.def.behavior];
    if (B) B.call(this, dt, ctx, p, toP);

    // ограничения скорости и мира
    const max = this.speed * (this.lungeT > 0 ? 2.6 : 1) * (this.fleeT > 0 ? 1.35 : 1);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > max) { this.vel.x *= max / sp; this.vel.z *= max / sp; }
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > WORLD.radius - 4) { this.vel.x -= (this.pos.x / r) * 6 * dt; this.vel.z -= (this.pos.z / r) * 6 * dt; }
    if (!this.riftOk && this.pos.z < -100 && Math.abs(this.pos.x) < 70) this.vel.z += 6 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.sin(this.t * 1.1) * 0.12 - this.hiddenK * 0.6;

    if (sp > 0.15) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      let d = target - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * 3.5);
    } else this.heading += dt * 0.15;

    if (this.active) {
      this.body.object.position.copy(this.pos);
      this.body.object.rotation.y = this.heading;
      this.body.update(dt, this.vel, clamp(sp / (this.speed * 1.2), 0, 1));
      this.body.mu.uAge.value = this.hiddenK * 0.7;
    }
  }
}

// ---------- поведения ----------
Creature.prototype.behaviors = {
  grazer(dt, ctx, p, toP) {
    if (this.fleeT > 0) { this.flee(p.pos, this.speed * 1.6, dt); return; }
    // опасаются игрока с челюстью
    if (toP < 3.5 && p.mod.bite) { this.flee(p.pos, this.speed, dt); return; }
    if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.05)) this.pickWander(10, 100);
    const pause = Math.sin(this.t * 0.4) > 0.6;
    this.steer(this.wander, pause ? 0.2 : this.speed * 0.6, dt, 1);
  },

  drifter(dt) {
    if (this.pos.distanceTo(this.wander) < 3 || this.rng.chance(dt * 0.03)) this.pickWander(40, 135);
    this.steer(this.wander, this.speed, dt, 0.4);
  },

  hunter(dt, ctx, p, toP) {
    if (this.fleeT > 0 && this.hp < this.maxHp * 0.4) { this.flee(p.pos, this.speed, dt); return; }
    // в золотое мелководье не заплывает
    const r = Math.hypot(this.pos.x, this.pos.z);
    const sight = this.def.sight * (p.mod.glow ? 0.6 : 1) * (p.inLight ? 0.5 : 1);
    const pRadius = Math.hypot(p.pos.x, p.pos.z);
    let target = null;
    // свет Источника обжигает: в золотое мелководье хищник не заходит, а выталкивается наружу
    if (r < 38) {
      this.huntingPlayer = false; this.chasing = null;
      tmp.set(this.pos.x, 0, this.pos.z).normalize().multiplyScalar(48);
      this.steer(tmp, this.speed * 1.2, dt, 4);
      return;
    }
    this.aggro = Math.max(0, (this.aggro || 0) - dt);
    // нападает на маленьких, а на взрослую — если та его укусила
    if (!p.dead && pRadius > 35 && ((toP < sight && p.size <= 2) || (this.aggro > 0 && toP < sight * 1.5))) target = p;
    else {
      // охота на пузырников
      let best = null, bd = 9;
      for (const c of ctx.prey) {
        if (c === this || !c.alive || c.frozen || !(c.def.behavior === 'grazer' || c.kin || (c.house && c.house !== 'garr' && c.house !== 'morg'))) continue;
        const d = c.pos.distanceTo(this.pos);
        if (d < bd) { bd = d; best = c; }
      }
      target = best;
    }
    this.chasing = target && target !== p ? target : null;
    this.huntingPlayer = target === p;
    if (this.state === 'retreat') {
      this.flee(target ? target.pos : p.pos, this.speed * 0.7, dt);
      if (this.cd <= 0.3) this.state = 'idle';
      return;
    }
    if (target) {
      if (this.lungeCd <= 0 && target.pos.distanceTo(this.pos) < 6) { this.lungeT = 0.6; this.lungeCd = this.def.lunge; }
      this.steer(target.pos, this.speed, dt, 3);
      const d = target.pos.distanceTo(this.pos);
      if (d < this.radius + (target.radius || 0.6) + 0.3 && this.cd <= 0) {
        this.cd = 1.4;
        this.body.state.bite = 1;
        this.state = 'retreat';
        if (target === p) ctx.events.biteOnPlayer(this, this.def.bite);
        else if (target.damage(this.def.bite)) ctx.events.killed(target, this);
      }
    } else {
      if (r < 40 || this.pos.distanceTo(this.wander) < 3 || this.rng.chance(dt * 0.04)) this.pickWander(70, 132);
      this.steer(this.wander, this.speed * 0.45, dt, 1);
    }
  },

  ambusher(dt, ctx, p, toP) {
    if (this.state === 'flee') {
      this.hiddenK = Math.max(0, this.hiddenK - dt * 3);
      this.flee(p.pos, this.speed * 1.2, dt);
      if (this.fleeT <= 0) { this.state = 'return'; this.pickWander(40, 110); }
      return;
    }
    if (this.state === 'return') {
      if (this.steer(this.wander, this.speed * 0.5, dt, 1.5) < 1.5) { this.state = 'hide'; this.home.copy(this.pos); }
      return;
    }
    // засада: почти не двигается и становится тусклым
    this.state = 'hide';
    this.hiddenK = Math.min(1, this.hiddenK + dt * 0.6);
    this.steer(this.home, 0.15, dt, 1);
    const scared = p.mod.glow;
    if (!p.dead && toP < 2.9 + p.radius && !scared && this.cd <= 0 && Math.hypot(p.pos.x, p.pos.z) > 30) {
      this.hiddenK = 0;
      this.body.state.bite = 1;
      this.cd = 6;
      ctx.events.biteOnPlayer(this, this.def.bite);
      ctx.events.ink(this.pos);
      this.state = 'flee';
      this.fleeT = 3;
    }
  },

  // ---- основатели родов ----
  garr(dt, ctx, p, toP) {
    this.radius += ((p.radiusFor(Math.min(3, p.size + 1))) - this.radius) * Math.min(1, dt);
    this.body.setScale(this.radius);
    if (this.state === 'shove') {
      this.steer(p.pos, this.speed * 2.2, dt, 6);
      if (toP < this.radius + p.radius + 0.25) {
        ctx.events.shove(this, p);
        this.state = 'away'; this.cd = this.rng.float(10, 18);
        this.pickWander(60, 125);
      }
      if (this.cd <= 0) this.state = 'idle';
      return;
    }
    if (this.state !== 'away' && toP < 7 && this.cd <= 0 && !p.dead) { this.state = 'shove'; this.cd = 3; return; }
    if (this.state === 'away' && this.cd < 6) this.state = 'idle';
    // охотится на пузырников на кромке лугов
    let best = null, bd = 12;
    for (const c of ctx.prey) {
      if (!c.alive || c.founder || c.def.behavior !== 'grazer') continue;
      const d = c.pos.distanceTo(this.pos);
      if (d < bd) { bd = d; best = c; }
    }
    if (best) {
      this.steer(best.pos, this.speed, dt, 2);
      if (bd < this.radius + best.radius + 0.3 && this.cd <= 0) { this.cd = 1.2; this.body.state.bite = 1; if (best.damage(8)) ctx.events.killed(best, this); }
    } else {
      if (this.pos.distanceTo(this.wander) < 3 || this.rng.chance(dt * 0.03)) this.pickWander(55, 125);
      this.steer(this.wander, this.speed * 0.6, dt, 1);
    }
  },

  silve(dt, ctx, p, toP) {
    if (toP < 6 && !p.dead) { this.flee(p.pos, this.speed, dt); return; }
    if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.05)) this.pickWander(6, 30);
    this.steer(this.wander, this.speed * 0.5, dt, 1);
  },

  ardan(dt, ctx, p, toP) {
    // боится хищников
    for (const c of ctx.prey) {
      if (c.alive && (c.def.behavior === 'hunter') && c.pos.distanceTo(this.pos) < 8) { this.flee(c.pos, this.speed * 1.3, dt); this.fearT = 2; return; }
    }
    if (toP < 28 && !p.dead) {
      // держится рядом, иногда «показывает» еду
      if (this.state === 'show' && this.showAt) {
        if (this.steer(this.showAt, this.speed * 0.9, dt, 2) < 1.5 || this.cd <= 0) { this.state = 'idle'; this.cd = this.rng.float(12, 20); }
        return;
      }
      if (this.cd <= 0 && ctx.food) {
        const n = ctx.food.nearestCluster(p.pos.x, p.pos.z, 8, 30);
        if (n) { this.state = 'show'; this.showAt = new THREE.Vector3(n.x, 0, n.z); this.cd = 8; ctx.events.ardanShows(this); return; }
        this.cd = 6;
      }
      const side = new THREE.Vector3(Math.sin(this.t * 0.4) * 4, 0, Math.cos(this.t * 0.4) * 4);
      this.steer(tmp.copy(p.pos).add(side), this.speed * 0.8, dt, 1.5);
    } else {
      if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.04)) this.pickWander(25, 80);
      this.steer(this.wander, this.speed * 0.5, dt, 1);
    }
  },

  // дочь держится рядом с матерью и убегает от хищников
  daughter(dt, ctx, p, toP) {
    this.grow = Math.min(1, (this.grow || 0) + dt / 30);
    this.radius = 0.36 + this.grow * 0.22;
    this.body.setScale(this.radius);
    const fearR = p.mod.kin ? 10 : 6;
    for (const c of ctx.prey) {
      if (c.alive && c.def.behavior === 'hunter' && c.pos.distanceTo(this.pos) < fearR) {
        this.danger = 1.5;
        // бежит от хищника к матери — под её защиту
        if (!p.dead) {
          tmp.subVectors(this.pos, c.pos).setY(0).normalize().multiplyScalar(4);
          tmp.add(this.pos).lerp(p.pos, 0.55);
          this.steer(tmp, this.speed * (p.mod.kin ? 1.6 : 1.3), dt, 4);
        } else this.flee(c.pos, this.speed * 1.2, dt);
        return;
      }
    }
    this.danger = Math.max(0, (this.danger || 0) - dt);
    if (p.dead) { this.steer(this.pos, 0, dt); return; }
    const a = this.slot + this.t * 0.15;
    const dist = (p.mod.kin ? 2.2 : 3.2) + p.radius;
    tmp.set(p.pos.x + Math.sin(a) * dist, 0, p.pos.z + Math.cos(a) * dist);
    const far = toP > 7;
    this.steer(tmp, far ? this.speed * 1.2 : this.speed * 0.6, dt, far ? 3 : 1.5);
  },

  // родственница: живёт сама, пасётся и убегает от хищников
  relative(dt, ctx, p, toP) {
    for (const c of ctx.prey) {
      if (c.alive && c.def.behavior === 'hunter' && c.pos.distanceTo(this.pos) < 7) { this.flee(c.pos, this.speed * 1.2, dt); return; }
    }
    if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.04)) this.pickWander(12, 90);
    this.steer(this.wander, this.speed * 0.5, dt, 1);
  },

  tzarra(dt, ctx, p, toP) {
    this.steer(this.home, toP < 5 ? 0.1 : 0.35, dt, 0.5);
    if (toP < 4.5 && !p.dead) ctx.events.tzarraNear(this);
  },
};
