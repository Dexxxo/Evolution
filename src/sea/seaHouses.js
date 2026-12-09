import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';
import { buildEggs } from './brood.js';

// Эпоха II: Дома в море — пять родов, которые живут и эволюционируют сами, по своему характеру
// и в своём темпе, а не подстраиваются под игрока. У каждого Дома свои часы поколений и свой путь:
// каждое новое поколение берёт следующую ступень пути, и это видно на их рыбах.
// Дома едят, откладывают икру и отвечают делами: за убитую рыбу шлют охотников, за съеденную
// икру объявляют кровную обиду, за спасённую рыбу платят долг — прикрывают тебя у своей
// территории. Каждая реплика говорится один раз и про конкретный случай.

const LOOK = {
  garr:   { form: 'hunter', colors: { top: '#7a1a14', belly: '#f0b8a8', stripe: '#2a0604', fin: '#ff6a4a' }, n: 2, scale: 1.0, hp: 30, speed: 7 },
  silve:  { form: 'light',  colors: { top: '#dfe8f6', belly: '#ffffff', stripe: '#a8c4ff', fin: '#f2f6ff' }, n: 2, scale: 0.95, hp: 22, speed: 6.5 },
  ardan:  { form: 'flock',  colors: { top: '#1f5aa8', belly: '#d8ecff', stripe: '#0c2a58', fin: '#5ab4ff' }, n: 3, scale: 0.85, hp: 20, speed: 6.5 },
  tzarra: { form: 'cold',   colors: { top: '#145a36', belly: '#c8f0d8', stripe: '#06301a', fin: '#4fe08a' }, n: 1, scale: 1.9, hp: 60, speed: 3 },
  morg:   { form: 'parasite', colors: { top: '#1a0a26', belly: '#4a2a5a', stripe: '#b070ff', fin: '#6a3a9a' }, n: 2, scale: 1.0, hp: 34, speed: 6.8 },
};
export const SEA_HOUSE_COLOR = { garr: '#ff6a4a', silve: '#f2f6ff', ardan: '#5ab4ff', tzarra: '#4fe08a', morg: '#b070ff' };

// путь Дома: три ступени дерева его формы, выбранные по характеру
export const HOUSE_PATH = {
  garr:   ['fangs', 'sickle', 'bloodtrail'],   // бой
  silve:  ['lure', 'volley', 'glowink'],       // свет
  tzarra: ['iceskin', 'strangle', 'deepvoice'],// терпение и холод
  ardan:  ['bigschool', 'huntpack', 'leader'], // числом
  morg:   ['acidspit', 'puppet', 'blight'],    // тьма
};
// часы поколений (секунды моря): с какой ступени Дом начинает эпоху и как быстро идёт дальше
export const HOUSE_CLOCK = {
  tzarra: { start: 3, every: 720 },              // очень медленные, но давно впереди
  silve:  { start: 1, every: 420 },              // медленно и ровно
  garr:   { start: 0, every: 240, war: 45 },     // быстро, и каждая смерть в бою ускоряет
  ardan:  { start: 0, every: 540, jump: 2 },     // рывками: долго ждут, потом сразу две ступени
  morg:   { start: 1, every: [240, 720] },       // скачками, после сделок с тьмой
};
const BASE_SIZE = { garr: 2, silve: 3, ardan: 2, tzarra: 5, morg: 3 };
const PLACE = { reef: 'у рифа', kelp: 'в водорослях', bones: 'у Рифа Костей', shallows: 'на отмели', abyss: 'у края бездны', open: 'в открытой воде' };
const KEYS = Object.keys(LOOK);

const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');

export class SeaHouses {
  constructor(game, lines) {
    this.g = game;
    this.lines = lines;
    this.members = [];
    this.nests = [];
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
    // кладки Домов: рядом с домом, на дне
    const NEST_OFF = { garr: [9, -6], silve: [-12, 8], ardan: [8, 10], tzarra: [6, -9], morg: [-8, 6] };
    for (const key of KEYS) {
      const h = this.homes[key], [ox, oz] = NEST_OFF[key];
      const pos = new THREE.Vector3(h.x + ox, 0, h.z + oz);
      pos.y = w.heightAt(pos.x, pos.z);
      const eggs = buildEggs(game.rng, 18);
      eggs.g.position.copy(pos);
      eggs.g.scale.setScalar(0.9);
      w.scene.add(eggs.g);
      this.nests.push({ key, pos, eggs, count: 18, alive: true, kind: 'hnest', size: 1, R: 1, hp: 1 });
    }
  }

