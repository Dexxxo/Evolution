import * as THREE from 'three';
import { Creature } from '../creatures/creature.js';
import { zoneAt } from './cradle.js';

// Дома Колыбели (эпизод 2): у каждого основателя есть родня, главы стареют и сменяются,
// а род игрока копит с Домами обиды и долги, которые наследуются.

export const HOUSE_KEYS = ['garr', 'silve', 'ardan', 'tzarra', 'morg'];
export const HOUSE_NAMES = {
  garr: ['Гарр', 'Грох', 'Бракк', 'Ургар', 'Дрэг'],
  silve: ['Сильвэ', 'Лиэнна', 'Аэль', 'Ивра', 'Сэйли'],
  ardan: ['Ардан', 'Тиль', 'Мирон', 'Кэй', 'Рэн'],
  tzarra: ['Тзарра', 'Ши', 'Ормэ', 'Ваэ', 'Оса'],
  morg: ['Морг', 'Нэкс', 'Вальм', 'Ирт', 'Сайг'],
};
export const HOUSE_TITLE = { garr: 'Дом Гарра', silve: 'Дом Сильвэ', ardan: 'Дом Ардана', tzarra: 'Дом Тзарры', morg: 'Дом Морга' };
const PLURAL = { garr: 'Гарры', silve: 'Сильвэ', ardan: 'Арданы', tzarra: 'Тзарры', morg: 'Морги' };

const DEF = {
  garr:   { members: 2, range: [55, 125], mutations: ['jaw', 'flagellum'], speed: 3.7, hp: 16, radius: [0.6, 0.75], life: [380, 520] },
  silve:  { members: 1, range: [8, 34],   mutations: ['glow', 'cilia'],     speed: 3.2, hp: 10, radius: [0.5, 0.6],  life: [420, 560] },
  ardan:  { members: 2, range: [28, 95],  mutations: ['flagellum', 'kin'],  speed: 3.6, hp: 12, radius: [0.5, 0.62], life: [400, 540] },
  tzarra: { members: 1, range: [95, 130], mutations: ['dense', 'chloroplasts'], speed: 1.4, hp: 18, radius: [0.6, 0.7], life: [520, 680] },
  morg:   { members: 3, range: null,      mutations: ['spikes', 'dense'],   speed: 1.5, hp: 20, radius: [0.6, 0.8],  life: [460, 600] },
};

// случайная точка в Разломе (внутри мира)
export function riftPoint(rng) {
  for (let i = 0; i < 30; i++) {
    const x = rng.float(-52, 52), z = rng.float(-134, -108);
    if (Math.hypot(x, z) < 135) return { x, z };
  }
  return { x: 0, z: -118 };
}

export function relWord(v) {
  if (v <= -50) return 'Кровная обида';
  if (v <= -15) return 'Обида';
  if (v < 15) return 'Равнодушие';
  if (v < 50) return 'Долг';
  return 'Союз';
}

export class Houses {
  constructor(eco, rng, effects, hooks) {
    this.eco = eco;
    this.rng = rng;
    this.effects = effects;
    this.hooks = hooks; // { toast(text), relChanged(key, from, to), succession(key, name, gen), morgTouch(target, morg) }
    this.state = {};
    this.members = [];
    this.respawnT = 20;
    this.active = false;
    this.hunt = false;   // событие «Охота Гарров»
    this.sister = null;  // «Клетка-сестра»
    this.peace = {};     // перемирие после подарка: Дом не нападает
    this.coolT = 0;
  }

  // отношения хранятся в роду и наследуются
  rels(player) { return (player.lineage.rel ||= { garr: 0, silve: 0, ardan: 0, tzarra: 0, morg: -20 }); }
  rel(key) { return this.player ? this.rels(this.player)[key] || 0 : 0; }
  change(key, d, why) {
    if (!this.player || !d) return;
    const r = this.rels(this.player);
    const from = r[key] || 0;
    const to = Math.max(-100, Math.min(100, from + d));
    r[key] = to;
    if (relWord(from) !== relWord(to)) this.hooks.relChanged?.(key, from, to, why);
    this.hooks.relDelta?.(key, from, to, why);
  }

