import { pathOf } from '../evolution/paths.js';
import * as THREE from 'three';
import { Devourer, DEV_R } from '../creatures/devourer.js';
import { Creature } from '../creatures/creature.js';

// Эпизод 3 «Пожиратель»: набеги, подготовка, союзники из Домов, бой в Разломе.
// Состояние эпизода живёт в роду: player.lineage.ep3.

const ALLY_N = { garr: 2, silve: 1, ardan: 2, tzarra: 1 };
const tmp = new THREE.Vector3();

export class Episode3 {
  constructor(d) {
    Object.assign(this, d); // scene, eco, effects, cradle, hud, audio, bubbles, lines, rng, camera, houses, hooks
    this.active = false;
    this.raid = null;
    this.fight = null;
    this.souls = [];
    this.allies = [];
    this.touchCd = 0;
  }

  get st() { return this.player.lineage.ep3; }

  begin(player) {
    player.lineage.ep = 3;
    player.lineage.ep3 = { startGen: player.lineage.generation, raids: 0, broken: [false, false, false, false], called: false, done: false, said: {}, raidT: 75 };
    this.activate(player);
  }

  activate(player) {
    this.player = player;
    this.active = true;
    if (!this.dev) this.dev = new Devourer(this.scene);
    this.dev.setBroken(this.st.broken);
    this.dev.show(false);
  }

  // ---------- общее: столкновения с Пожирателем ----------
  contactPlayer(dt, pushR, mouthDmg) {
    const p = this.player, dev = this.dev;
    if (p.dead) return;
    const d = Math.hypot(p.pos.x - dev.pos.x, p.pos.z - dev.pos.z);
    // всасывание
    if (d < DEV_R * 2.4 && this.dev.state !== 'daze') {
      tmp.set(dev.pos.x - p.pos.x, 0, dev.pos.z - p.pos.z).normalize();
      p.pos.addScaledVector(tmp, (1 - d / (DEV_R * 2.4)) * 3.2 * dt);
    }
    // тело выталкивает, пасть кусает
    const lim = pushR + p.radius;
    this.touchCd -= dt;
    if (d < lim) {
      tmp.set(p.pos.x - dev.pos.x, 0, p.pos.z - dev.pos.z).normalize();
      p.pos.set(dev.pos.x + tmp.x * lim, p.pos.y, dev.pos.z + tmp.z * lim);
      p.vel.addScaledVector(tmp, 6);
      const m = dev.mouth;
      const dm = Math.hypot(p.pos.x - m.x, p.pos.z - m.z);
      if (this.touchCd <= 0) {
        this.touchCd = 1.1;
        if (dm < DEV_R * 0.55 + p.radius) { p.hurt(mouthDmg, 'Пожиратель'); p.frost = Math.min(100, (p.frost || 0) + 15); this.effects.burst(p.pos, '#ff5a3a', 20, 3, 0.4); this.audio.hurt?.(); }
        else p.hurt(6, 'Пожиратель');
      }
    }
    if (this.camera) this.camera.shake = Math.max(this.camera.shake || 0, Math.max(0, 1 - d / 45) * 0.5);
  }

  // съедает всё живое, чего коснётся
  eatAround() {
    const dev = this.dev;
    for (const c of this.eco.creatures) {
      if (!c.alive || c.founder || c.frozen || c.isAlly) continue;
      if (Math.hypot(c.pos.x - dev.pos.x, c.pos.z - dev.pos.z) > DEV_R + c.radius) continue;
      if (c.kin) { this.player.lostDaughters = (this.player.lostDaughters || 0) + 1; this.hud.toast(c.def.behavior === 'daughter' ? 'Дочь съедена' : 'Родственница съедена', 2.6); this.audio.kinLost(); }
      c.alive = false;
      this.effects.burst(c.pos, '#a35cff', 16, 2, 0.35, 1.2);
      this.eco.remove(c);
    }
  }