  // ---------- состояние Домов в роду игрока ----------
  state(key) {
    const e = (this.g.lineage.era2 ||= { gen: 1, eaten: 0, bonus: 0 });
    const all = (e.houses ||= {});
    if (!all[key]) {
      const c = HOUSE_CLOCK[key];
      all[key] = { gen: 1, tier: c.start, clock: this.nextClock(key) * this.g.rng.float(0.5, 1), mem: [], feud: false, debt: false, cool: 0 };
    }
    return all[key];
  }
  nextClock(key) { const c = HOUSE_CLOCK[key].every; return Array.isArray(c) ? this.g.rng.float(c[0], c[1]) : c; }

  rel(key) { const r = this.g.lineage.rel || {}; return r[key] ?? (key === 'morg' ? -20 : 0); }
  change(key, d) {
    const r = (this.g.lineage.rel ||= { garr: 0, silve: 0, ardan: 0, tzarra: 0, morg: -20 });
    r[key] = Math.max(-100, Math.min(100, (r[key] ?? 0) + d));
  }
  headName(key) { return this.g.houseNames?.[key] || this.lines.title[key]; }
  name(m) {
    if (m.hunter) return this.lines.hunter[m.key];
    return m.head ? this.headName(m.key) : (m.name ? `${m.name} (${this.lines.title[m.key]})` : this.lines.kin[m.key]);
  }
  tier(key) { const v = this.rel(key); return v <= -15 ? 'hostile' : v >= 15 ? 'friendly' : 'neutral'; }
  hostile(m) {
    if (m.hunter) return true;
    if ((this.state(m.key).peaceUntil || 0) > this.g.world.time) return false; // перемирие после дара
    if (this.state(m.key).feud) return true;
    return (m.key === 'morg' && !this.g.L.blight) || (m.key === 'garr' && this.rel('garr') < 15); // Скверна: Морги считают своей
  }
  // подарок еды рыбе Дома: так в море заводят друзей
  giftTarget(p, range = 7.5) {
    let best = null, bd = range;
    for (const m of this.members) {
      if (!m.alive || m.hunter || (m.key === 'tzarra' && !this.g.lineage.era2.k07)) continue;
      const d = m.pos.distanceTo(p.pos);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  gift(key) {
    const st = this.state(key), g = this.g;
    const hostile = st.feud || this.hostile({ key });
    if (hostile) {
      // враждебным дар — предложение мира: 45 секунд не нападают
      st.peaceUntil = g.world.time + 45;
      for (const m of this.members) if (m.key === key && !m.hunter) m.chase = false;
      this.change(key, 12);
      if (st.feud && this.rel(key) > -50) st.feud = false;
      return 'peace';
    }
    this.change(key, { garr: 6, silve: 10, ardan: 15, tzarra: 10, morg: 10 }[key]);
    return 'gift';
  }
  remember(key, ev) { this.state(key).mem.push({ ...ev, said: false, gen: this.g.lineage.generation }); }

  // ---------- новая жизнь игрока: Дома остаются такими, какими стали ----------
  reset() {
    this.greeted = new Set();
    this.once = new Set();
    for (const m of this.members) { this.g.world.scene.remove(m.f.object); m.f.dispose(); }
    this.members = [];
    for (const key of KEYS) this.build(key);
    for (const n of this.nests) this.refillNest(n);
  }

  build(key, keepPos) {
    const g = this.g, w = g.world, d = LOOK[key], st = this.state(key);
    const old = this.members.filter((m) => m.key === key && !m.hunter);
    for (const m of old) { w.scene.remove(m.f.object); m.f.dispose(); }
    this.members = this.members.filter((m) => !(m.key === key && !m.hunter));
    const n = d.n + (key === 'ardan' && st.tier >= 1 ? 2 : 0);
    for (let i = 0; i < n; i++) {
      const m = this.makeFish(key, i === 0);
      const prev = keepPos && old[i];
      if (prev) { m.pos.copy(prev.pos); m.heading = prev.heading; }
      m.name = i ? this.lines.names[key][(st.gen * 3 + i) % this.lines.names[key].length] : null;
      this.members.push(m);
    }
  }

  makeFish(key, head, hunter) {
    const g = this.g, w = g.world, d = LOOK[key], st = this.state(key), T = st.tier;
    const feats = [...HOUSE_PATH[key].slice(0, T), ...(key === 'garr' ? ['teeth'] : [])];
    const f = new FishBody(d.form, { features: feats, ...d.colors });
    const scale = d.scale * (1 + 0.07 * T) * (hunter ? 1.08 : 1);
    f.setScale(scale);
    w.scene.add(f.object);
    const home = this.homes[key];
    const pos = home.clone().add(new THREE.Vector3(g.rng.float(-6, 6), 0, g.rng.float(-6, 6)));
    pos.y = w.heightAt(pos.x, pos.z) + 3.5;
    const hp = Math.round(d.hp * (1 + 0.3 * T) * (hunter ? 1.2 : 1));
    return {
      key, f, pos, vel: new THREE.Vector3(), heading: g.rng.float(0, 6.28), wander: pos.clone(), hp, hpMax: hp, alive: true, t: 0, cd: 0,
      chase: false, flee: 0, head, kind: 'house', R: scale, size: BASE_SIZE[key] + (T >= 2 && key !== 'tzarra' ? 1 : 0),
      bite: 6 + 2 * T + (key === 'tzarra' ? 4 : 0), hunger: g.rng.float(0, 0.6), lungeCd: 0, flashCd: 0, hunter: !!hunter,
    };
  }

  refillNest(n) { n.count = 18; n.alive = true; n.eggs.g.visible = true; }

  // смена поколения Дома: новая ступень пути, свежая кладка, новые рыбы
  evolve(key) {
    const g = this.g, st = this.state(key), c = HOUSE_CLOCK[key];
    const before = st.tier;
    st.gen++;
    st.tier = Math.min(3, st.tier + (c.jump || 1));
    st.clock = this.nextClock(key);
    this.build(key, true);
    const nest = this.nests.find((n) => n.key === key);
    this.refillNest(nest);
    g.effects.ring(nest.pos.clone().setY(nest.pos.y + 0.5), SEA_HOUSE_COLOR[key], 40, 8, 0.8);
    g.effects.burst(nest.pos.clone().setY(nest.pos.y + 1), SEA_HOUSE_COLOR[key], 30, 4, 0.6);
    if (st.tier > before) {
      // Дом вырос — об этом слышно во всём море (слухи разносят Арданы)
      g.hud.toast(fill(this.lines.evolve[key][st.tier - 1], { gen: st.gen }), 3.2);
      g.news(fill(this.lines.evolve[key][st.tier - 1], { gen: st.gen }));
      if (!g.lineage.era2.saidEvolve) { g.lineage.era2.saidEvolve = true; setTimeout(() => g.hud.showHint(this.lines.evolveHint, 9), 3400); }
      if (LOOK[key].form === g.form && !st.saidRival) { st.saidRival = true; setTimeout(() => g.hud.showHint(fill(this.lines.rivalHint, { house: this.lines.title[key] }), 7), 9000); }
    }
  }

  // охотники Дома: двое идут за тобой через всё море
  sendHunters(key, feud) {
    const g = this.g;
    if (this.members.some((m) => m.hunter && m.key === key && m.alive)) return;
    for (let i = 0; i < 2; i++) {
      const m = this.makeFish(key, false, true);
      m.life = feud ? 240 : 150; m.feud = feud;
      m.pos.add(new THREE.Vector3(i * 2, 0, 0));
      this.members.push(m);
    }
    g.hud.toast(this.lines.huntersSent[key], 3);
    g.news(`Дом ${this.lines.title[key]} отправил охотников за родом`);
    g.audio.tone?.(110, 0.7, 'sawtooth', 0.05, 0.7);
  }

  // ---------- кадр ----------
  update(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    const zoneP = seaZoneAt(p.pos.x, p.pos.z);
    // часы поколений идут сами, игрок их не двигает
    for (const key of KEYS) {
      const st = this.state(key);
      st.clock -= dt;
      if (st.clock <= 0) this.evolve(key);
    }
    this.updateNests(dt, t);
    this.watchDeeds(dt);
    for (const m of [...this.members]) {
      if (!m.alive) {
        if (m.hunter) { this.drop(m); continue; }
        m.t -= dt;
        if (m.t <= 0 && p.pos.distanceTo(this.homes[m.key]) > 50) { m.alive = true; m.hp = m.hpMax; m.f.object.visible = true; m.f.clearWounds?.(); m.pos.copy(this.homes[m.key]); m.pos.y = g.world.heightAt(m.pos.x, m.pos.z) + 3.5; }
        continue;
      }
      if (m.hunter) { m.life -= dt; if (m.life <= 0 || p.dead) { this.drop(m); if (!p.dead && m.alive) g.hud.toast(this.lines.huntersGone[m.key], 2.4); continue; } }
      m.cd = Math.max(0, m.cd - dt); m.lungeCd -= dt; m.flashCd -= dt;
      m.flee = Math.max(0, m.flee - dt);
      m.hunger = Math.min(1.5, m.hunger + dt / 45);
      if ((m.stun = Math.max(0, (m.stun || 0) - dt)) > 0) { m.chase = false; m.f.update(dt, 0, 0); continue; }
      const d = LOOK[m.key], st = this.state(m.key);
      const home = this.homes[m.key];
      const dP = m.pos.distanceTo(p.pos);
      const fromHome = Math.hypot(m.pos.x - home.x, m.pos.z - home.z);
      if (!g.cine && !p.dead && dP < 9 && !this.greeted.has(m.key) && !(m.key === 'tzarra' && !g.lineage.era2.k07)) this.greet(m);
      let target = m.wander, sp = d.speed * 0.45, ty = g.world.heightAt(m.pos.x, m.pos.z) + 3.5;
      // охота на род игрока
      const reach = m.hunter ? 400 : 32, leash = m.hunter ? 1e9 : 90;
      if (this.hostile(m) && !g.cine && !p.dead && zoneP !== 'shallows') {
        if (!m.chase && (m.hunter || dP < 13 * g.L.hidden)) m.chase = true;
        if (m.chase && (dP > reach || fromHome > leash)) m.chase = false;
      } else m.chase = false;
      // кровная обида: если родитель далеко, охотники идут к его малькам
      let fryRaid = null;
      if (m.hunter && m.feud && dP > 45) fryRaid = this.nearestFry(m.pos);
      const guard = !m.chase && st.debt && fromHome < 45 && this.foeOfPlayer(m.pos);
      if (m.flee > 0 || (!m.hunter && m.key === 'silve' && this.rel('silve') < 0 && dP < 5)) {
        target = m.pos.clone().add(m.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(10)); sp = d.speed;
      } else if (fryRaid) {
        target = fryRaid.m.pos; sp = d.speed; ty = fryRaid.m.pos.y;
        if (m.pos.distanceTo(fryRaid.m.pos) < 1.6 && m.cd <= 0) {
          m.cd = 2; m.f.state.bite = 1;
          fryRaid.m.alive = false; fryRaid.m.f.object.visible = false;
          g.effects.burst(fryRaid.m.pos, '#ff9a8a', 8, 1.5, 0.3);
          g.hud.toast(fill(this.lines.ateFry, { house: this.lines.title[m.key] }), 2.4);
          if (!g.brood.alive(fryRaid.c)) g.brood.removeClutch(fryRaid.c);
        }
      } else if (m.chase) {
        target = g.preyPos(); sp = d.speed * (m.hunter ? 1.05 : 1); ty = p.pos.y;
        // Гарры с серп-хвостом делают бросок
        if (m.key === 'garr' && st.tier >= 2 && dP > 3 && dP < 9 && m.lungeCd <= 0) {
          m.lungeCd = 5; m.vel.add(new THREE.Vector3(p.pos.x - m.pos.x, 0, p.pos.z - m.pos.z).setLength(13));
          g.effects.burst(m.pos, '#ff6a4a', 8, 2, 0.3);
        }
        // Сильвэ с залпом слепят вспышкой
        if (m.key === 'silve' && st.tier >= 2 && dP < 9 && m.flashCd <= 0) {
          m.flashCd = 12; g.flash = 1; p.slowT = Math.max(p.slowT || 0, 1.5);
          g.effects.burst(m.pos, '#ffffff', 20, 4, 0.4);
        }
        if (m.cd <= 0 && g.mouthReach(m, 0.9 + p.radius, m.R * 0.9)) {
          m.cd = 1.6; m.f.state.bite = 1;
          let dmg = m.bite;
          if (m.key === 'garr' && st.tier >= 3 && p.shell < p.shellMax * 0.5) dmg *= 1.5; // кровавый след
          g.hurt(dmg * g.L.armor, this.lines.title[m.key], m);
          if (m.key === 'morg') { p.slowT = 2; g.effects.burst(p.pos, '#c8a0ff', 14, 2, 0.4); }
          else g.effects.burst(p.pos, '#ff6a5a', 10, 2.5, 0.3);
          if (g.L.thorns) this.damage(m, g.L.thorns);
        }
        if (dP < 5) m.f.state.bite = Math.max(m.f.state.bite, 0.6);
      } else if (guard) {
        // долг: прикрывают род игрока у своей территории
        const e = guard;
        target = e.pos; sp = d.speed; ty = e.pos.y;
        if (!this.once.has('guard' + m.key)) { this.once.add('guard' + m.key); g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.guard[m.key]); }
        if (m.pos.distanceTo(e.pos) < 1.8 && m.cd <= 0) { m.cd = 1.2; m.f.state.bite = 1; g.life.damage(e, m.bite, true); g.effects.burst(e.pos, '#ff9a8a', 8, 2, 0.3); }
      } else if (m.key === 'tzarra') {
        const a = t * 0.15 + (m.head ? 0 : 3);
        m.wander.set(home.x + Math.cos(a) * 4, 0, home.z + Math.sin(a) * 4);
        sp = d.speed * 0.5;
      } else if (m.hunger > 1 && (m.prey || (m.prey = this.findFood(m)))) {
        // голод: Дома тоже охотятся на косяки рядом с домом — соперники за еду
        const f = m.prey;
        if (!f.alive) m.prey = null;
        else {
          target = f.pos; sp = d.speed * 0.8; ty = f.pos.y;
          if (m.pos.distanceTo(f.pos) < 1.2) { f.alive = false; f.t = 30; m.hunger = 0; m.prey = null; m.f.state.bite = 1; g.effects.burst(f.pos, '#ffe0c0', 6, 1.5, 0.3); }
        }
      } else if (Math.hypot(m.pos.x - m.wander.x, m.pos.z - m.wander.z) < 2 || g.rng.chance(dt * 0.05)) {
        const a = g.rng.float(0, 6.28), r = g.rng.float(0, m.key === 'silve' || m.key === 'ardan' ? 40 : 28);
        m.wander.set(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
      }
      this.move(m, dt, target, sp, ty);
      if (m.chase && (!g.threat || dP < g.threat.dist)) g.threat = { x: m.pos.x, z: m.pos.z, dist: dP, level: m.hunter ? 0.7 : 0.55 };
    }
  }

  move(m, dt, target, sp, ty) {
    const g = this.g;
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
  }

  drop(m) {
    this.g.world.scene.remove(m.f.object); m.f.dispose();
    this.members = this.members.filter((x) => x !== m);
    if (this.g.atk && this.g.atk.o === m) this.g.atk = null;
  }

  findFood(m) {
    let best = null, bd = 25;
    for (const s of this.g.schools) {
      if (s.c.distanceTo(m.pos) > 35) continue;
      for (const f of s.fish) if (f.alive) { const d = f.pos.distanceTo(m.pos); if (d < bd) { bd = d; best = f; } }
    }
    return best;
  }

  nearestFry(at) {
    let best = null, bd = 1e9;
    for (const c of this.g.brood.clutches) if (c.hatched) for (const m of c.fry) if (m.alive) { const d = m.pos.distanceTo(at); if (d < bd) { bd = d; best = { c, m }; } }
    return best;
  }

  // кто сейчас охотится на игрока рядом с этой точкой (для долга)
  foeOfPlayer(at) {
    const g = this.g, p = g.p;
    for (const pk of g.life.packs) {
      if (pk.mode !== 'hunt') continue;
      for (const e of pk.members) if (e.alive && e.pos.distanceTo(at) < 16 && e.pos.distanceTo(p.pos) < 14) return e;
    }
    return null;
  }

  greet(m) {
    const g = this.g, key = m.key, st = this.state(key);
    this.greeted.add(key);
    const color = SEA_HOUSE_COLOR[key];
    // сначала — то, что случилось: глава называет событие
    const ev = st.mem.find((e) => !e.said);
    if (ev) {
      ev.said = true;
      const old = ev.gen !== g.lineage.generation;
      const tpl = this.lines.events[ev.type][key] || this.lines.events[ev.type].any;
      g.say(this.headName(key), color, fill(tpl, { name: ev.name || '', place: ev.place || '', who: old ? this.lines.yourKin : this.lines.you, thanks: old ? this.lines.thanksKin : this.lines.thanksYou }));
      return;
    }
    if (LOOK[key].form === g.form && !st.saidRivalMeet) {
      st.saidRivalMeet = true;
      g.say(this.name(m), color, this.lines.rival[key]);
      return;
    }
    g.say(this.name(m), color, g.rng.pick(this.lines.say[key][this.tier(key)]));
  }

  // ---------- дела рода ----------
  watchDeeds(dt) {
    const g = this.g, p = g.p;
    if (p.dead) return;
    // привела Тень к чужой кладке
    for (const sh of g.shadows) {
      if (!(sh.state === 'stalk' || sh.state === 'windup' || sh.state === 'charge') || sh.prey?.kind !== 'player') continue;
      for (const n of this.nests) {
        if (!n.alive || this.once.has('shadow' + n.key) || p.pos.distanceTo(n.pos) > 16) continue;
        this.once.add('shadow' + n.key);
        this.change(n.key, -10);
        this.remember(n.key, { type: 'shadow', place: PLACE[seaZoneAt(n.pos.x, n.pos.z)] });
        const near = this.members.find((m) => m.key === n.key && m.alive && !m.hunter);
        if (near) g.say(this.name(near), SEA_HOUSE_COLOR[n.key], this.lines.shadowNow[n.key]);
      }
    }
  }

  // игрок ударил хищника, который был рядом с рыбой Дома — он её отбил
  onPlayerHit(kind, o) {
    const g = this.g;
    if (kind !== 'pack' && kind !== 'shadow') return;
    for (const m of this.members) {
      if (!m.alive || m.hunter || this.hostile(m) || m.pos.distanceTo(o.pos) > 12) continue;
      const key = m.key, st = this.state(key);
      if (this.once.has('rescue' + key)) return;
      this.once.add('rescue' + key);
      const fresh = !st.debt;
      st.debt = true;
      this.change(key, 20);
      this.remember(key, { type: 'rescue', name: m.name || this.lines.kin[key], place: PLACE[seaZoneAt(m.pos.x, m.pos.z)] });
      if (st.mem.length) st.mem[st.mem.length - 1].said = !fresh; // благодарность вслух только за первый раз
      g.say(this.name(m), SEA_HOUSE_COLOR[key], this.lines.rescueNow[key]);
      if (fresh) g.news(fill(this.lines.debtHint, { house: this.lines.title[key] }).split('.')[0]);
      if (fresh) setTimeout(() => g.hud.showHint(fill(this.lines.debtHint, { house: this.lines.title[key] }), 7), 2500);
      return;
    }
  }

  // кормишься рядом и не трогаешь — обида остывает
  onEat() {
    const g = this.g, p = g.p;
    for (const key of KEYS) {
      if (key === 'morg') continue;
      const st = this.state(key);
      if (st.feud || this.rel(key) >= 0 || p.pos.distanceTo(this.homes[key]) > 45) continue;
      st.cool++;
      if (st.cool % 6 === 0) {
        this.change(key, 3);
        if (this.rel(key) >= 0) { this.remember(key, { type: 'cooled' }); g.hud.toast(fill(this.lines.cooled, { house: this.lines.title[key] }), 2.6); }
      }
    }
  }

  // ---------- кладки Домов ----------
  updateNests(dt, t) {
    for (const n of this.nests) {
      if (!n.alive) continue;
      n.eggs.set(t, 0.2, n.count);
    }
  }

  // укус по чужой кладке: сытно, но это кровная обида
  biteNest(n) {
    const g = this.g, key = n.key, st = this.state(key);
    if (!n.alive) return true;
    n.count = Math.max(0, n.count - 3);
    g.eat({ sat: 7, dna: 4, grow: 4 });
    g.effects.burst(n.pos.clone().setY(n.pos.y + 0.4), '#ffb27a', 10, 1.6, 0.3);
    if (!this.once.has('eggs' + key)) {
      this.once.add('eggs' + key);
      const was = st.feud;
      st.feud = true; st.debt = false;
      this.change(key, -40);
      this.remember(key, { type: 'eggs', place: PLACE[seaZoneAt(n.pos.x, n.pos.z)] });
      g.lineage.era2.blood = (g.lineage.era2.blood || 0) + 2;
      const near = this.members.find((m) => m.key === key && m.alive && !m.hunter);
      g.say(near ? this.name(near) : this.headName(key), SEA_HOUSE_COLOR[key], this.lines.eggsNow[key]);
      g.news(`Съела икру Дома ${this.lines.title[key]} — кровная обида`);
      if (!was) this.sendHunters(key, true);
    }
    if (n.count <= 0) { n.alive = false; n.eggs.g.visible = false; return true; }
    return false;
  }

  // ---------- урон ----------
  damage(m, n, byOther) {
    const g = this.g;
    if (!m.alive) return;
    m.hp -= n;
    m.f.state.hurt = 1;
    const st = this.state(m.key);
    if (byOther) {
      // съедена Тенью: Дом скорбит, но на род не сердится
      if (m.hp <= 0) {
        this.die(m);
        if (m.key === 'garr') st.clock -= HOUSE_CLOCK.garr.war;
        if (m.pos.distanceTo(g.p.pos) < 40) g.say(this.lines.title[m.key], SEA_HOUSE_COLOR[m.key], fill(this.lines.takenByShadow, { name: m.name || this.lines.kin[m.key] }));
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
      this.die(m);
      m.hit = false;
      this.change(m.key, -15);
      g.lineage.era2.blood = (g.lineage.era2.blood || 0) + 2;
      g.eat({ sat: 20, dna: 12, grow: 14 });
      if (m.key === 'garr') st.clock -= HOUSE_CLOCK.garr.war; // Гарры растут на войне
      if (m.hunter) { g.hud.toast(fill(this.lines.hunterDown, { house: this.lines.title[m.key] }), 2.4); return; }
      this.remember(m.key, { type: 'kill', name: m.head ? this.headName(m.key) : (m.name || this.lines.kin[m.key]), place: PLACE[seaZoneAt(m.pos.x, m.pos.z)] });
      g.hud.toast(`${this.lines.title[m.key]} запомнит это`, 2.6);
      if (m.key !== 'morg') this.sendHunters(m.key, false);
    }
  }

  die(m) {
    const g = this.g, d = LOOK[m.key];
    m.alive = false; m.t = 90; m.f.object.visible = false;
    const body = new FishBody(d.form, { features: HOUSE_PATH[m.key].slice(0, this.state(m.key).tier), ...d.colors });
    body.setScale(m.R); g.world.scene.add(body.object);
    g.fauna?.addCorpse(body, m.pos, 3, 45);
    g.effects.burst(m.pos, SEA_HOUSE_COLOR[m.key], 20, 3, 0.5);
  }

  targets() {
    const p = this.g.p, out = [];
    // мирных рыб Домов автоприцел не выбирает: укус по ним — обида, только намеренно
    for (const m of this.members) if (m.alive && !(m.key === 'tzarra' && this.g.cine) && (m.chase || this.hostile(m))) out.push({ o: m, bias: m.chase ? 2.5 : 0.5 });
    for (const n of this.nests) if (n.alive && n.pos.distanceTo(p.pos) < 7) out.push({ o: n, bias: -1 });
    return out;
  }

  tzarra() { return this.members.find((m) => m.key === 'tzarra' && m.head); }

  // карточка Дома для панели «Дома моря»
  info(key, mutName) {
    const st = this.state(key);
    const path = HOUSE_PATH[key].slice(0, st.tier).map(mutName);
    const mem = st.mem.slice(-3).map((e) => fill(this.lines.memo[e.type], { name: e.name || '', place: e.place || '' }));
    return { title: this.lines.title[key], head: this.headName(key), rel: this.rel(key), tier: st.tier, gen: st.gen, path, next: st.tier < 3 ? mutName(HOUSE_PATH[key][st.tier]) : null, about: this.lines.about[key], feud: st.feud, debt: st.debt, mem };
  }

  dots(see) {
    const p = this.g.p, out = [];
    for (const m of this.members) if (m.alive && (m.hunter || m.pos.distanceTo(p.pos) < see || (m.key === 'tzarra' && m.head))) {
      out.push({ x: m.pos.x, z: m.pos.z, c: SEA_HOUSE_COLOR[m.key], r: m.head || m.hunter ? 2 : 1.6, scale: 1.1, pulse: m.chase, label: m.head && m.key === 'tzarra' && !this.g.lineage.era2.k07 ? 'Тзарра' : m.hunter ? 'Охотник' : undefined });
    }
    return out;
  }
}