  // подарок еды: клетки делятся питательными веществами — так и заводят друзей
  static GIFT = { garr: 6, silve: 10, ardan: 15, tzarra: 10, morg: 10 };
  gift(key) {
    // при кровной обиде подарок — предложение мира: Дом на время перестаёт нападать
    if (this.rel(key) <= -50) { this.peace[key] = 45; this.change(key, 12, 'peace'); return 'peace'; }
    this.change(key, Houses.GIFT[key], 'gift');
    return 'gift';
  }
  feud(key) { return this.rel(key) <= -50 && !(this.peace[key] > 0); }

  // мирная клетка Дома рядом с игроком (кому можно поделиться едой)
  giftTarget(p, range = 6.5) {
    let best = null, bd = range;
    for (const c of this.eco.creatures) {
      if (!c.alive || c.isSister) continue;
      const key = c.house || (c.founder ? c.key : null);
      if (!key || (this.hunt && key === 'garr')) continue;
      if (c.huntingPlayer && this.rel(key) > -50) continue;
      const d = c.pos.distanceTo(p.pos) - c.radius - p.radius;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  start(player, saved) {
    this.player = player;
    this.active = true;
    this.rels(player);
    for (const key of HOUSE_KEYS) {
      if (!this.state[key]) this.state[key] = { gen: 1, name: HOUSE_NAMES[key][0], age: this.rng.float(60, 200), life: this.rng.float(...DEF[key].life) };
    }
    if (saved) {
      Object.assign(this.state, saved.state);
      for (const m of saved.members || []) this.spawnMember(m.k, { x: m.x, z: m.z });
    } else {
      for (const key of HOUSE_KEYS) for (let i = 0; i < DEF[key].members; i++) this.spawnMember(key);
    }
    this.ensureMorgHead(saved?.morgHead);
  }

  ensureMorgHead(pos) {
    if (this.eco.founders.morg?.alive) return;
    const p = pos || { x: 8, z: -128 };
    const c = this.eco.spawnFounder('morg', p, 0.95);
    c.home.set(p.x, 0, p.z);
    c.name = this.state.morg.name;
  }

  homePoint(key) {
    if (key === 'morg') return riftPoint(this.rng);
    const head = this.eco.founders[key];
    for (let i = 0; i < 20; i++) {
      let x, z;
      if (head?.alive && key !== 'silve') { const a = this.rng.float(0, Math.PI * 2), r = this.rng.float(4, 14); x = head.pos.x + Math.cos(a) * r; z = head.pos.z + Math.sin(a) * r; }
      else [x, z] = this.rng.ring(...DEF[key].range);
      if (zoneAt(x, z) !== 'rift' && Math.hypot(x, z) < 132) return { x, z };
    }
    return { x: 0, z: 40 };
  }

  spawnMember(key, pos) {
    const d = DEF[key];
    const p = pos || this.homePoint(key);
    const def = { name: 'Родня: ' + HOUSE_TITLE[key].replace('Дом ', ''), palette: key, mutations: d.mutations, hp: d.hp, speed: d.speed, behavior: 'house', radius: d.radius, meat: key === 'morg' ? [0, 0] : [2, 3] };
    const c = new Creature(def, 'house_' + key, p, this.rng);
    c.house = key;
    c.houses = this;
    c.zoneHome = null;
    if (key === 'morg') c.riftOk = true;
    this.eco.scene.add(c.object);
    this.eco.creatures.push(c);
    this.members.push(c);
    return c;
  }

  count(key) { return this.members.filter((c) => c.alive && c.house === key).length; }

  // смена главы Дома
  succession(key) {
    const st = this.state[key];
    const old = this.eco.founders[key];
    const heir = this.members.find((c) => c.alive && c.house === key);
    const pos = heir ? { x: heir.pos.x, z: heir.pos.z } : old ? { x: old.pos.x, z: old.pos.z } : this.homePoint(key);
    let radius = 0.7, home = null;
    if (old?.alive) {
      radius = old.radius; home = old.home.clone();
      this.effects.burst(old.pos, '#fff0d0', 30, 2.5, 0.4, 1.6);
      this.eco.remove(old);
    }
    if (heir) { heir.alive = false; this.eco.remove(heir); }
    st.gen += 1;
    st.name = HOUSE_NAMES[key][(st.gen - 1) % HOUSE_NAMES[key].length];
    st.age = 0;
    st.life = this.rng.float(...DEF[key].life);
    const c = this.eco.spawnFounder(key, pos, radius);
    if (home) c.home.copy(home);
    if (key === 'silve') c.wander.set(0, 0, 0);
    c.name = st.name;
    this.effects.ring(c.pos, '#ffe6b0', 30, 4, 0.4);
    this.hooks.succession?.(key, st.name, st.gen);
  }

  update(dt, player) {
    if (!this.active) return;
    this.player = player;
    this.members = this.members.filter((c) => c.alive);
    for (const k of Object.keys(this.peace)) this.peace[k] -= dt;
    // обиды со временем остывают: пока живёшь мирно, каждые 20 секунд чуть-чуть
    this.coolT += dt;
    if (this.coolT > 20) {
      this.coolT = 0;
      const r = this.rels(player);
      for (const k of HOUSE_KEYS) if ((r[k] || 0) < (k === 'morg' ? -20 : 0)) r[k] += 1;
    }
    for (const key of HOUSE_KEYS) {
      const st = this.state[key];
      const head = this.eco.founders[key];
      if (!head?.alive) continue;
      head.name = st.name;
      st.age += dt;
      if (st.age > st.life) this.succession(key);
    }
    this.respawnT -= dt;
    if (this.respawnT <= 0) {
      this.respawnT = 40;
      for (const key of HOUSE_KEYS) if (this.count(key) < DEF[key].members) {
        const pos = this.homePoint(key);
        if (Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) > 25) this.spawnMember(key, pos);
      }
    }
  }

  serialize() {
    const m = this.eco.founders.morg;
    return {
      state: this.state,
      members: this.members.filter((c) => c.alive && c !== this.sister).map((c) => ({ k: c.house, x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1) })),
      morgHead: m?.alive ? { x: m.pos.x, z: m.pos.z } : null,
    };
  }

