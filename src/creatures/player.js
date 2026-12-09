import * as THREE from 'three';
import { CellBody, PALETTES } from './cellBody.js';
import { WORLD, zoneAt } from '../world/cradle.js';
import { clamp } from '../core/random.js';

// Клетка игрока: показатели (план эпизода 1, раздел 4), движение, еда, рост, ДНК.

export const SIZE_RADIUS = [0, 0.6, 0.85, 1.15];
export const SIZE_GROWTH = [0, 0, 60, 160];
export const BASE = { shell: 30, speed: 4, life: 300, dnaFirst: 40, dnaMul: 1.35, hunger: 1, reserveMax: 100 };

export class Player {
  constructor(scene, book) {
    this.scene = scene;
    this.book = book;
    this.body = new CellBody(PALETTES.player, 1.3);
    scene.add(this.body.object);
    this.pos = new THREE.Vector3(4, 0, 22);
    this.vel = new THREE.Vector3();
    this.heading = Math.PI; // смотрит на север (-Z)
    this.lineage = { generation: 1, mutations: [], affinities: {} };
    this.traitBook = null; // задаётся из main: { byId }
    this.light = new THREE.PointLight('#9ff6ea', 7, 8, 1.8);
    scene.add(this.light);
    this.newLife();
  }

  // Новая жизнь: наследница получает все мутации рода, но начинает маленькой (закон 2).
  newLife(heir = {}) {
    this.trait = heir.trait || null;
    this.bloodMemory = !!heir.bloodMemory;
    this.frost = 0;
    this.recalc();
    const m = this.mod;
    this.reachedMaturity = false;
    this.size = 1;
    this.growth = 0;
    this.dna = 0;
    this.dnaNeed = this.calcDnaNeed();
    this.satiety = 100;
    this.reserve = 0;
    this.age = 0;
    this.life = BASE.life * (1 + m.life);
    this.dashCd = 0;
    this.dashT = 0;
    this.dead = false;
    this.eaten = { algae: 0, spark: 0, meat: 0 };
    this.biteCd = 0;
    this.suck = null;
    this.suckT = 0;
    this.lastHitBy = null;
    this.kills = 0;
    this.shellMax = this.calcShellMax();
    this.shell = this.shellMax;
    this.body.setMutations(this.lineage.mutations);
    this.body.clearWounds?.();
    this.body.setScale(SIZE_RADIUS[1]);
    this.visualScale = SIZE_RADIUS[1];
    this.body.object.visible = true;
    this.body.mu.uRim.value.set(this.mod.golden ? '#ffe3a0' : '#a8fff0');
  }

  // мутации рода + врождённая черта + «кровь помнит»
  recalc() {
    const m = this.book.stats(this.lineage.mutations);
    for (const k of ['dnaGain', 'biteMul', 'hot', 'divideCost', 'affMul', 'dnaNeed', 'golden']) m[k] = m[k] || 0;
    if (this.trait) for (const [k, v] of Object.entries(this.trait.fx)) m[k] = (m[k] || 0) + v;
    if (this.bloodMemory) m.shell += 0.15;
    if (this.lineage.scale) m.dnaGain += 0.1; // Чешуя Ваэлора
    if (this.lineage.rootMark) m.shell += 0.1; // Метка Корней
    if (this.lineage.ep2?.events?.bloom) m.divideCost -= 15; // Цветение
    this.mod = m;
  }

  calcDnaNeed() { return BASE.dnaFirst * Math.pow(BASE.dnaMul, this.lineage.mutations.length) * (1 + this.mod.dnaNeed); }
  get divideCost() { return BASE.reserveMax + this.mod.divideCost; }

  calcShellMax() {
    const sizeK = [0, 1, 1.5, 2][this.size];
    const ageK = this.ageStage() === 'young' ? 0.8 : 1;
    return BASE.shell * (1 + this.mod.shell) * sizeK * ageK;
  }

  get radius() { return SIZE_RADIUS[this.size]; }
  get ageFrac() { return clamp(this.age / this.life, 0, 1); }
  ageStage() { const f = this.age / this.life; return f < 0.25 ? 'young' : f < 0.75 ? 'prime' : 'old'; }
  get maxSpeed() {
    const old = this.ageStage() === 'old' ? 0.8 : 1;
    return BASE.speed * (1 + this.mod.speed) * old * (1 + (this.size - 1) * 0.08);
  }
  get canEat() { return { algae: true, spark: true, meat: !!(this.mod.bite || this.mod.acid) }; }
  radiusFor(size) { return SIZE_RADIUS[size]; }
  biteDamage() {
    const age = this.ageStage() === 'old' ? 0.85 : 1;
    return this.mod.bite * age * (1 + (this.size - 1) * 0.25) * (1 + this.mod.biteMul);
  }

  addMutation(id) {
    this.lineage.mutations.push(id);
    const m = this.book.byId[id];
    for (const [k, v] of Object.entries(m.aff || {})) this.lineage.affinities[k] = (this.lineage.affinities[k] || 0) + v * (1 + this.mod.affMul);
    const before = this.shellMax;
    this.recalc();
    this.shellMax = this.calcShellMax();
    this.shell += Math.max(0, this.shellMax - before);
    this.life = BASE.life * (1 + this.mod.life);
    this.dnaNeed = this.calcDnaNeed();
    this.body.setMutations(this.lineage.mutations);
    this.body.sprout(id);
  }