  // ---------- набег ----------
  startRaid() {
    const s = this.rng.chance(0.5) ? 1 : -1;
    const x0 = this.rng.float(-30, 30);
    const pts = [[x0, -92], [s * 52, -42], [s * 62, 22], [s * 34, 70], [-s * 30, 78], [-s * 64, 20], [-s * 50, -50], [x0 * 0.5, -112]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.raid = { pts, i: 0, t: 0, sinking: 0 };
    this.dev.pos.set(x0, -26, -116);
    this.dev.heading = 0;
    this.dev.show(true);
    this.dev.set('raid');
    this.hud.toast('«' + this.lines.voice.raid + '»', 5, true);
    this.audio.tone(40, 4, 'sawtooth', 0.07, 0.6);
    setTimeout(() => this.hud.showHint('Пожиратель вышел из Разлома! Плыви к Источнику, в золотой свет', 6), 1200);
  }

  updateRaid(dt) {
    const r = this.raid, dev = this.dev, p = this.player;
    r.t += dt;
    if (r.i < r.pts.length) {
      dev.pos.y = Math.min(0, dev.pos.y + dt * 9);
      // свет Источника его отталкивает
      const d0 = Math.hypot(dev.pos.x, dev.pos.z);
      if (d0 < 40) { dev.pos.x *= 40 / d0; dev.pos.z *= 40 / d0; }
      if (dev.swimTo(r.pts[r.i], 5.4, dt, 0.9) < 5) r.i++;
      this.eatAround();
      this.contactPlayer(dt, DEV_R, 30);
    } else {
      r.sinking += dt;
      dev.vel.multiplyScalar(0.95);
      dev.pos.y -= dt * 8;
      if (r.sinking > 3.5) {
        dev.show(false);
        this.raid = null;
        this.st.raids++;
        this.st.raidT = this.rng.float(190, 250);
        this.hud.toast('«' + this.lines.voice.raidEnd + '»', 3.5, true);
        if (!this.st.said.alone) { this.st.said.alone = true; setTimeout(() => this.hud.toast('«' + this.lines.voice.alone + '»', 5.5, true), 5000); setTimeout(() => this.hud.showHint('Союзниками станут Дома, у которых перед родом Долг (15+). Подплыви к мирной клетке Дома и нажми «Поделиться едой», спасай их клетки от хищников. Подробно — в паузе, «Дома Колыбели»', 9), 11000); }
      }
    }
    dev.update(dt);
  }

  // ---------- бой ----------
  startFight() {
    const p = this.player, dev = this.dev;
    this.fight = { phase: 'rise', t: 0, target: null, at: new THREE.Vector3(), dazeBonus: 0, cycle: 0 };
    dev.pos.set(p.pos.x * 0.5, -26, Math.min(-112, p.pos.z - 16));
    dev.heading = Math.PI;
    dev.show(true);
    this.audio.tone(36, 5, 'sawtooth', 0.08, 0.5);
    // союзники
    const R = this.houses.rels(p);
    const came = [];
    for (const key of Object.keys(ALLY_N)) {
      if ((R[key] || 0) < 15) continue;
      came.push(this.lines.allies[key]);
      for (let i = 0; i < ALLY_N[key]; i++) {
        const a = this.rng.float(0, 6.28);
        const c = this.houses.spawnMember(key, { x: p.pos.x + Math.cos(a) * 5, z: p.pos.z + 6 + Math.sin(a) * 3 });
        c.isAlly = true; c.riftOk = true; c.ep3 = this; c.allyKey = key; c.def.behavior = 'ally'; c.phase = a;
        this.allies.push(c);
      }
    }
    setTimeout(() => this.hud.showHint(came.length ? came.join(' · ') : this.lines.allies.none, 5), 2500);
    setTimeout(() => this.hud.toast('«' + this.lines.voice.hit + '»', 4.5, true), 7000);
  }

  endFight() {
    for (const a of this.allies) { a.isAlly = false; a.def.behavior = 'house'; }
    this.allies = [];
    this.fight = { phase: 'leave', t: 0 };
    this.dev.hideRing();
  }

  updateFight(dt) {
    const f = this.fight, dev = this.dev, p = this.player;
    f.t += dt;
    dev.update(dt);
    if (f.phase === 'leave') {
      dev.pos.y -= dt * 8;
      if (f.t > 3.5) { dev.show(false); this.fight = null; }
      return;
    }
    if (f.phase === 'dying') {
      dev.body.state.hurt = 0.5 + Math.sin(f.t * 20) * 0.5;
      if (this.camera) this.camera.shake = 0.8;
      dev.pos.y -= dt * (f.t > 2 ? 7 : 0.5);
      if (f.t > 1 && Math.random() < 0.3) this.effects.burst(dev.pos.clone().add(new THREE.Vector3(this.rng.float(-6, 6), this.rng.float(0, 5), this.rng.float(-6, 6))), '#c9a4ff', 8, 3, 0.4, 1.4);
      if (f.t > 5.5) { dev.show(false); this.fight = null; this.st.done = true; this.endFight(); this.fight = null; this.hooks.climax?.(); }
      return;
    }
    if (p.dead) { this.endFight(); return; }
    const set = (ph) => { f.phase = ph; f.t = 0; };
    dev.pos.y = Math.min(0, dev.pos.y + dt * 8);
    // держится в Разломе и рядом
    if (dev.pos.z > -88) dev.pos.z = -88;
    switch (f.phase) {
      case 'rise':
        if (f.t > 3) set('hunt');
        break;
      case 'hunt': {
        if (f.t < dt * 1.5) {
          const ardan = this.allies.filter((a) => a.alive && a.allyKey === 'ardan');
          f.target = ardan.length && this.rng.chance(0.35) ? this.rng.pick(ardan) : p;
        }
        dev.swimTo(f.target.alive === false ? p.pos : f.target.pos, 3.2, dt, 1.4);
        this.contactPlayer(dt, DEV_R, 25);
        if (f.t > 5.5) { f.at.copy(f.target === p ? p.pos : f.target.pos); set('tele'); this.audio.tone(220, 1.1, 'square', 0.03, 1.6); }
        break;
      }
      case 'tele':
        dev.vel.multiplyScalar(0.9);
        dev.telegraph(f.at, f.t / 1.2);
        this.contactPlayer(dt, DEV_R, 25);
        if (f.t > 1.2) { set('lunge'); dev.hideRing(); }
        break;
      case 'lunge': {
        tmp.set(f.at.x - dev.pos.x, 0, f.at.z - dev.pos.z);
        const d = tmp.length();
        dev.heading = Math.atan2(tmp.x, tmp.z);
        if (d > 0.5) dev.pos.addScaledVector(tmp.normalize(), Math.min(d, 24 * dt));
        dev.vel.set(0, 0, 0);
        this.contactPlayer(dt, DEV_R, 30);
        if (f.t > 0.8 || d < 0.6) {
          set('daze'); f.cycle++;
          f.dazeBonus = this.allies.some((a) => a.alive && a.allyKey === 'silve') ? 1.8 : 0;
          if (f.dazeBonus) this.effects.ring(dev.pos, '#ffffff', 60, 6, 0.5);
          this.effects.ring(dev.pos, '#a35cff', 50, 5, 0.5);
          if (this.camera) this.camera.shake = 0.7;
          this.audio.tone(60, 0.8, 'sawtooth', 0.06, 0.5);
        }
        break;
      }
      case 'daze':
        dev.vel.multiplyScalar(0.8);
        this.contactPlayer(dt, DEV_R * 0.78, 0);
        if (f.t > 4 + f.dazeBonus) set('hunt');
        break;
    }
    dev.state = f.phase;
    this.hitCrystals(dt);
    if (!dev.alive) { f.phase = 'dying'; f.t = 0; dev.hideRing(); this.hud.toast('«' + this.lines.voice.win + '»', 5, true); }
  }

  // удары по кристаллам
  hitCrystals(dt) {
    const p = this.player, dev = this.dev, f = this.fight;
    this.hitCd = (this.hitCd || 0) - dt;
    for (let i = 0; i < dev.crystals.length; i++) {
      const c = dev.crystals[i];
      if (c.broken) continue;
      const w = dev.crystalWorld(i);
      const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
      if (d > 2.1 + p.radius || this.hitCd > 0) continue;
      this.hitCd = 0.7;
      if (f.phase !== 'daze') {
        this.audio.tone(1200, 0.15, 'triangle', 0.03);
        if (!this.st.said.hard) { this.st.said.hard = true; this.hud.showHint('Сейчас не пробить. Жди, когда он замрёт после броска', 4); }
        continue;
      }
      this.damageCrystal(i, (p.mod.bite ? 1.5 : 1) + (p.dashT > 0 ? 0.5 : 0));
      p.body.state.bite = 1;
      tmp.set(p.pos.x - dev.pos.x, 0, p.pos.z - dev.pos.z).normalize();
      p.vel.addScaledVector(tmp, 5);
    }
  }

  damageCrystal(i, n) {
    const dev = this.dev, c = dev.crystals[i];
    if (c.broken) return;
    c.hp -= n; c.flash = 1;
    const w = dev.crystalWorld(i);
    this.effects.burst(w, '#c9a4ff', 12, 3, 0.35, 1.2);
    this.audio.bite();
    if (c.hp <= 0) {
      dev.breakCrystal(i);
      this.st.broken[i] = true;
      this.effects.ring(w, '#ffffff', 40, 4, 0.5);
      this.effects.burst(w, '#fff6dc', 40, 5, 0.6, 1.8);
      this.audio.bell(660, 0.06);
      this.souls.push({ p: w.clone(), from: w.clone(), t: 0 });
      if (!this.st.said.soul) { this.st.said.soul = true; setTimeout(() => this.hud.toast('«' + this.lines.voice.soul + '»', 4, true), 2500); }
    }
  }

  updateSouls(dt) {
    for (const s of this.souls) {
      s.t += dt / 3.5;
      const k = Math.min(1, s.t);
      s.p.set(s.from.x * (1 - k), s.from.y + Math.sin(k * Math.PI) * 18 + k * 4, s.from.z * (1 - k));
      this.effects.burst(s.p, '#fff3d0', 1, 0.4, 0.3, 1.1);
    }
    this.souls = this.souls.filter((s) => s.t < 1);
  }

  // ---------- каждый кадр ----------
  update(dt, player) {
    if (!this.active || !dt) return;
    this.player = player;
    const st = this.st;
    this.updateSouls(dt);
    if (st.done) return;
    if (this.fight) { this.updateFight(dt); return; }
    if (this.raid) { this.updateRaid(dt); return; }
    st.raidT -= dt;
    if (st.raidT <= 0 && !player.dead) this.startRaid();
    // подсказка Тзарры
    const tz = this.eco.founders.tzarra;
    if (tz?.alive && !st.said.tz && tz.pos.distanceTo(player.pos) < 6) { st.said.tz = true; this.bubbles.say(tz, tz.name || 'Тзарра', this.lines.tzarra, '#9dffbf', 5.5); }
    // зов на бой
    if (!st.called && st.raids >= 1 && player.size === 3 && !player.dead) {
      st.called = true;
      this.hud.toast('«' + this.lines.voice.call + '»', 5, true);
      setTimeout(() => this.hud.showHint('Плыви в Разлом, на север. Бей кристаллы, когда он замрёт', 6), 5200);
    }
    if (st.called && player.pos.z < -104 && !player.dead && player.size === 3) this.startFight();
    this.showGoal(dt);
  }

  // цель на экране: что сделать до боя и кто придёт на помощь
  showGoal(dt) {
    this.goalT = (this.goalT || 0) - dt;
    if (this.goalT > 0) return;
    this.goalT = 0.5;
    const el = document.getElementById('goal'), st = this.st, p = this.player;
    if (!el) return;
    const show = !st.done && !this.fight && !p.dead;
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const R = this.houses.rels(p), NAME = { garr: 'Гарры', silve: 'Сильвэ', ardan: 'Арданы', tzarra: 'Тзарра' };
    const allies = Object.keys(ALLY_N).map((k) => ((R[k] || 0) >= 15 ? `${NAME[k]} ✓` : `${NAME[k]} ${R[k] || 0}`)).join(', ');
    const lines = st.called
      ? ['Плыви в Разлом на север — бой с Пожирателем', `Придут: ${allies}`]
      : [`${p.size === 3 ? '✓' : '○'} Взрослая ${p.size}/3 · ${st.raids >= 1 ? '✓' : '○'} Переживи набег у Источника`, `Союзники (нужно 15): ${allies}`];
    const ql = this.questLine?.();
    if (ql) lines.push(ql);
    const txt = lines.join('\n');
    if (el.lastChild.textContent !== txt) el.lastChild.textContent = txt;
  }

  onDeath() {
    if (this.fight && this.fight.phase !== 'dying') this.endFight();
  }

  onNewLife(player) {
    this.player = player;
    if (this.raid) { this.dev.show(false); this.raid = null; this.st.raidT = 120; }
  }
}

// союзники в бою
Creature.prototype.behaviors.ally = function ally(dt, ctx, p, toP) {
  const E = this.ep3, dev = E.dev, f = E.fight;
  if (!f || !dev) { this.steer(p.pos, this.speed, dt, 1); return; }
  this.phase += dt * 0.5;
  const ring = (r) => { tmp.set(dev.pos.x + Math.cos(this.phase) * r, 0, dev.pos.z + Math.sin(this.phase) * r); this.steer(tmp, this.speed * 1.2, dt, 2); };
  // от тела Пожирателя отскакивают
  const dd = Math.hypot(this.pos.x - dev.pos.x, this.pos.z - dev.pos.z);
  if (dd < DEV_R + this.radius) { tmp.set(this.pos.x - dev.pos.x, 0, this.pos.z - dev.pos.z).normalize(); this.pos.set(dev.pos.x + tmp.x * (DEV_R + this.radius), 0, dev.pos.z + tmp.z * (DEV_R + this.radius)); }
  switch (this.allyKey) {
    case 'garr':
      if (f.phase === 'daze') {
        let bi = -1, bd = 1e9, bw = null;
        dev.crystals.forEach((c, i) => { if (c.broken) return; const w = dev.crystalWorld(i); const d = Math.hypot(w.x - this.pos.x, w.z - this.pos.z); if (d < bd) { bd = d; bi = i; bw = w; } });
        if (bi >= 0) {
          this.steer(bw, this.speed * 1.4, dt, 4);
          if (bd < 2.6 && this.cd <= 0) { this.cd = 1.8; this.body.state.bite = 1; E.damageCrystal(bi, 0.5); }
          return;
        }
      }
      ring(DEV_R + 6);
      break;
    case 'ardan': ring(DEV_R + 3.5); break;
    case 'silve': ring(DEV_R + 9); break;
    case 'tzarra': {
      const a = this.phase;
      tmp.set(p.pos.x + Math.cos(a) * 2.5, 0, p.pos.z + Math.sin(a) * 2.5);
      this.steer(tmp, this.speed * 2, dt, 2);
      if (toP < 5 && !p.dead) { p.shell = Math.min(p.shellMax, p.shell + 2.2 * dt); if (Math.random() < dt * 2) E.effects.burst(p.pos, '#9dffbf', 2, 1, 0.3); }
      break;
    }
  }
};

// Склонности рода → морская форма на Пороге эпохи I
const TEND = {
  hunter: ['jaw', 'sharp_jaw', 'spikes', 'acid'],
  light: ['glow', 'eyespot', 'chloroplasts'],
  vital: ['dense', 'longlife', 'slime', 'vacuole'],
  flock: ['kin', 'cilia'],
  cold: ['cold'],
  parasite: ['sucker'],
  agile: ['flagellum', 'dash'],
};
export function seaForm(lineage) {
  // путь рода (развилки Колыбели) решает форму; старые сохранения — по склонностям
  const path = pathOf(lineage.mutations);
  if (path.form) return path.form;
  const score = {};
  for (const k of Object.keys(TEND)) score[k] = lineage.mutations.filter((m) => TEND[k].includes(m)).length;
  if (lineage.ep2?.events?.frozen) score.cold += 2;
  // ловкость усиливает хищника
  score.hunter += score.agile * 0.5;
  delete score.agile;
  let best = 'vital', bv = -1;
  for (const [k, v] of Object.entries(score)) if (v > bv) { bv = v; best = k; }
  return best;
}