  // отношения при смене поколения: старые обиды понемногу стираются
  inherit(player) {
    const r = this.rels(player);
    for (const k of Object.keys(r)) r[k] = Math.round(r[k] * 0.8);
  }

  // реакции на дела игрока
  onBite(c) {
    if (c.house) this.change(c.house, -10, 'bite');
    else if (c.founder && c.key !== 'morg') this.change(c.key, -15, 'biteHead');
  }

  onKilled(c, by, player) {
    if (by !== player) return;
    if (c.house && c.house !== 'morg') { this.change(c.house, -30, 'kill'); return; }
    // помогла клетке Дома: убила хищника, который за ней гнался
    const v = c.chasing;
    if (v && v.alive && (v.house || v.founder) && v.pos.distanceTo(c.pos) < 14) {
      const key = v.house || v.key;
      if (key !== 'morg') { this.change(key, 20, 'help'); this.hooks.helped?.(key); }
      return;
    }
    // Гарры уважают силу: убитый хищник у них на глазах
    if (c.def.behavior === 'hunter' && !c.kin) {
      for (const m of this.eco.creatures) {
        if (m.alive && (m.house === 'garr' || (m.founder && m.key === 'garr')) && m.pos.distanceTo(c.pos) < 22) { this.change('garr', 6, 'strength'); break; }
      }
    }
  }
}