  // food: { satiety, dna, growth }
  feed(food) {
    const young = this.ageStage() === 'young' ? 1.25 : this.ageStage() === 'old' ? 0.75 : 1;
    this.dna += food.dna * young * (1 + this.mod.dnaGain);
    this.growth += food.growth;
    const room = 100 - this.satiety;
    const add = Math.min(room, food.satiety);
    this.satiety += add;
    const extra = food.satiety - add;
    this.reserve = Math.min(BASE.reserveMax, this.reserve + (extra * 0.8 + food.satiety * 0.22) * (1 + this.mod.reserve));
    this.body.state.bite = 1;
    let grew = false;
    if (this.size < 3 && this.growth >= SIZE_GROWTH[this.size + 1]) {
      this.size++;
      if (this.size === 3) this.reachedMaturity = true;
      const before = this.shellMax;
      this.shellMax = this.calcShellMax();
      this.shell += this.shellMax - before;
      grew = true;
    }
    return grew;
  }

  hurt(amount, by = null) {
    if (this.dead) return;
    if (this.god && by !== 'отладка') return;
    if (by) this.lastHitBy = by;
    this.suck = null;
    this.shell -= amount;
    this.body.state.hurt = 1;
    if (this.shell <= 0) { this.shell = 0; this.dead = true; this.deathCause = 'shell'; }
  }

  update(dt, move, zone, wantDash) {
    // возраст
    const prevStage = this.ageStage();
    this.age += dt;
    if (this.ageStage() !== prevStage) this.shellMax = this.calcShellMax();
    if (this.age >= this.life && !this.dead) { this.dead = true; this.deathCause = 'age'; }

    // голод
    let hunger = BASE.hunger * (1 + this.mod.hunger);
    if (zone === 'edge' && !this.mod.cold) hunger *= 1.3;
    this.satiety -= hunger * dt;
    if (this.mod.photo && zone === 'golden') this.satiety += 0.6 * dt;
    this.satiety = clamp(this.satiety, 0, 100);
    if (this.satiety <= 0) { this.hurt(1 * dt); if (this.dead) this.deathCause = 'hunger'; }
    else if (this.satiety > 30) this.shell = Math.min(this.shellMax, this.shell + 0.5 * dt);

    // рывок
    this.biteCd = Math.max(0, this.biteCd - dt);
    this.inLight = zone === 'golden';
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashT = Math.max(0, this.dashT - dt);
    let dashed = false;
    if (wantDash && this.mod.dash && this.dashCd <= 0) {
      this.dashCd = 6; this.dashT = 0.6; dashed = true;
      const dir = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      this.vel.addScaledVector(dir, this.maxSpeed * 2.2);
    }

    // движение с инерцией
    const chill = 1 - (this.frost || 0) * 0.0055;
    const max = this.maxSpeed * chill * (this.dashT > 0 ? 3 : 1);
    const accel = 9 * (1 + this.mod.turn);
    const want = new THREE.Vector3(move.x, 0, move.y).multiplyScalar(this.maxSpeed * chill);
    this.vel.x += (want.x - this.vel.x) * Math.min(1, dt * (this.dashT > 0 ? 1 : accel * 0.35));
    this.vel.z += (want.z - this.vel.z) * Math.min(1, dt * (this.dashT > 0 ? 1 : accel * 0.35));
    const sp = this.vel.length();
    if (sp > max) this.vel.multiplyScalar(max / sp);

    // мягкие границы мира и холод Разлома
    const r = Math.hypot(this.pos.x, this.pos.z);
    let pushed = false;
    if (r > WORLD.radius - 6) {
      const k = (r - (WORLD.radius - 6)) / 6;
      this.vel.x -= (this.pos.x / r) * k * 14 * dt;
      this.vel.z -= (this.pos.z / r) * k * 14 * dt;
      pushed = true;
    }
    if (!this.riftOpen && (zoneAt(this.pos.x, this.pos.z) === 'rift' || this.pos.z < -110)) {
      this.vel.z += 16 * dt * clamp((-this.pos.z - 105) / 10, 0, 1);
      if (this.pos.z < -108) pushed = 'rift';
    }

    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.sin(this.age * 1.3) * 0.12;

    // поворот по движению
    if (sp > 0.25) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * (4 + this.mod.turn * 4));
    }

    // облик
    this.visualScale += (this.radius - this.visualScale) * Math.min(1, dt * 2.5);
    this.body.setScale(this.visualScale);
    this.body.object.position.copy(this.pos);
    this.body.object.rotation.y = this.heading;
    this.body.update(dt, this.vel, clamp(sp / (this.maxSpeed * 1.2), 0, 1), { age: this.ageStage() === 'old' ? (this.ageFrac - 0.75) * 4 : 0 });
    this.light.position.set(this.pos.x, this.pos.y + 1.5, this.pos.z);

    return { dashed, pushed };
  }
}
