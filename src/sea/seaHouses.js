import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';
import { buildEggs } from './brood.js';
import { HouseNests } from './houseNests.js';
import { PERSONA } from '../story/politics.js';

// Эпоха II: Дома в море — пять родов, которые живут и эволюционируют сами, по своему характеру
// и в своём темпе, а не подстраиваются под игрока. У каждого Дома свои часы поколений и свой путь:
// каждое новое поколение берёт следующую ступень пути, и это видно на их рыбах.
// Дома едят, откладывают икру и отвечают делами: за убитую рыбу шлют охотников, за съеденную
// икру объявляют кровную обиду, за спасённую рыбу платят долг — прикрывают тебя у своей
// территории. Каждая реплика говорится один раз и про конкретный случай.

const LOOK = {
  garr:   { form: 'hunter', colors: { top: '#7a1a14', belly: '#f0b8a8', stripe: '#2a0604', fin: '#ff6a4a' }, n: 2, scale: 1.12, hp: 48, speed: 7.6 },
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
const BASE_SIZE = { garr: 3, silve: 3, ardan: 2, tzarra: 5, morg: 3 };
const BITE = { garr: 10, silve: 6, ardan: 6, tzarra: 10, morg: 7 };
// население и экономика Дома: живут всегда, даже когда игрок далеко
export const START_POP = { garr: 4, silve: 3, ardan: 4, tzarra: 1, morg: 3 };
export const POP_MAX = { garr: 7, silve: 5, ardan: 8, tzarra: 2, morg: 5 };
const INCOME = { garr: 0.06, silve: 0.09, ardan: 0.11, tzarra: 0.08, morg: 0.07 }; // еды в секунду на рыбу
// расход еды на рыбу: воины Гарров и Морги едят больше, чем добывают, — живут охотой и налётами
const UPKEEP = { garr: 0.085, silve: 0.05, ardan: 0.05, tzarra: 0.03, morg: 0.075 };
const TERR = { garr: 45, silve: 35, ardan: 40, tzarra: 0, morg: 40 };            // угодья вокруг гнезда
const TERR_PEN = { garr: 2, silve: 1, ardan: 1, tzarra: 0, morg: 1 };
const RAID_CD = 110;
const HUNT_INC = { garr: 0.065, silve: 0, ardan: 0, tzarra: 0, morg: 0.05 };       // охота и падаль «в цифрах», когда Дом голоден
const HATCH = { garr: 70, silve: 85, ardan: 60, tzarra: 220, morg: 90 };           // секунд на новую рыбу
const EGG_COST = 24;
const ACT_R = 95, OFF_R = 125, VIS_MAX = 6;
// собиратели: какая доля рыб Дома носит еду в гнездо (по характеру), откуда и сколько
// состав Дома по характеру: доли взрослых рыб по ролям
const COMP = {
  garr:   { warrior: 0.6, gather: 0.25, guard: 0.15 },  // воины: экспансия и сила
  silve:  { gather: 0.5, guard: 0.3, warrior: 0.2 },    // процветание: сады и защита молоди
  ardan:  { gather: 0.65, guard: 0.2, warrior: 0.15 },  // торговля: больше всех собирателей
  tzarra: { guard: 1 },                                  // древние: хранят череп
  morg:   { warrior: 0.45, gather: 0.4, guard: 0.15 },  // охотники на слабых
};
const GATHER = Object.fromEntries(Object.entries(COMP).map(([k, c]) => [k, c.gather || 0]));
const ROLE_NAME = { warrior: 'воинов', gather: 'собирателей', guard: 'стражей' };
const GROW_T = { garr: 80, silve: 45, ardan: 60, tzarra: 220, morg: 70 };      // молодь взрослеет за столько секунд
const LIFE = { garr: 950, silve: 1400, ardan: 1150, tzarra: 4000, morg: 1000 };   // средняя жизнь взрослой рыбы, с
const GATHER_R = { garr: 55, silve: 60, ardan: 80, tzarra: 0, morg: 70 };
const DELIVER = 4;
const loadGeo = new THREE.IcosahedronGeometry(0.26, 1);
const g0 = () => (Math.random() - 0.5) * 6; // рядом — настоящие рыбы, дальше — «в цифрах»
const PLACE = { reef: 'у рифа', kelp: 'в водорослях', bones: 'у Рифа Костей', shallows: 'на отмели', abyss: 'у края бездны', open: 'в открытой воде' };
const KEYS = Object.keys(LOOK);

const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');

export class SeaHouses {
  constructor(game, lines) {
    this.g = game;
    this.lines = lines;
    this.pol = game.polLines || {};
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
      morg: new THREE.Vector3(Z.bones.x - 30, 0, -158), // на обрыве над бездной
    };
    this.arch = new HouseNests(w, game.rng, this.homes, SEA_HOUSE_COLOR);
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
    const st = all[key];
    if (st.pop == null) { st.pop = START_POP[key]; st.food = 60; st.hatchT = HATCH[key]; st.starveT = 0; }
    if (st.young == null) { st.young = 0; st.growT = 0; }
    return st;
  }
  nextClock(key) { const c = HOUSE_CLOCK[key].every; return Array.isArray(c) ? this.g.rng.float(c[0], c[1]) : c; }

  popMax(key) { const T = this.state(key).tier; return POP_MAX[key] + Math.floor(T) + (key === 'ardan' && T >= 1 ? 1 : 0) + (this.g.sites?.bonus(key).pop || 0); }
  rel(key) { const r = this.g.lineage.rel || {}; return r[key] ?? (key === 'morg' ? -20 : 0); }
  change(key, d) {
    const r = (this.g.lineage.rel ||= { garr: 0, silve: 0, ardan: 0, tzarra: 0, morg: -20 });
    const before = r[key] ?? 0;
    r[key] = Math.max(-100, Math.min(100, before + d));
    // отношения видно: число над рыбой Дома (или над игроком) в цвете Дома
    const real = Math.round(r[key] - before), g = this.g;
    if (real && g.fx && !g.p?.dead) {
      let at = g.p.pos, bd = 30;
      for (const m of this.members) if (m.alive && m.key === key && !m.hunter) { const dd = m.pos.distanceTo(g.p.pos); if (dd < bd) { bd = dd; at = m.pos; } }
      g.fx.num(at.clone().setY(at.y + 1.2), `${real > 0 ? '+' : '−'}${Math.abs(real)} ${this.lines.title[key]}`, 'rel', 0.85, SEA_HOUSE_COLOR[key]);
    }
  }
  // союзник: дружит (от +15) или в долгу перед родом, и сейчас не враждует
  isAlly(key) { return !this.hostile({ key }) && (this.rel(key) >= 15 || this.state(key).debt); }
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
    if (m.key === 'morg') return !this.g.L.blight && this.rel('morg') < 30; // Скверна: Морги считают своей
    return this.rel(m.key) < PERSONA[m.key].hostileBelow;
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
  gift(key, m) {
    const st = this.state(key), g = this.g;
    const hostile = st.feud || this.hostile({ key });
    // Гарры не берут подачек от слабых — ни мира, ни дружбы за еду
    if (key === 'garr' && g.p.size < 3) {
      this.change(key, 1);
      g.say(this.headName('garr'), SEA_HOUSE_COLOR.garr, this.pol.giftWeak || 'Гарры не берут подачек от слабых. Покажи силу.');
      return 'scorn';
    }
    if (hostile) {
      // враждебным дар — предложение мира: 45 секунд не нападают
      st.peaceUntil = g.world.time + 45;
      for (const m of this.members) if (m.key === key && !m.hunter) m.chase = false;
      this.change(key, 12);
      if (st.feud && this.rel(key) > -50) st.feud = false;
      return 'peace';
    }
    const base = { garr: 6, silve: 10, ardan: 15, tzarra: 10, morg: 10 }[key];
    let v = Math.max(1, Math.round(base * PERSONA[key].gift));
    this.change(key, v);
    // дружному Дому подарок — повод поплыть вместе
    if (m && this.rel(key) >= 30 && this.startEscort(m)) return 'escort';
    return 'gift';
  }

  // ---------- рыба Дома плывёт с тобой ----------
  canEscort(m) {
    const g = this.g;
    if (!m || !m.alive || m.head || m.hunter || m.escort || m.young || m.key === 'tzarra') return false;
    if (m.key === 'morg' && !g.L.blight) return false;
    if (this.hostile(m) || this.state(m.key).feud) return false;
    if (this.members.some((x) => x.escort && x.alive && x.key === m.key)) return false;
    return this.members.filter((x) => x.escort && x.alive).length < 2;
  }
  startEscort(m) {
    const g = this.g;
    if (!this.canEscort(m)) return false;
    const n = this.members.filter((x) => x.escort && x.alive).length;
    m.escort = { until: g.world.time + 240, slot: n ? -1 : 1 };
    m.chase = false; m.flee = 0; m.load = 0; m.prey = null;
    g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.escortJoin[m.key]);
    g.news(fill(this.lines.escortNews, { name: this.name(m) }));
    g.effects.ring(m.pos, SEA_HOUSE_COLOR[m.key], 18, 2.5, 0.5);
    if (!g.lineage.era2.saidEscort) { g.lineage.era2.saidEscort = true; setTimeout(() => g.hud.showHint(this.lines.escortHint, 8), 2600); }
    return true;
  }
  endEscort(m, happy) {
    const g = this.g;
    if (!m.escort) return;
    m.escort = null;
    this.escortNext[m.key] = g.world.time + 150;
    m.wander.copy(this.homes[m.key]);
    if (happy && m.alive) {
      g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.escortBye[m.key]);
      this.change(m.key, 5);
    }
  }
  remember(key, ev) { this.state(key).mem.push({ ...ev, said: false, gen: this.g.lineage.generation }); }

  // ---------- новая жизнь игрока: Дома остаются такими, какими стали ----------
  reset() {
    this.greeted = new Set();
    this.once = new Set();
    this.escortNext ||= {};
    this.thankT = {};
    this.raidNext ||= {};
    this.raidOff = {}; // налёты вдали — не в сохранении (там ссылки на кладки)
    this.terrT = {};
    for (const m of this.members) { this.g.world.scene.remove(m.f.object); m.f.dispose(); }
    this.members = [];
    for (const n of this.nests) { const st = this.state(n.key); if (st.nestT == null) this.refillNest(n); }
    this.syncT = 0; // рыбы появятся в первом кадре, когда игрок уже на месте
    this.on = {};
  }

  // ---------- уровни детализации: рядом рыбы настоящие, вдали Дом живёт «в цифрах» ----------
  active(key) {
    if (key === 'tzarra' || this.allOn) { (this.on ||= {})[key] = true; return true; } // Тзарра — герой истории: всегда на месте (allOn — для проверок)
    const p = this.g.p, h = this.homes[key];
    if (!p) return false;
    const d = Math.hypot(p.pos.x - h.x, p.pos.z - h.z);
    const was = this.on?.[key];
    const on = d < (was ? OFF_R : ACT_R);
    (this.on ||= {})[key] = on;
    return on;
  }
  sync() {
    for (const key of KEYS) {
      const st = this.state(key), on = this.active(key);
      const mine = this.members.filter((m) => m.key === key && !m.hunter);
      if (on) {
        // недостающих — из гнезда; сначала глава
        let n = mine.filter((m) => m.alive).length, ny = mine.filter((m) => m.alive && m.young).length;
        while (n < Math.min(st.pop, VIS_MAX)) {
          const head = !this.members.some((m) => m.key === key && m.head && m.alive);
          const young = !head && ny < st.young && ny / Math.max(1, n) < st.young / Math.max(1, st.pop);
          this.spawn(key, head, null, young); n++; if (young) ny++;
        }
      } else {
        // уплыла далеко — рыбы Дома снова «в цифрах» (спутники, охотники и налётчики остаются)
        for (const m of mine) if (!m.escort && !m.raid && !m.chase && !m.war) this.drop(m);
      }
      // глава погибла — главой становится следующая
      if (!this.members.some((m) => m.key === key && m.head && m.alive)) {
        const nx = this.members.find((m) => m.key === key && m.alive && !m.hunter && !m.escort);
        if (nx) { nx.head = true; nx.name = null; }
      }
    }
  }
  // какой роли сейчас не хватает Дому
  pickRole(key) {
    const mine = this.members.filter((x) => x.key === key && x.alive && !x.hunter && !x.head && !x.young);
    let best = 'gather', bd = -1e9;
    for (const [r, share] of Object.entries(COMP[key])) {
      const have = mine.filter((x) => x.role === r).length;
      const d = share * (mine.length + 1) - have;
      if (d > bd) { bd = d; best = r; }
    }
    return best;
  }
  spawn(key, head, at, young) {
    const st = this.state(key);
    const role = head ? 'head' : young ? 'young' : this.pickRole(key);
    const m = this.makeFish(key, head, false, role);
    const k = this.members.filter((x) => x.key === key).length;
    m.name = head ? null : this.lines.names[key][(st.gen * 3 + k) % this.lines.names[key].length];
    if (at) { m.pos.copy(at); m.wander.copy(at); }
    if (young) m.pos.copy(this.arch.pos(key)).add(new THREE.Vector3(g0(), 1.2, g0()));
    m.seekT = 0; m.rest = 0; m.load = 0;
    this.members.push(m);
    return m;
  }

  // экономика Дома: еда, расходы, рождение новых рыб, голод — для всех Домов всегда
  economy(dt, t) {
    const g = this.g, P = this.pol;
    for (const key of KEYS) {
      const st = this.state(key), nest = this.nests.find((n) => n.key === key);
      // еду дают рыбы «в цифрах»; видимые собиратели приносят её сами
      const carriers = this.members.filter((m) => m.key === key && m.alive && m.role === 'gather' && !m.escort).length;
      const grown = st.pop - st.young;
      const hunting = !this.on[key] && (st.goal === 'hunt' || st.goal === 'starve') ? grown * HUNT_INC[key] : 0;
      const forage = !this.on[key] && st.goal === 'forage' ? 1.5 : 1; // в голод ищут дальше — и находят больше
      const B = g.sites?.bonus(key) || { food: 0, clock: 1, grow: 1 }; // владения: рифы, родники, источники
      st.food = Math.max(0, Math.min(120, st.food + dt * (Math.max(0, grown - carriers) * INCOME[key] * forage + hunting + B.food - (grown + st.young * 0.5) * UPKEEP[key])));
      // стратегия: раз в несколько секунд Дом решает, чем заняться
      st.planT = (st.planT ?? KEYS.indexOf(key) * 1.7) - dt;
      if (st.planT <= 0) { st.planT = 8; this.plan(key); }
      if (this.raidOff[key]) this.raidAbstract(key, dt);
      // кладка: из еды выходят новые рыбы
      const max = this.popMax(key);
      if (nest.alive && st.pop < max && st.food >= EGG_COST) {
        st.hatchT -= dt * (st.pop === 0 ? 2 : 1);
        if (st.hatchT <= 0) {
          st.hatchT = HATCH[key]; st.pop++; st.food -= EGG_COST;
          const head = !this.members.some((x) => x.key === key && x.head && x.alive);
          if (!head) st.young++;
          if (this.on?.[key] && this.members.filter((x) => x.key === key && x.alive && !x.hunter).length < VIS_MAX) {
            const m = this.spawn(key, head, nest.pos.clone().setY(nest.pos.y + 1.5), !head);
            g.effects.ring(m.pos, SEA_HOUSE_COLOR[key], 16, 2.5, 0.5);
            if (g.p.pos.distanceTo(m.pos) < 40) g.hud.toast(fill(P?.grew || '{house}: из кладки вышла новая рыба', { house: this.lines.title[key] }), 2.2);
          }
          if (st.pop === 1) g.news(fill(P?.reborn || 'Дом {house} вырастил новую рыбу', { house: this.lines.title[key] }));
        }
      }
      // молодь взрослеет; у Сильвэ — быстрее всех
      if (st.young > 0) {
        st.growT += dt * B.grow;
        if (st.growT >= GROW_T[key]) { st.growT = 0; st.young--; this.growUp(key); }
      } else st.growT = 0;
      // старость: взрослые рыбы Дома уходят, Дом живёт сменой поколений
      const adults = st.pop - st.young;
      if (adults > 1 && g.rng.chance(dt * adults / LIFE[key])) this.oldAge(key);
      // разорённая кладка понемногу восстанавливается
      if (!nest.alive) { st.nestT = (st.nestT || 0) + dt; if (st.nestT > 150 && st.food > 20) { st.nestT = 0; this.refillNest(nest); } }
      // голод: без еды рыбы Дома гибнут
      if (st.food <= 0 && st.pop > 1) {
        st.starveT += dt;
        if (st.starveT > 90) { st.starveT = 0; st.pop--; g.news(fill(P?.starve || '{house} голодают', { house: this.lines.title[key] })); this.trimTo(key); }
      } else st.starveT = 0;
      // гнездо растёт: ступень пути и полный Дом
      const lv = 1 + (st.tier >= 2 ? 1 : 0) + (st.pop >= max - 1 ? 1 : 0);
      this.arch.set(key, lv, st.food, t);
      st.lv = lv;
    }
  }
  // молодая рыба выросла: берёт роль, которой не хватает Дому
  growUp(key) {
    const g = this.g, m = this.members.find((x) => x.key === key && x.alive && x.young);
    if (!m) return;
    const role = this.pickRole(key);
    const fresh = this.makeFish(key, false, false, role);
    g.world.scene.remove(m.f.object); m.f.dispose();
    Object.assign(fresh, { pos: m.pos, heading: m.heading, name: m.name, life: m.life, seekT: 0, rest: 0, load: 0 });
    fresh.wander.copy(m.wander);
    Object.assign(m, fresh);
    if (g.p.pos.distanceTo(m.pos) < 50) g.effects.ring(m.pos, SEA_HOUSE_COLOR[key], 10, 2, 0.4);
  }
  // смерть от старости: тихо, у гнезда
  oldAge(key) {
    const g = this.g, st = this.state(key);
    const m = this.members.find((x) => x.key === key && x.alive && !x.young && !x.head && !x.escort && !x.raid && !x.hunter && !x.chase);
    if (m) {
      const near = g.p.pos.distanceTo(m.pos) < 40;
      m.hp = 0; this.die(m);
      if (near) g.news(fill(this.pol.oldAge || '{name} из Дома {house} умерла от старости', { name: m.name || this.lines.kin[key], house: this.lines.title[key] }));
    } else if (!this.members.some((x) => x.key === key && x.alive && !x.young && !x.head) || st.pop > VIS_MAX) st.pop--;
  }

  // лишние нарисованные рыбы, если население уменьшилось
  trimTo(key) {
    const st = this.state(key);
    const mine = this.members.filter((m) => m.key === key && m.alive && !m.hunter && !m.escort);
    while (mine.length > st.pop) this.drop(mine.pop());
  }

  // новое поколение Дома: рыбы меняют облик (новая ступень пути), остаются на местах
  build(key) {
    for (const m of this.members.filter((x) => x.key === key && x.alive)) {
      const fresh = this.makeFish(key, m.head, m.hunter, m.role);
      this.g.world.scene.remove(m.f.object); m.f.dispose();
      Object.assign(fresh, { pos: m.pos, heading: m.heading, name: m.name, escort: m.escort, life: m.life, feud: m.feud, raid: m.raid, war: m.war, load: m.load, loadMesh: m.loadMesh, rest: m.rest || 0, seekT: 0 });
      fresh.wander.copy(m.wander);
      Object.assign(m, fresh);
    }
  }

  makeFish(key, head, hunter, role) {
    const g = this.g, w = g.world, d = LOOK[key], st = this.state(key), T = st.tier;
    const young = role === 'young', war = role === 'warrior' || hunter;
    const feats = young ? [] : [...HOUSE_PATH[key].slice(0, T), ...(key === 'garr' || (war && key === 'morg') ? ['teeth'] : [])];
    const f = new FishBody(d.form, { features: feats, ...d.colors });
    const scale = d.scale * (1 + 0.07 * T) * (war ? 1.12 : 1) * (young ? 0.55 : 1);
    f.setScale(scale);
    w.scene.add(f.object);
    const home = this.homes[key];
    const pos = home.clone().add(new THREE.Vector3(g.rng.float(-6, 6), 0, g.rng.float(-6, 6)));
    pos.y = w.heightAt(pos.x, pos.z) + 3.5;
    const hp = Math.round(d.hp * (1 + 0.3 * T) * (war ? 1.3 : 1) * (young ? 0.4 : 1));
    return {
      key, f, pos, vel: new THREE.Vector3(), heading: g.rng.float(0, 6.28), wander: pos.clone(), hp, hpMax: hp, alive: true, t: 0, cd: 0,
      chase: false, flee: 0, head, kind: 'house', R: scale, size: Math.max(1, BASE_SIZE[key] + (T >= 2 && key !== 'tzarra' ? 1 : 0) - (young ? 2 : 0)),
      bite: young ? 2 : BITE[key] + 2 * T + (war ? 3 : 0), young, role: head ? 'head' : role, hunger: g.rng.float(0, 0.6), lungeCd: 0, flashCd: 0, hunter: !!hunter,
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
    this.build(key);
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
    if (this.state(key).pop < 2) return; // некого послать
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
      st.clock -= dt * (st.food > 60 ? 1.5 : 1) * (this.g.sites?.bonus(key).clock || 1);
      if (st.clock <= 0) this.evolve(key);
    }
    this.updateNests(dt, t);
    this.economy(dt, t);
    this.syncT -= dt;
    if (this.syncT <= 0) { this.syncT = 1; this.sync(); }
    this.watchDeeds(dt);
    for (const m of [...this.members]) {
      if (!m.alive) { this.drop(m); continue; }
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
      // спутник: срок вышел — домой
      if (m.escort && (g.world.time > m.escort.until || p.dead)) this.endEscort(m, !p.dead);
      // сами предлагают поплыть вместе, если дружба крепкая
      if (!m.escort && !g.cine && !p.dead && dP < 6 && this.rel(m.key) >= 40 && (this.escortNext[m.key] || 0) < g.world.time && this.canEscort(m)) this.startEscort(m);
      // Тень охотится на эту рыбу — уходит
      const stalker = m.key !== 'tzarra' && g.shadows.find((sh) => sh.prey?.o === m && sh.state !== 'patrol' && sh.pos.distanceTo(m.pos) < 24);
      const foe = !m.chase && !m.hunter && !stalker && !m.young ? this.foeFor(m, dP, fromHome) : null;
      if (stalker && !m.chase) {
        target = m.pos.clone().add(m.pos.clone().sub(stalker.pos).setY(0).normalize().multiplyScalar(12)); sp = d.speed * 1.25;
      } else if (m.flee > 0 || (!m.hunter && m.key === 'silve' && this.rel('silve') < 0 && dP < 5)) {
        const from = m.fleeFrom && m.flee > 0 ? m.fleeFrom : p.pos;
        target = m.pos.clone().add(m.pos.clone().sub(from).setY(0).normalize().multiplyScalar(10)); sp = d.speed;
        if (m.flee <= 0) m.fleeFrom = null;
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
      } else if (foe) {
        // бой: защищают своих и дом, а союзники — ещё и тебя
        const o = foe.o;
        target = o.pos; sp = d.speed * 1.15; ty = o.pos.y;
        if (foe.forPlayer && !this.once.has('guard' + m.key)) { this.once.add('guard' + m.key); g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.guard[m.key]); }
        const reach = (foe.kind === 'shadow' ? 3.2 : 1.3) + m.R * 0.5;
        if (m.cd <= 0 && m.pos.distanceTo(o.pos) < reach) {
          m.cd = 1.25; m.f.state.bite = 1;
          let dead;
          if (foe.kind === 'hwar') { o.attackerH = m; this.damage(o, m.bite, 'war:' + m.key); dead = !o.alive; }
          else dead = g.allyHit(foe.kind, o, m.bite, m.pos);
          if (!dead && foe.kind === 'pack') o.foe = { kind: 'house', o: m };
          if (dead && foe.kind === 'pack') st.food = Math.min(120, st.food + 10); // добыча — в гнездо
        }
        if (m.pos.distanceTo(o.pos) < 4) m.f.state.bite = Math.max(m.f.state.bite, 0.5);
      } else if (m.raid) {
        this.raidStep(m, dt, d);
        target = m.raidTo || home; sp = d.speed * 1.05; ty = (m.raidTo?.y ?? m.pos.y) + 1.2;
      } else if (m.escort) {
        // спутник держится сбоку от игрока
        const h = p.heading || 0, side = m.escort.slot;
        const slot = new THREE.Vector3(p.pos.x - Math.sin(h) * 2 + Math.cos(h) * side * 3.2, 0, p.pos.z - Math.cos(h) * 2 - Math.sin(h) * side * 3.2);
        target = slot; ty = p.pos.y;
        const far = Math.hypot(slot.x - m.pos.x, slot.z - m.pos.z);
        sp = far > 30 ? d.speed * 2.6 : far > 10 ? d.speed * 1.8 : far > 3 ? d.speed * 1.2 : Math.max(2, p.vel.length());
        m.hunger = 0;
      } else if (m.role === 'gather' && !m.chase && !m.hunter) {
        // собиратель: поймать рыбку в угодьях и отнести в гнездо
        const hp = this.arch.pos(m.key);
        if (m.load) {
          target = hp; ty = hp.y + 1.8; sp = d.speed * 0.8;
          if (Math.hypot(m.pos.x - hp.x, m.pos.z - hp.z) < 2.8) {
            m.load = 0; m.hunger = 0; m.rest = g.rng.float(1.5, 4);
            st.food = Math.min(120, st.food + DELIVER);
            this.delivered = (this.delivered || 0) + 1;
            if (dP < 60) { g.effects.ring(hp.clone().setY(hp.y + 0.6), SEA_HOUSE_COLOR[m.key], 8, 1.6, 0.35); g.effects.burst(hp.clone().setY(hp.y + 0.8), SEA_HOUSE_COLOR[m.key], 6, 1.2, 0.3); }
          }
        } else if ((m.rest -= dt) > 0 || st.food >= 115) {
          target = m.wander; sp = d.speed * 0.4; // запас полон — отдыхают у гнезда
          if (Math.hypot(m.pos.x - m.wander.x, m.pos.z - m.wander.z) < 2) m.wander.set(hp.x + g.rng.float(-7, 7), 0, hp.z + g.rng.float(-7, 7));
        } else {
          if (m.prey && !m.prey.alive) m.prey = null;
          if (!m.prey && (m.seekT -= dt) <= 0) { m.seekT = 1.5; m.prey = this.findFood(m, home, GATHER_R[m.key] * (st.goal === 'forage' ? 1.7 : 1)); }
          if (m.prey) {
            const f = m.prey;
            target = f.pos; ty = f.pos.y; sp = d.speed * 0.9;
            if (m.pos.distanceTo(f.pos) < 1.2 + m.R * 0.3) {
              f.alive = false; f.t = 30; m.prey = null; m.load = 1; m.f.state.bite = 1;
              if (dP < 60) g.effects.burst(f.pos, '#ffe0c0', 5, 1.3, 0.25);
            }
          } else if (Math.hypot(m.pos.x - m.wander.x, m.pos.z - m.wander.z) < 2 || g.rng.chance(dt * 0.1)) {
            // косяков рядом нет — ищут дальше по угодьям
            const a = g.rng.float(0, 6.28), r = g.rng.float(10, GATHER_R[m.key] * (st.goal === 'forage' ? 1.7 : 1));
            m.wander.set(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
          }
        }
        if (m.load && dP < 25 && !g.lineage.era2.saidGather && !g.cine) { g.lineage.era2.saidGather = true; g.hud.showHint(this.pol.gatherHint || '', 9); }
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
          if (m.pos.distanceTo(f.pos) < 1.2) { f.alive = false; f.t = 30; m.hunger = 0; m.prey = null; m.f.state.bite = 1; g.effects.burst(f.pos, '#ffe0c0', 6, 1.5, 0.3); st.food = Math.min(120, st.food + 6); }
        }
      } else if (Math.hypot(m.pos.x - m.wander.x, m.pos.z - m.wander.z) < 2 || g.rng.chance(dt * 0.05)) {
        // воины обходят границу угодий, стражи кружат у гнезда, молодь держится кладки
        const a = g.rng.float(0, 6.28), T0 = TERR[m.key] || 28;
        const [r0, r1] = m.young ? [1, 6] : m.role === 'guard' ? [3, 8] : m.role === 'warrior' ? [T0 * 0.6, T0] : [0, m.key === 'silve' || m.key === 'ardan' ? 40 : 28];
        const r = g.rng.float(r0, r1), c = m.young || m.role === 'guard' ? this.arch.pos(m.key) : home;
        m.wander.set(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
        if (m.young) sp = d.speed * 0.5;
      }
      this.move(m, dt, target, sp, ty);
      this.showLoad(m, t);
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
    if (m.loadMesh) { this.g.world.scene.remove(m.loadMesh); m.loadMesh.material.dispose(); m.loadMesh = null; }
    this.members = this.members.filter((x) => x !== m);
    if (this.g.atk && this.g.atk.o === m) this.g.atk = null;
  }

  findFood(m, from, range) {
    // без центра — рядом с рыбой; собиратели ищут по угодьям вокруг гнезда
    let best = null, bd = from ? 1e9 : 25;
    for (const s of this.g.schools) {
      if (from ? Math.hypot(s.c.x - from.x, s.c.z - from.z) > range + 10 : s.c.distanceTo(m.pos) > 35) continue;
      for (const f of s.fish) if (f.alive) {
        if (from && Math.hypot(f.pos.x - from.x, f.pos.z - from.z) > range) continue;
        const d = f.pos.distanceTo(m.pos); if (d < bd) { bd = d; best = f; }
      }
    }
    return best;
  }

  // светящийся комок еды во рту собирателя
  showLoad(m, t) {
    if (!m.load) { if (m.loadMesh) m.loadMesh.visible = false; return; }
    if (!m.loadMesh) {
      m.loadMesh = new THREE.Mesh(loadGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(SEA_HOUSE_COLOR[m.key]).multiplyScalar(1.5) }));
      this.g.world.scene.add(m.loadMesh);
    }
    const r = m.R * 0.95;
    m.loadMesh.visible = m.alive;
    m.loadMesh.position.set(m.pos.x + Math.sin(m.heading) * r, m.pos.y - 0.05, m.pos.z + Math.cos(m.heading) * r);
    m.loadMesh.scale.setScalar(m.R * (1 + Math.sin(t * 6) * 0.1));
  }

  nearestFry(at) {
    let best = null, bd = 1e9;
    for (const c of this.g.brood.clutches) if (c.hatched) for (const m of c.fry) if (m.alive) { const d = m.pos.distanceTo(at); if (d < bd) { bd = d; best = { c, m }; } }
    return best;
  }

  // ---------- стратегия: цель Дома ----------
  goalText(key) {
    const st = this.state(key), r = this.raidOff[key] || this.members.find((m) => m.key === key && m.raid)?.raid;
    const who = r ? (r.kind === 'clutch' ? 'твою кладку' : `кладку Дома ${this.lines.title[r.key]}`) : '';
    return {
      raid: `налёт на ${who}`, forage: 'голодают — ищут еду дальше от гнезда', hunt: 'охотятся на своры ради еды',
      breed: 'копят еду и растят новых рыб', gather: 'собирают еду', full: 'сыты и сильны — Дом полон', starve: 'голодают',
      keep: 'хранят традиции и растут медленно',
    }[st.goal] || 'собирают еду';
  }

  compText(key) {
    const st = this.state(key), grown = Math.max(0, st.pop - st.young);
    const parts = [];
    let left = grown;
    const ent = Object.entries(COMP[key]).sort((a, b) => b[1] - a[1]);
    ent.forEach(([r, share], i) => { const n = i === ent.length - 1 ? left : Math.min(left, Math.round(grown * share)); left -= n; if (n) parts.push(`${ROLE_NAME[r]} ${n}`); });
    if (st.young) parts.push(`молодь ${st.young}`);
    return parts.join(' · ');
  }

  plan(key) {
    const g = this.g, st = this.state(key), now = g.world.time;
    if (this.raidOff[key] || this.members.some((m) => m.key === key && m.raid && m.alive)) { st.goal = 'raid'; return; }
    if (key === 'tzarra') { st.goal = 'keep'; return; }
    const hungry = st.food < (key === 'garr' ? 45 : key === 'morg' ? 40 : 20);
    const ready = (this.raidNext[key] || 0) < now && st.pop >= 2;
    let tgt = null;
    if (hungry && ready && !g.cine) {
      if (key === 'garr') tgt = this.clutchTarget(key, 70) || this.nestTarget(key, 'enemy') || (st.food < 20 ? this.clutchTarget(key, 170) : null);
      else if (key === 'morg') tgt = this.weakest(key);
      else if (st.food < 5 && this.rel(key) < 0) tgt = this.clutchTarget(key, 150); // Арданы и Сильвэ грабят только в крайнем голоде
    }
    // сытый и полный Дом: Гарры расширяются войной, Морги ищут слабых
    const max = this.popMax(key);
    if (!tgt && !hungry && ready && st.pop >= max - 1 && st.food > 60 && !g.cine) {
      if (key === 'garr') tgt = this.nestTarget(key, 'enemy');
      else if (key === 'morg') tgt = this.weakest(key);
      if (tgt) st.expand = true;
    }
    if (tgt) { this.startRaid(key, tgt); return; }
    st.goal = hungry ? (key === 'garr' ? 'hunt' : key === 'morg' ? 'starve' : 'forage') : st.pop < max ? (st.food >= EGG_COST ? 'breed' : 'gather') : 'full';
  }

  // чужая кладка игрока: Дом не дружит с игроком, кладка не дальше range от гнезда
  clutchTarget(key, range) {
    if (this.g.world.time < 240) return null; // первые минуты жизни в море — передышка
    if (this.isAlly(key) || (key !== 'garr' && key !== 'morg' && this.rel(key) >= 15)) return null;
    const h = this.homes[key];
    let best = null, bd = range;
    for (const c of this.g.brood.clutches) { const d = Math.hypot(c.pos.x - h.x, c.pos.z - h.z); if (d < bd && this.g.brood.alive(c)) { bd = d; best = c; } }
    return best ? { kind: 'clutch', c: best, pos: best.pos } : null;
  }
  nestTarget(key, mode) {
    if (this.g.world.time < 180) return null; // первые минуты — без войн Домов
    const enemies = { garr: ['ardan', 'silve'], morg: ['silve', 'ardan'] }[key] || [];
    for (const v of enemies) { const n = this.nests.find((x) => x.key === v); if (n?.alive) return { kind: 'nest', key: v, pos: n.pos }; }
    return null;
  }
  // Морги бьют по слабому: кладка игрока без охраны или кладка самого малочисленного Дома
  weakest(key) {
    const g = this.g, c = this.clutchTarget(key, 200);
    if (c && g.p.pos.distanceTo(c.c.pos) > 50) return c;
    let best = null, bp = 1e9;
    for (const v of KEYS) {
      if (v === key || v === 'tzarra') continue;
      const n = this.nests.find((x) => x.key === v), pop = this.state(v).pop;
      if (n?.alive && pop < bp) { bp = pop; best = { kind: 'nest', key: v, pos: n.pos }; }
    }
    return best && bp <= 3 ? best : c;
  }

  startRaid(key, tgt) {
    const g = this.g, st = this.state(key), now = g.world.time;
    this.raidNext[key] = now + RAID_CD;
    st.goal = 'raid';
    const near = g.p.pos.distanceTo(tgt.pos) < 120;
    const mine = tgt.kind === 'clutch';
    const T = this.lines.title[key];
    if (mine) {
      g.hud.toast(fill(this.pol.raidToast, { house: T }), 3); g.audio.tone?.(110, 0.6, 'sawtooth', 0.04, 0.8);
      if (!g.lineage.era2.saidRaid) { g.lineage.era2.saidRaid = true; setTimeout(() => g.hud.showHint(this.pol.raidHint, 10), 1800); }
    }
    g.news(fill(this.pol.raidNews2 || '{house}: налёт на {who}', { house: T, who: mine ? 'твою кладку' : `кладку Дома ${this.lines.title[tgt.key]}` }));
    if (!near && !this.on[key]) { this.raidOff[key] = { ...tgt, t: 35 }; return; } // далеко — исход «в цифрах»
    // налётчики: две рыбы, не глава; если Дом «в цифрах» — выплывают из гнезда
    let party = this.members.filter((m) => m.key === key && m.alive && !m.head && !m.escort && !m.hunter && !m.young).sort((a, b) => (b.role === 'warrior') - (a.role === 'warrior'));
    while (party.length < Math.min(2, st.pop - st.young - 1)) party.push(this.spawn(key, false));
    party = party.slice(0, 2);
    for (const m of party) { m.raid = { ...tgt, t: 70, ate: 0, hp0: m.hp }; m.load = 0; m.prey = null; }
    const lead = party[0];
    if (lead && lead.pos.distanceTo(g.p.pos) < 40) g.say(this.name(lead), SEA_HOUSE_COLOR[key], this.pol.raidSay[key]);
  }

  // налёт рыбы: доплыть, съесть икру/мальков, вернуться
  raidStep(m, dt) {
    const g = this.g, r = m.raid, st = this.state(m.key);
    r.t -= dt;
    let pos = null;
    if (r.kind === 'clutch') pos = this.g.brood.clutches.includes(r.c) && this.g.brood.alive(r.c) ? r.c.pos : null;
    else { const n = this.nests.find((x) => x.key === r.key); pos = n?.alive ? n.pos : null; }
    const end = (why) => {
      m.raid = null; m.raidTo = null; m.wander.copy(this.homes[m.key]);
      if (why === 'beaten' && r.kind === 'clutch' && m.pos.distanceTo(g.p.pos) < 60) g.hud.toast(fill(this.pol.raidBeaten || '{house} отступили от кладки', { house: this.lines.title[m.key] }), 2.4);
    };
    if (!pos || r.t <= 0 || r.ate >= 4) return end('done');
    if (m.hp < r.hp0 * 0.45 || (r.hits || 0) >= 4) return end('beaten');
    // застряла у камня — обход сбоку
    const dist = Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z);
    if (dist < (r.best ?? 1e9) - 0.5) { r.best = dist; r.stuckT = 0; } else r.stuckT = (r.stuckT || 0) + dt;
    if (r.stuckT > 3 && !r.detour) {
      const side = g.rng.chance(0.5) ? 1 : -1, ax = (pos.x - m.pos.x) / (dist || 1), az = (pos.z - m.pos.z) / (dist || 1);
      r.detour = new THREE.Vector3(m.pos.x - az * side * 9 - ax * 3, pos.y, m.pos.z + ax * side * 9 - az * 3); r.detourT = 2.5; r.best = 1e9;
    }
    if (r.detour) { r.detourT -= dt; if (r.detourT <= 0) { r.detour = null; r.stuckT = 0; } }
    m.raidTo = r.detour || pos;
    if (r.kind === 'clutch') {
      const dC = g.p.pos.distanceTo(pos);
      if (!g.threat || dC < g.threat.dist) g.threat = { x: pos.x, z: pos.z, dist: dC, level: 0.6 };
    }
    if (Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z) > 3.5) return;
    m.raidCd = (m.raidCd ?? 1) - dt;
    if (m.raidCd > 0) return;
    m.raidCd = 2.2; m.f.state.bite = 1;
    const near = g.p.pos.distanceTo(pos) < 60;
    if (r.kind === 'clutch') {
      const c = r.c;
      if (!c.hatched) {
        c.count--; c.traits.pop(); r.ate++; st.food = Math.min(120, st.food + 5);
        if (near) g.effects.burst(pos.clone().setY(pos.y + 0.4), '#ffb27a', 8, 1.5, 0.3);
        if (c.count <= 0) { g.hud.toast(g.brood.lines.eatenEggs, 2.4); g.brood.removeClutch(c); }
      } else {
        let fb = null, fd = 6;
        for (const f of c.fry) if (f.alive && !f.follow) { const d = f.pos.distanceTo(m.pos); if (d < fd) { fd = d; fb = f; } }
        if (fb) { g.brood.hurtKin(fb, m.bite, this.lines.title[m.key]); if (!fb.alive) { r.ate++; st.food = Math.min(120, st.food + 6); } }
      }
    } else {
      const n = this.nests.find((x) => x.key === r.key);
      const yv = this.members.find((x) => x.key === r.key && x.alive && x.young && x.pos.distanceTo(m.pos) < 6);
      if (yv) this.damage(yv, m.bite, 'war:' + m.key);
      n.count = Math.max(0, n.count - 2); r.ate++; st.food = Math.min(120, st.food + 5);
      if (near) g.effects.burst(pos.clone().setY(pos.y + 0.4), '#ffb27a', 8, 1.5, 0.3);
      this.callHelp(this.members.find((x) => x.key === r.key && x.alive) || { key: r.key, pos }, m.key);
      if (n.count <= 0) {
        n.alive = false; n.eggs.g.visible = false;
        const t = fill(this.pol.nestRuined || '{a} разорили кладку Дома {b}', { a: this.lines.title[m.key], b: this.lines.title[r.key] });
        g.news(t); if (near) g.hud.toast(t, 2.6);
      }
    }
  }

  // налёт вдали: исход решают числа — сила налётчиков против защиты
  raidAbstract(key, dt) {
    const g = this.g, st = this.state(key), r = this.raidOff[key];
    r.t -= dt;
    // игрок подплыла близко — налёт становится настоящим
    if (g.p.pos.distanceTo(r.pos) < 110 || r.t <= 0) {
      if (r.t > 0) { this.raidOff[key] = null; this.raidNext[key] = 0; this.startRaid(key, r); this.raidNext[key] = g.world.time + RAID_CD; return; }
      this.raidOff[key] = null;
      const T = this.lines.title[key];
      if (r.kind === 'clutch') {
        const c = r.c, B = g.brood;
        if (!B.clutches.includes(c) || !B.alive(c)) return;
        const guards = c.hatched ? c.fry.filter((f) => f.alive && !f.follow && f.stage >= 1).length : 0;
        if (g.rng.chance(Math.min(0.8, guards * 0.3))) { g.news(fill(this.pol.raidRepelled || 'Твои подростки отбили налёт: {house}', { house: T })); g.hud.toast(fill(this.pol.raidRepelled || 'Твои подростки отбили налёт: {house}', { house: T }), 2.6); return; }
        let lost = 0;
        if (!c.hatched) { const k = Math.min(c.count, 3); c.count -= k; c.traits.splice(-k); lost = k; if (c.count <= 0) B.removeClutch(c); }
        else for (const f of c.fry.filter((x) => x.alive && !x.follow).sort((a, b) => a.stage - b.stage).slice(0, 2)) { B.hurtKin(f, 999, T); lost++; }
        st.food = Math.min(120, st.food + lost * 6);
        const t = fill(this.pol.raidLost || '{house} разорили твою кладку: потеряно {n}', { house: T, n: lost });
        g.news(t); g.hud.toast(t, 3);
      } else {
        const n = this.nests.find((x) => x.key === r.key);
        // сила налёта против защиты: воины Гарров сильнее, Тзарра почти не взять
        const vs = this.state(r.key);
        const defense = (vs.pop - vs.young) * 0.5 * (r.key === 'tzarra' ? 4 : 1) + (vs.tier || 0) * 0.3;
        const attack = (Math.min(2, st.pop - st.young) * ({ garr: 1.6, morg: 1.2 }[key] || 1) + (st.tier || 0) * 0.3) * 2;
        if (!n.alive || g.rng.chance(defense / (defense + attack))) { g.news(fill(this.pol.raidFailed || '{b} отбились от {a}', { a: T, b: this.lines.title[r.key] })); return; }
        n.count = Math.max(0, n.count - 8); st.food = Math.min(120, st.food + 20);
        if (n.count <= 0) { n.alive = false; n.eggs.g.visible = false; }
        g.news(fill(this.pol.nestRuined || '{a} разорили кладку Дома {b}', { a: T, b: this.lines.title[r.key] }));
      }
    }
  }

  // ты ешь рыбу в чужих угодьях
  onPlayerFish(at) {
    const g = this.g, now = g.world.time;
    for (const k of KEYS) {
      if (!TERR[k] || this.isAlly(k)) continue;
      const h = this.homes[k];
      if (Math.hypot(at.x - h.x, at.z - h.z) > TERR[k]) continue;
      if ((this.terrT[k] || 0) > now) continue;
      this.terrT[k] = now + 12;
      this.change(k, -TERR_PEN[k]);
      if (!this.once.has('terr' + k)) {
        this.once.add('terr' + k);
        const m = this.members.find((x) => x.key === k && x.alive);
        g.say(m ? this.name(m) : this.headName(k), SEA_HOUSE_COLOR[k], this.pol.territory[k]);
      }
    }
  }

  // с кем драться этой рыбе Дома: кто напал на неё, свора у дома и кладки,
  // а союзникам — те, кто нападает на игрока, и та, кого кусает игрок
  foeFor(m, dP, fromHome) {
    const g = this.g, p = g.p;
    const a = m.attacker;
    if (a && (!a.alive || a.pos.distanceTo(m.pos) > 16)) m.attacker = null;
    if (m.attacker) return { kind: 'pack', o: m.attacker };
    // рыба другого Дома укусила — ответ
    const ah = m.attackerH;
    if (ah && (!ah.alive || ah.pos.distanceTo(m.pos) > 18)) m.attackerH = null;
    // собиратели — не бойцы: от налётчиков уплывают
    const fighter = m.role !== 'gather' || m.head;
    if (m.attackerH && !fighter) { m.flee = 3; m.fleeFrom = m.attackerH.pos.clone(); m.attackerH = null; return null; }
    if (m.attackerH) return { kind: 'hwar', o: m.attackerH };
    // налётчики другого Дома у нашего гнезда — гнать
    const hh = this.homes[m.key];
    if (fighter) for (const r of this.members) if (r.alive && r.raid && r.key !== m.key && r.raid.key === m.key && Math.hypot(r.pos.x - hh.x, r.pos.z - hh.z) < 30 && r.pos.distanceTo(m.pos) < 26) return { kind: 'hwar', o: r };
    // воины гонят своры из угодий
    if (m.role === 'warrior' && TERR[m.key]) {
      let pb = null, pd = 20;
      for (const pk of g.life.packs) if (pk.mode !== 'flee') for (const e of pk.members) if (e.alive && Math.hypot(e.pos.x - hh.x, e.pos.z - hh.z) < TERR[m.key]) { const d = e.pos.distanceTo(m.pos); if (d < pd) { pd = d; pb = e; } }
      if (pb) return { kind: 'pack', o: pb };
    }
    // голодные Гарры охотятся на своры у своих угодий
    if (m.key === 'garr' && this.state('garr').food < 70 && !m.escort) {
      let pb = null, pd = 18;
      for (const pk of g.life.packs) if (pk.mode !== 'flee') for (const e of pk.members) if (e.alive && Math.hypot(e.pos.x - hh.x, e.pos.z - hh.z) < 55) { const d = e.pos.distanceTo(m.pos); if (d < pd) { pd = d; pb = e; } }
      if (pb) return { kind: 'pack', o: pb, hunt: true };
    }
    const ally = !!m.escort || (this.isAlly(m.key) && !p.dead && !g.cine);
    const home = this.homes[m.key], nest = this.nests.find((n) => n.key === m.key);
    let best = null, bd = 1e9;
    for (const pk of g.life.packs) {
      if (pk.mode === 'flee') continue;
      for (const e of pk.members) {
        if (!e.alive) continue;
        const d = e.pos.distanceTo(m.pos);
        if (d > 24 || d >= bd) continue;
        const atHome = Math.hypot(e.pos.x - home.x, e.pos.z - home.z) < 26 || (nest?.alive && Math.hypot(e.pos.x - nest.pos.x, e.pos.z - nest.pos.z) < 12);
        const raidsUs = (pk.mode === 'raid' && pk.raid?.key === m.key) || (pk.mode === 'prey' && pk.preyH?.key === m.key);
        const onPlayer = ally && pk.mode === 'hunt' && e.pos.distanceTo(p.pos) < 14 && dP < 30;
        if ((atHome && (raidsUs || pk.mode === 'hunt')) || raidsUs && d < 18 || onPlayer) { bd = d; best = { kind: 'pack', o: e, forPlayer: onPlayer && !raidsUs }; }
      }
    }
    if (best) return best;
    if (!ally || dP > 28) return null;
    // кусают ту же цель, что и игрок
    const t = g.atk;
    if (t && t.o?.alive !== false && t.o.pos.distanceTo(m.pos) < 22) {
      if (t.kind === 'pack') return { kind: 'pack', o: t.o, forPlayer: true };
      if (t.kind === 'house' && t.o.key !== m.key && this.hostile(t.o)) return { kind: 'house', o: t.o, forPlayer: true };
      if (t.kind === 'shadow' && g.predators.vulnerable(t.o)) return { kind: 'shadow', o: t.o, forPlayer: true };
    }
    // охотники других Домов, что гонят игрока
    for (const h of this.members) if (h.alive && h.chase && h.key !== m.key && h.pos.distanceTo(p.pos) < 10) return { kind: 'house', o: h, forPlayer: true };
    return null;
  }

  // сила на глазах у Гарров: убитый хищник рядом с ними (или Тень — о ней узнает всё море)
  respect(at, n, anywhere) {
    const g = this.g, now = g.world.time;
    if ((this.respT || 0) > now) return;
    const seen = anywhere || Math.hypot(at.x - this.homes.garr.x, at.z - this.homes.garr.z) < 55 || this.members.some((m) => m.key === 'garr' && m.alive && m.pos.distanceTo(at) < 35);
    if (!seen) return;
    this.respT = now + 5;
    this.change('garr', n);
    if (!this.once.has('respect')) {
      this.once.add('respect');
      const m = this.members.find((x) => x.key === 'garr' && x.alive);
      g.say(m ? this.name(m) : this.headName('garr'), SEA_HOUSE_COLOR.garr, this.pol.respectGarr || 'Гарры видели. Сильная — это уважают.');
    }
  }

  // игрок убил хищника, который дрался с рыбой Дома, — Дом это видел
  onPackKill(e) {
    const g = this.g, now = g.world.time;
    for (const m of this.members) {
      if (!m.alive || m.hunter || this.hostile(m) || m.pos.distanceTo(e.pos) > 16) continue;
      if ((this.thankT[m.key] || 0) > now) continue;
      this.thankT[m.key] = now + 8;
      this.change(m.key, 4);
      if (!this.once.has('fight' + m.key)) { this.once.add('fight' + m.key); g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.fightThanks[m.key]); }
    }
  }

  // зов о помощи: свора напала на рыбу Дома
  callHelp(m, foeKey) {
    const g = this.g, p = g.p, now = g.world.time;
    m.underAttack = now + 8;
    if (this.hostile(m) || p.dead || g.cine || (this.callT?.[m.key] || 0) > now) return;
    (this.callT ||= {})[m.key] = now + 45;
    const dP = m.pos.distanceTo(p.pos);
    if (dP > 110) return;
    const t = foeKey ? fill(this.pol.warHelp || '{house} зовут на помощь: напали {foe}', { house: this.lines.title[m.key], foe: this.lines.title[foeKey] }) : fill(this.lines.helpToast, { house: this.lines.title[m.key] });
    g.hud.toast(t, 3);
    g.news(t);
    if (dP < 45) g.say(this.name(m), SEA_HOUSE_COLOR[m.key], this.lines.help[m.key]);
    g.audio.tone?.(330, 0.4, 'triangle', 0.04, 0.8);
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
    if (m.load) {
      // укушенный собиратель роняет груз; если укусила ты — груз твой
      m.load = 0; m.rest = 2;
      if (!byOther) {
        g.eat({ sat: 6, dna: 2, grow: 2 });
        g.effects.burst(m.pos, SEA_HOUSE_COLOR[m.key], 10, 1.8, 0.35);
        g.hud.toast(fill(this.pol.robbed || 'Отбила груз: {house}', { house: this.lines.title[m.key] }), 2);
      }
    }
    const st = this.state(m.key);
    if (byOther) {
      // убита не игроком: Тенью, сворой или родом игрока в бою
      if (byOther === 'pack' || (typeof byOther === 'string' && byOther.startsWith('war:'))) this.callHelp(m, byOther !== 'pack' ? byOther.slice(4) : null);
      if (m.hp <= 0) {
        const escort = m.escort;
        this.die(m);
        if (m.key === 'garr') st.clock -= HOUSE_CLOCK.garr.war;
        const nm = m.name || this.lines.kin[m.key];
        if (escort) { m.escort = null; this.escortNext[m.key] = g.world.time + 200; g.news(fill(this.lines.escortDown, { name: nm, house: this.lines.title[m.key] })); g.hud.toast(fill(this.lines.escortDown, { name: nm, house: this.lines.title[m.key] }), 3); }
        else if (typeof byOther === 'string' && byOther.startsWith('war:')) {
          const a = byOther.slice(4);
          this.state(a).food = Math.min(120, this.state(a).food + 12);
          g.news(fill(this.pol.warKill || '{a} загрызли рыбу {b}', { a: this.lines.title[a], b: this.lines.title[m.key] }));
          if (m.pos.distanceTo(g.p.pos) < 50) g.hud.toast(fill(this.pol.warKill || '{a} загрызли рыбу {b}', { a: this.lines.title[a], b: this.lines.title[m.key] }), 2.4);
        }
        else if (byOther === 'ally') { if (m.hunter) g.hud.toast(fill(this.lines.hunterDown, { house: this.lines.title[m.key] }), 2.4); g.news(`${this.lines.title[m.key]}: ${nm} пал(а) в бою с твоим родом`); }
        else if (m.pos.distanceTo(g.p.pos) < 40) g.say(this.lines.title[m.key], SEA_HOUSE_COLOR[m.key], fill(byOther === 'pack' ? this.lines.takenByPack : this.lines.takenByShadow, { name: nm }));
      }
      return;
    }
    // налётчик у твоей кладки: защищать свой род — право, Дом не обижается
    if (m.raid?.kind === 'clutch') {
      m.raid.hits = (m.raid.hits || 0) + 1;
      m.chase = true;
      if (m.hp <= 0) {
        this.die(m);
        g.eat({ sat: 20, dna: 12, grow: 14 });
        g.hud.toast(fill(this.pol.raiderDown || 'Ты отбила налётчика Дома {house}', { house: this.lines.title[m.key] }), 2.4);
        this.respect(m.pos, 4);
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
    if (!m.alive) return;
    m.alive = false; m.t = 90; m.f.object.visible = false; m.attacker = null;
    const st = this.state(m.key);
    st.pop = Math.max(0, st.pop - 1);
    if (m.young) st.young = Math.max(0, st.young - 1);
    if (st.pop === 0) { const t = fill(this.pol?.fall || 'Дом {house} почти истреблён', { house: this.lines.title[m.key] }); g.news(t); g.hud.toast(t, 3); }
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
    return { title: this.lines.title[key], head: this.headName(key), rel: this.rel(key), tier: st.tier, gen: st.gen, path, next: st.tier < 3 ? mutName(HOUSE_PATH[key][st.tier]) : null, about: this.lines.about[key], feud: st.feud, debt: st.debt, mem, pop: st.pop, popMax: this.popMax(key), food: Math.round(st.food), lv: st.lv || 1, hatch: st.pop < this.popMax(key) && st.food >= EGG_COST ? Math.ceil(st.hatchT) : null, gather: Math.round(GATHER[key] * 100), goal: this.goalText(key), comp: this.compText(key), holds: this.g.sites?.holdings(key) || [] };
  }

  marks() { return KEYS.map((k) => ({ type: 'nest', x: this.homes[k].x, z: this.homes[k].z, c: SEA_HOUSE_COLOR[k], r: 14 + (this.state(k).lv || 1) * 4, pop: this.state(k).pop })); }

  dots(see) {
    const p = this.g.p, out = [];
    const now = this.g.world.time;
    for (const m of this.members) {
      const help = (m.underAttack || 0) > now && !this.hostile(m);
      if (!m.alive || !(m.hunter || help || m.escort || m.pos.distanceTo(p.pos) < see || (m.key === 'tzarra' && m.head))) continue;
      out.push({ x: m.pos.x, z: m.pos.z, c: SEA_HOUSE_COLOR[m.key], r: m.head || m.hunter || help ? 2 : 1.6, scale: 1.1, pulse: m.chase || help, label: help ? 'Зовут!' : m.head && m.key === 'tzarra' && !this.g.lineage.era2.k07 ? 'Тзарра' : m.hunter ? 'Охотник' : undefined });
    }
    return out;
  }
}