// ---------- поведение родни Дома ----------
const tmp = new THREE.Vector3();
Creature.prototype.behaviors.house = function house(dt, ctx, p, toP) {
  const H = this.houses, key = this.house, rel = H.rel(key);
  const prey = ctx.prey;
  // все, кроме Гарров и Моргов, боятся хищников
  if (key !== 'garr' && key !== 'morg' && !this.isSister) {
    for (const c of prey) {
      if (c.alive && c.def.behavior === 'hunter' && c.pos.distanceTo(this.pos) < 7) { this.flee(c.pos, this.speed * 1.3, dt); return; }
    }
  }
  if (this.fleeT > 0 && key !== 'morg') { this.flee(p.pos, this.speed * 1.4, dt); return; }

  if (key === 'garr') {
    const hostile = (H.feud(key) || H.hunt) && !p.dead;
    if (hostile) {
      // охота на игрока и дочерей
      let target = toP < 16 ? p : null, bd = toP;
      for (const c of prey) if (c.alive && c.kin) { const d = c.pos.distanceTo(this.pos); if (d < 14 && d < bd) { bd = d; target = c; } }
      if (target) {
        if (this.lungeCd <= 0 && bd < 5) { this.lungeT = 0.5; this.lungeCd = 4; }
        this.steer(target.pos, this.speed * 1.1, dt, 3);
        if (bd < this.radius + (target.radius || 0.6) + 0.3 && this.cd <= 0) {
          this.cd = 1.6; this.body.state.bite = 1; this.fleeT = 0;
          if (target === p) ctx.events.biteOnPlayer(this, 6);
          else if (target.damage(6)) ctx.events.killed(target, this);
        }
        return;
      }
    }
    // охотится на пузырников
    let best = null, bd = 10;
    for (const c of prey) {
      if (!c.alive || c.def.behavior !== 'grazer') continue;
      const d = c.pos.distanceTo(this.pos);
      if (d < bd) { bd = d; best = c; }
    }
    if (best) {
      this.steer(best.pos, this.speed, dt, 2);
      if (bd < this.radius + best.radius + 0.3 && this.cd <= 0) { this.cd = 1.4; this.body.state.bite = 1; if (best.damage(6)) ctx.events.killed(best, this); }
      return;
    }
  }

  if (key === 'ardan' && (rel >= 15 || this.isSister)) {
    // защищает дочерей (и сестра — саму игрока) от хищников
    const guard = [...prey.filter((c) => c.alive && c.kin && c !== this)];
    if (this.isSister) guard.push(p);
    for (const c of prey) {
      if (!c.alive || c.def.behavior !== 'hunter') continue;
      if (guard.some((g) => g.pos.distanceTo(c.pos) < 9)) {
        this.steer(c.pos, this.speed * 1.4, dt, 4);
        if (c.pos.distanceTo(this.pos) < this.radius + c.radius + 0.4 && this.cd <= 0) {
          this.cd = 1.2; this.body.state.bite = 1;
          tmp.subVectors(c.pos, this.pos).setY(0).normalize();
          c.vel.addScaledVector(tmp, 9); c.fleeT = 3; c.state = 'retreat'; c.cd = 2;
          c.damage(3);
          H.effects.burst(c.pos, '#7fc4ff', 10, 2.5, 0.3);
        }
        return;
      }
    }
    if (this.isSister && !p.dead) {
      const a = this.t * 0.3;
      tmp.set(p.pos.x + Math.sin(a) * (3 + p.radius), 0, p.pos.z + Math.cos(a) * (3 + p.radius));
      this.steer(tmp, toP > 7 ? this.speed * 1.3 : this.speed * 0.7, dt, 2);
      return;
    }
  }
  if (key === 'ardan' && H.feud(key) && toP < 10) { this.flee(p.pos, this.speed, dt); return; }
  if (key === 'silve' && rel < 0 && toP < 5 && !p.dead) { this.flee(p.pos, this.speed, dt); return; }

  if (key === 'morg') {
    // ищет живое тепло у Разлома и «успокаивает» его
    let target = null, bd = 9;
    if (!p.dead && toP < bd && (p.pos.z < -100)) { target = p; bd = toP; }
    for (const c of prey) {
      if (!c.alive || c === this || c.house === 'morg' || c.founder || c.frozen) continue;
      if (c.pos.z > -98) continue;
      const d = c.pos.distanceTo(this.pos);
      if (d < bd) { bd = d; target = c; }
    }
    if (target) {
      this.steer(target.pos, this.speed * 1.25, dt, 1.5);
      if (bd < this.radius + (target.radius || 0.6) + 0.35 && this.cd <= 0) {
        this.cd = 3.5;
        H.hooks.morgTouch?.(target, this);
      }
      return;
    }
    if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.04)) { const q = riftPoint(this.rng); this.wander.set(q.x, 0, q.z); }
    this.steer(this.wander, this.speed * 0.5, dt, 0.6);
    return;
  }

  // мирная жизнь: пастись в своих местах
  if (this.pos.distanceTo(this.wander) < 2 || this.rng.chance(dt * 0.04)) {
    const q = H.homePoint(key); this.wander.set(q.x, 0, q.z);
  }
  const pause = Math.sin(this.t * 0.35 + this.radius * 9) > 0.65;
  this.steer(this.wander, pause ? 0.15 : this.speed * 0.5, dt, 1);
};

// глава Дома Морга: стоит в глубине Разлома и смотрит
Creature.prototype.behaviors.morgHead = function morgHead(dt, ctx, p, toP) {
  this.steer(this.home, toP < 6 ? 0.2 : 0.4, dt, 0.5);
};
