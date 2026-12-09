import * as THREE from 'three';
import { Creature } from '../creatures/creature.js';
import { Rng } from '../core/random.js';
import { zoneAt } from './cradle.js';

// Население Колыбели: появление существ, их взаимодействие с игроком и друг с другом.

const ZONE_RANGE = { golden: [8, 32], meadow: [38, 88], edge: [94, 134] };
const ACTIVE_R = 55;    // ближе этого — полная анимация и отрисовка

export class Ecosystem {
  constructor(scene, data, effects, food, seed = 21) {
    this.scene = scene;
    this.data = data;
    this.effects = effects;
    this.food = food;
    this.rng = new Rng(seed);
    this.creatures = [];
    this.founders = {};
    this.respawn = [];
    this.handlers = {};
    for (const [key, def] of Object.entries(data.species)) {
      for (const [zone, n] of Object.entries(def.zones)) {
        for (let i = 0; i < n; i++) this.spawn(key, zone, null);
      }
    }
  }

  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const f of this.handlers[name] || []) f(...a); }

  spawn(key, zone, avoid) {
    const def = this.data.species[key];
    let pos = null;
    for (let i = 0; i < 20; i++) {
      const [x, z] = this.rng.ring(...ZONE_RANGE[zone]);
      if (zoneAt(x, z) === 'rift') continue;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 30) continue;
      pos = { x, z };
      break;
    }
    if (!pos) return null;
    const c = new Creature(def, key, pos, this.rng);
    c.zoneHome = zone;
    this.scene.add(c.object);
    this.creatures.push(c);
    return c;
  }

  spawnFounder(key, pos, radius) {
    const def = this.data.founders[key];
    const c = new Creature({ ...def, speed: key === 'tzarra' ? 1.2 : key === 'garr' ? 4.2 : 3.6 }, key, pos, this.rng, { founder: true, radius });
    this.scene.add(c.object);
    this.creatures.push(c);
    this.founders[key] = c;
    if (key === 'morg') c.riftOk = true;
    return c;
  }

  // родня игрока: дочь или родственница (живут в мире как обычные существа)
  spawnKin(player, pos, trait, behavior) {
    const def = { name: behavior === 'daughter' ? 'Дочь' : 'Родственница', palette: 'player', mutations: player.lineage.mutations.slice(), hp: 12, speed: 3.8, behavior };
    const c = new Creature(def, 'kin', pos, this.rng, { radius: behavior === 'daughter' ? 0.36 : 0.55 });
    c.kin = true;
    c.trait = trait;
    c.grow = behavior === 'daughter' ? 0 : 1;
    if (trait && trait.fx.golden) c.body.mu.uRim.value.set('#ffe3a0');
    c.object.scale.setScalar(1);
    this.scene.add(c.object);
    this.creatures.push(c);
    return c;
  }

  kin(behavior) { return this.creatures.filter((c) => c.alive && c.kin && (!behavior || c.def.behavior === behavior)); }

  remove(c) {
    this.scene.remove(c.object);
    c.body.dispose();
    this.creatures.splice(this.creatures.indexOf(c), 1);
  }

  canPlayerBite(p, c) {
    if (c.kin || c.frozen) return false;
    return !!p.mod.bite;
  }

  // хватает ли сил прокусить: без нужной мутации или роста укус слабый (треть урона)
  fullBite(p, c) {
    for (const need of c.def.needs || []) {
      if (need === 'size2') { if (p.size < 2) return false; continue; }
      if (need === 'jaw') continue;
      if (!need.split('|').some((id) => p.lineage.mutations.includes(id))) return false;
    }
    return true;
  }

  // события, которые существа вызывают во время своего хода
  makeEvents(player) {
    return {
      biteOnPlayer: (c, dmg) => {
        if (player.dead) return;
        if (player.mod.slip && this.rng.chance(player.mod.slip)) { this.emit('slip', c); return; }
        player.hurt(dmg, c.name);
        if (player.mod.thorns && c.damage(player.mod.thorns)) this.kill(c, player);
        this.emit('playerHurt', c, dmg);
        this.effects.burst(player.pos, '#ff6a6a', 12, 3, 0.3);
      },
      killed: (c, by) => this.kill(c, by),
      ink: (pos) => { this.effects.burst(pos, '#1b2050', 40, 3.5, 0.9, 1.6); this.emit('ink', pos); },
      shove: (c, p) => {
        const dir = new THREE.Vector3().subVectors(p.pos, c.pos).setY(0).normalize();
        p.vel.addScaledVector(dir, 9);
        p.body.state.hurt = 0.4;
        this.emit('shove', c);
      },
      ardanShows: (c) => this.emit('ardanShows', c),
      tzarraNear: (c) => this.emit('tzarraNear', c),
    };
  }

  kill(c, by) {
    if (!c.alive && c.dead) return;
    c.alive = false; c.dead = true;
    const [m0, m1] = c.kin ? [1, 1] : (c.def.meat || [2, 3]);
    const n = this.rng.int(m0, m1);
    for (let i = 0; i < n; i++) {
      const a = this.rng.float(0, Math.PI * 2), r = this.rng.float(0.2, c.radius);
      this.food.addMeat(c.pos.x + Math.cos(a) * r, c.pos.z + Math.sin(a) * r);
    }
    this.effects.burst(c.pos, c.house === 'morg' ? '#a35cff' : '#ff9a8a', 26, 4, 0.45, 1.2);
    this.emit('killed', c, by);
    this.remove(c);
    if (!c.kin && !c.house && this.data.species[c.key]) this.respawn.push({ key: c.key, zone: c.zoneHome, t: 25 });
  }

  update(dt, player) {
    const events = this.makeEvents(player);
    const ctx = { player, prey: this.creatures, events, food: this.food };
    const list = this.creatures.slice();
    for (const c of list) {
      if (!c.alive) continue;
      const d = Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z);
      c.active = d < ACTIVE_R;
      c.object.visible = c.active;
      // далёкие существа обновляются реже
      if (!c.active) { c.farT = (c.farT || 0) + dt; if (c.farT < 0.25) continue; c.update(c.farT, ctx); c.farT = 0; }
      else c.update(dt, ctx);
    }

    // столкновения: расталкивание игрока и существ
    for (const c of this.creatures) {
      if (!c.alive || !c.active) continue;
      const dx = c.pos.x - player.pos.x, dz = c.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const min = c.radius + player.radius;
      if (d < min) {
        const push = (min - d);
        const nx = dx / d, nz = dz / d;
        const wP = c.founder ? 0.75 : c.radius / (c.radius + player.radius);
        player.pos.x -= nx * push * wP; player.pos.z -= nz * push * wP;
        c.pos.x += nx * push * (1 - wP); c.pos.z += nz * push * (1 - wP);
        this.contact(c, player, dt);
      }
    }
    for (let i = 0; i < this.creatures.length; i++) {
      const a = this.creatures[i]; if (!a.active) continue;
      for (let j = i + 1; j < this.creatures.length; j++) {
        const b = this.creatures[j]; if (!b.active) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 0.001, min = a.radius + b.radius;
        if (d < min) {
          const k = (min - d) / 2 / d;
          a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k;
        }
      }
    }

    // присоска
    if (player.suck) {
      const c = player.suck;
      if (!c.alive || player.dead) player.suck = null;
      else {
        player.suckT -= dt;
        const dir = new THREE.Vector3().subVectors(player.pos, c.pos).setY(0).normalize();
        const want = c.pos.clone().addScaledVector(dir, c.radius + player.radius * 0.8);
        player.pos.lerp(want, Math.min(1, dt * 8));
        player.vel.copy(c.vel);
        player.body.state.bite = 0.6;
        const drain = 2.2 * dt;
        player.shell = Math.min(player.shellMax, player.shell + drain);
        player.satiety = Math.min(100, player.satiety + drain * 1.5);
        player.dna += drain * 0.7;
        if (this.rng.chance(dt * 4)) this.effects.burst(c.pos, '#ff8fb5', 3, 1.5, 0.25);
        if (c.damage(drain)) this.kill(c, player);
        if (player.suckT <= 0) player.suck = null;
      }
    }

    // возрождение убитых
    for (const r of this.respawn) r.t -= dt;
    const ready = this.respawn.filter((r) => r.t <= 0);
    this.respawn = this.respawn.filter((r) => r.t > 0);
    for (const r of ready) this.spawn(r.key, r.zone, player.pos);
  }

  // касание игрока и существа
  contact(c, p, dt) {
    if (p.dead || c.frozen) return;
    // колючник жалит
    if (c.def.touch && c.cd <= 0) {
      c.cd = 1;
      p.hurt(c.def.touch, c.name);
      this.emit('playerHurt', c, c.def.touch);
      const dir = new THREE.Vector3().subVectors(p.pos, c.pos).setY(0).normalize();
      p.vel.addScaledVector(dir, 5);
    }
    // кислота обжигает всех, кто касается
    if (p.mod.acid && !c.founder && !c.kin) { if (c.damage(p.mod.acid * dt)) { this.kill(c, p); return; } }
  }

  // укус игрока — только по кнопке атаки (как в MOBA)
  playerBite(p, c) {
    if (p.dead || !p.mod.bite || p.biteCd > 0 || !c.alive || !this.canPlayerBite(p, c)) return false;
    const toC = new THREE.Vector3().subVectors(c.pos, p.pos).setY(0);
    if (toC.length() > p.radius + c.radius + 0.6) return false;
    toC.normalize();
    p.heading = Math.atan2(toC.x, toC.z);
    p.biteCd = 0.6;
    p.body.state.bite = 1;
    const full = this.fullBite(p, c);
    const dmg = p.biteDamage() * (full ? 1 : 0.35);
    if (!full) this.emit('weakBite', c);
    c.aggro = 8;
    this.emit('playerBite', c, dmg, full);
    this.effects.burst(c.pos, c.founder ? '#ffffff' : '#ffb0a0', 8, 2.5, 0.28);
    if (c.founder) { c.vel.addScaledVector(toC, 6); this.emit('bitFounder', c); }
    else if (c.damage(dmg)) this.kill(c, p);
    return true;
  }

  // цель для атаки: сначала чужие существа, Дома и основатели — только если рядом больше никого
  attackTarget(p, range = 7) {
    let best = null, bs = Infinity;
    for (const c of this.creatures) {
      if (!c.alive || !this.canPlayerBite(p, c)) continue;
      // своих и мирных не трогаем: клетку Дома можно укусить, только коснувшись её самой
      if ((c.house || c.founder || c.isAlly || c.isSister) && !c.huntingPlayer) continue;
      const d = c.pos.distanceTo(p.pos) - c.radius - p.radius;
      if (d > range) continue;
      const attacker = c.huntingPlayer || (c.chasing && c.chasing.kin);
      const score = d + (c.house || c.founder ? 6 : 0) - (attacker ? 5 : 0);
      if (score < bs) { bs = score; best = c; }
    }
    return best;
  }

  // существо под точкой щелчка (ПК: щёлкнуть по врагу — атаковать его)
  creatureAt(x, z) {
    let best = null, bd = Infinity;
    for (const c of this.creatures) {
      if (!c.alive || c.frozen) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z) - c.radius;
      if (d < 1.2 && d < bd) { bd = d; best = c; }
    }
    return best;
  }

  // ближайшее подходящее для присоски существо (крупнее игрока)
  suckTarget(p) {
    let best = null, bd = Infinity;
    for (const c of this.creatures) {
      if (!c.alive || c.founder || c.kin || c.radius < p.radius * 0.9) continue;
      const d = c.pos.distanceTo(p.pos) - c.radius - p.radius;
      if (d < 1.2 && d < bd) { bd = d; best = c; }
    }
    return best;
  }
}
