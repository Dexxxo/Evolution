import * as THREE from 'three';
import { SeaWorld, SEA, MAP_K, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';
import { Effects } from '../world/effects.js';
import { Rng } from '../core/random.js';
import { legacyStats } from './legacy.js';
import { SeaLife } from './seaLife.js';
import { Brood, traitById } from './brood.js';
import { SeaSites } from './sites.js';
import { SeaHouses } from './seaHouses.js';
import { Abilities, ABILITY } from './abilities.js';
import { Shadows } from './predators.js';
import { Fauna } from './fauna.js';
import { TargetUi } from './targetUi.js';
import { Clarity } from './clarity.js';
import { SeaPhysics } from './physics.js';
import { SeaFx } from './fx.js';
import { Quests } from '../story/quests.js';
import { SeaEvents } from './events.js';
import { GreyShadow } from './boss.js';
import { Juice } from '../world/juice.js';
import { SEA_HOUSE_COLOR } from './seaHouses.js';

// размер Домов в море (их эволюция идёт своим темпом)
const HOUSE_SIZE = { tzarra: 5, silve: 3, garr: 3, ardan: 2, morg: 3 };

// Эпоха II, шаг 1: игрок-рыба в открытом море. Движение как в MOBA, атака-укус, рывок,
// еда (планктон и косяки мелкой рыбы), рост, хищные Тени. Состояние рода — в lineage.era2.

const SIZE_SCALE = [0, 0.9, 1.25, 1.65];
const FORM_STATS = {
  hunter:   { speed: 7.2, shell: 40, bite: 9, life: 420 },
  light:    { speed: 5.6, shell: 42, bite: 7, life: 440 },
  vital:    { speed: 5.0, shell: 62, bite: 6, life: 520 },
  flock:    { speed: 7.8, shell: 30, bite: 5, life: 380 },
  cold:     { speed: 6.2, shell: 44, bite: 7, life: 460 },
  parasite: { speed: 6.0, shell: 38, bite: 6, life: 480 },
};

// простая рыбка для косяков (инстансы)
function smallFishGeometry() {
  // гладкое веретено + плоский раздвоенный хвост
  const body = new THREE.SphereGeometry(1, 16, 10);
  body.scale(0.09, 0.16, 0.4);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.32, 0, 0.17, -0.62, 0, 0, -0.5, 0, 0, -0.32, 0, 0, -0.5, 0, -0.17, -0.62], 3));
  const parts = [body.toNonIndexed(), tail];
  const pos = parts.flatMap((g) => [...g.attributes.position.array]);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

export class SeaGame {
  constructor(d) {
    Object.assign(this, d); // renderer, camera, input, hud, audio, quality
    this.active = false;
    this.rng = new Rng(901);
  }

  start(lineage, formKey, at, heir) {
    this.lineage = lineage;
    this.form = formKey;
    if (!this.world) {
      this.world = new SeaWorld(this.quality);
      this.effects = new Effects(this.world.scene);
      this.buildFood();
      this.buildSchools();
      this.predators = new Shadows(this);
      this.life = new SeaLife(this);
      this.packs = this.life.packs;
      this.brood = new Brood(this, this.broodLines);
      this.houses = new SeaHouses(this, this.houseLines);
      this.sites = new SeaSites(this);
      this.fauna = new Fauna(this);
      this.tui = new TargetUi(this);
      this.clarity = new Clarity(this, this.bestiary || []);
      this.physics = new SeaPhysics(this);
      this.fx = new SeaFx(this);
      this.quests = this.makeQuests();
      this.events = new SeaEvents(this);
      this.boss = new GreyShadow(this);
      this.juice = new Juice(this.world.scene, this.effects, this.camera.cam);
    }
    this.predators.build();
    this.brood.reset(heir);
    this.houses.reset();
    this.stats = { eaten: 0, clutches: 0 };
    if (this.fish) { this.world.scene.remove(this.fish.object); this.fish.dispose(); }
    lineage.seaMuts ||= [];
    this.computeStats();
    this.buildFish();
    const e = (lineage.era2 ||= { gen: 1, eaten: 0, bonus: 0 });
    this.p = this.makePlayer(e);
    if (at) { this.p.pos.set(at.x, this.world.heightAt(at.x, at.z) + 3, at.z); }
    // наследник-подросток или молодая рыба начинает крупнее
    const hs = heir ? heir.stage : -1;
    if (hs === 1) this.p.growth = 30;
    if (hs === 2) { this.p.size = 2; this.p.growth = 55; this.p.shellMax = Math.round(this.p.shellMax * 1.25); this.p.shell = this.p.shellMax; }
    (this.ab ||= new Abilities(this)).reset();
    this.clarity.reset();
    this.quests.reset();
    this.events.reset();
    this.boss.remove();
    // кнопка Q: значок и название умения формы
    const btn = document.getElementById('btnDash'), A = ABILITY[this.form] || ABILITY.hunter;
    if (btn) { btn.querySelector('svg').innerHTML = A.icon; btn.setAttribute('aria-label', A.name); }
    this.renderer.view(this.world.scene, this.camera.cam);
    this.camera.snap(this.p.pos);
    this.active = true;
  }

  get shadows() { return this.predators ? this.predators.list : []; }

  // ---------- сохранение текущей жизни в море ----------
  serializeLife() {
    const p = this.p, r = (v) => +(+v).toFixed(2);
    return {
      gen: this.lineage.generation, size: p.size, growth: r(p.growth), dna: r(p.dna), satiety: r(p.satiety), shell: r(p.shell), shellMax: p.shellMax,
      reserve: r(p.reserve), age: r(p.age), x: r(p.pos.x), z: r(p.pos.z), heading: r(p.heading), clutches: this.brood.serialize(), k: MAP_K,
    };
  }
  restoreLife(d) {
    if (!d || d.gen !== this.lineage.generation) return;
    // сохранение со старой, маленькой карты — растягиваем позиции под новую
    if ((d.k || 1) !== MAP_K) {
      const f = MAP_K / (d.k || 1), sc = (o) => { o.x *= f; o.z *= f; };
      sc(d); for (const c of d.clutches || []) { sc(c); for (const m of c.fry || []) sc(m); }
      d.k = MAP_K;
    }
    const p = this.p;
    Object.assign(p, { size: d.size, growth: d.growth, dna: d.dna, satiety: d.satiety, shellMax: d.shellMax || p.shellMax, reserve: d.reserve, age: d.age, heading: d.heading });
    p.shell = Math.min(p.shellMax, d.shell);
    p.pos.set(d.x, this.world.heightAt(d.x, d.z) + 3, d.z);
    this.brood.restore(d.clutches);
    this.camera.snap(p.pos);
  }

  // размер существа (1–10): решает, кто кого может ранить
  sizeOf(kind, o) {
    if (o && o.size) return o.size;
    if (kind === 'fish' || kind === 'crab') return 1;
    if (kind === 'jelly') return 2;
    if (kind === 'pack') return o.leader ? 3 : 2;
    if (kind === 'house') return HOUSE_SIZE[o.key] || 2;
    if (kind === 'shadow') return 6;
    return 1;
  }

  // множитель урона по размеру: мелкий почти не ранит гиганта
  sizeFactor(kind, o) {
    const diff = this.sizeOf(kind, o) - this.p.size;
    return diff <= -1 ? 1.5 : diff === 0 ? 1 : diff === 1 ? 0.5 : 0.05;
  }

  computeStats() {
    const L = legacyStats(this.lineage.mutations);
    const sm = this.lineage.seaMuts || [];
    const n = (id) => sm.filter((m) => m === id).length;
    L.speed *= (n('wings') ? 1.12 : 1) * Math.pow(0.96, n('plates'));
    L.turn += n('wings') * 0.4;
    L.bite += n('teeth') * 4;
    L.shell += n('plates') * 15;
    L.thorns += n('venom') * 8;
    L.venom = n('venom') > 0;
    L.stun = n('electric') > 0;
    L.ink = n('ink') > 0;
    L.hidden *= n('camo') ? 0.7 : 1;
    L.hunger *= n('liver') ? 0.7 : 1;
    L.heal = (n('liver') ? 0.4 : 0) + (n('regen') ? 1.4 : 0);
    L.gills = n('gills') > 0;
    L.whip = n('whip') > 0;
    L.sight *= n('lateral') ? 2 : 1;
    // дерево формы (эпоха II)
    const has = (id) => n(id) > 0;
    if (has('fangs')) { L.bite += 3; L.pierce = Math.max(L.pierce, 2); }
    L.swallow = has('widejaw');
    if (has('sickle')) { L.speed *= 1.15; L.cdMul = 0.5; }
    L.ambush = has('ambush'); L.bloodtrail = has('bloodtrail'); L.grip = has('grip');
    L.lure = has('lure'); L.darkskin = has('darkskin'); L.volley = has('volley'); L.decoy = has('decoy'); L.glowink = has('glowink');
    if (has('abysseye')) L.sight *= 3;
    L.shell += n('plates') * 5; // пластины теперь +20 (15 выше + 5)
    L.spikeshell = has('spikeshell'); L.ram = has('ram'); L.stonearmor = has('stonearmor');
    if (has('rock')) { L.life *= 1.4; L.shell += 10; }
    L.extraFry = (has('rock') ? 1 : 0) + (has('leader') ? 2 : 0);
    L.kinCount = has('bigschool') ? 8 : 5; L.huntpack = has('huntpack'); L.livingshield = has('livingshield'); L.glitter = has('glitter');
    if (has('keen')) { L.sight *= 1.6; L.keen = true; }
    if (has('iceskin')) { L.gills = true; L.iceBite = true; }
    L.strangle = has('strangle'); L.frost = has('frost'); L.deepvoice = has('deepvoice');
    if (has('coldblood')) { L.hunger *= 0.5; L.life *= 1.3; }
    L.acidspit = has('acidspit'); L.puppet = has('puppet'); L.ovipositor = has('ovipositor'); L.blight = has('blight'); L.leech = has('leech');
    if (has('electric') || has('grip')) L.stun = true;
    L.hiddenBase = L.hidden;
    // черта наследницы
    const fx = traitById(this.lineage.era2?.trait)?.fx || {};
    L.speed *= fx.speed || 1; L.shell += fx.shell || 0; L.bite += fx.bite || 0;
    L.life *= fx.life || 1; L.hunger *= fx.hunger || 1; L.sight *= fx.sight || 1; L.reserve = fx.reserve || 1;
    this.L = L;
  }

  buildFish() {
    if (this.fish) { this.world.scene.remove(this.fish.object); this.fish.dispose(); }
    const gold = traitById(this.lineage.era2?.trait)?.fx.golden ? { top: '#a8782a', belly: '#fff0c0', stripe: '#ffe08a', fin: '#e8b850' } : {};
    this.fish = new FishBody(this.form, { features: [...this.lineage.mutations, ...(this.lineage.seaMuts || [])], ...gold });
    this.world.scene.add(this.fish.object);
  }

  // новая мутация моря: тело перестраивается, показатели пересчитываются
  applyMutation(id, name) {
    const p = this.p, st = FORM_STATS[this.form] || FORM_STATS.hunter, e = this.lineage.era2;
    this.lineage.seaMuts.push(id);
    this.computeStats();
    this.buildFish();
    const L = this.L;
    const frac = p.shell / p.shellMax;
    p.shellMax = Math.round((st.shell + L.shell) * (1 + e.bonus * 0.06) * Math.pow(1.25, p.size - 1));
    p.shell = Math.max(1, frac * p.shellMax);
    p.speed = st.speed * L.speed * (1 + e.bonus * 0.03);
    p.biteDmg = st.bite + L.bite;
    p.mod.sucker = this.form === 'parasite' || L.sucker;
    this.fx.grow(name);
    this.juice.wave(this.p.pos, '#7ff7ff', 12, 1, 0.1); this.juice.wave(this.p.pos, '#ffffff', 5, 0.45, 0.3); this.juice.glow(this.p.pos, '#7ff7ff', 6, 0.9); this.juice.punch(this.fish.object, 0.4, 0.6);
  }

  makePlayer(e) {
    const st = FORM_STATS[this.form] || FORM_STATS.hunter;
    const L = this.L;
    const shellMax = Math.round((st.shell + L.shell) * (1 + e.bonus * 0.06));
    const p = {
      lineage: this.lineage, form: this.form,
      pos: new THREE.Vector3(this.rng.float(-15, 15), 0, SEA.zones.shallows.z + 10), vel: new THREE.Vector3(), heading: Math.PI,
      size: 1, growth: 0, satiety: 100, dna: 0, dnaNeed: 50, shell: shellMax, shellMax,
      age: 0, life: st.life * L.life, ageFrac: 0, ageStage() { const f = this.age / this.life; return f < 0.25 ? 'young' : f < 0.75 ? 'prime' : 'old'; }, dashCd: 0, dashT: 0, biteCd: 0, frost: 0,
      reserve: 0, divideCost: 100, suck: null, dead: false, radius: 0.8,
      mod: { bite: true, dash: true, sucker: false }, // присоска угря — его умение на Q
      speed: st.speed * L.speed * (1 + e.bonus * 0.03), biteDmg: st.bite + L.bite,
    };
    p.pos.y = this.world.heightAt(p.pos.x, p.pos.z) + 4;
    return p;
  }

  // ---------- еда: планктон ----------
  buildFood() {
    const n = 150, per = 10; // планктона больше — море шире
    this.plankton = [];
    const geo = new THREE.IcosahedronGeometry(0.11, this.quality && this.quality.particles < 0.5 ? 0 : 1);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7dffa0').multiplyScalar(1.25) });
    this.planktonMesh = new THREE.InstancedMesh(geo, mat, n * per);
    this.planktonMesh.frustumCulled = false;
    for (let c = 0; c < n; c++) {
      let z = (this.rng.chance(0.4) ? this.rng.float(60, 200) : this.rng.float(-140, 200)) * MAP_K;
      let x = this.rng.float(-190, 190) * MAP_K;
      const rr = Math.hypot(x, z), lim = SEA.radius - 35; if (rr > lim) { x *= lim / rr; z *= lim / rr; }
      // планктон висит на той высоте, где плавает рыба — его всегда можно достать
      const y = this.world.heightAt(x, z) + 4;
      for (let i = 0; i < per; i++) this.plankton.push({ c: new THREE.Vector3(x, y, z), off: new THREE.Vector3(this.rng.float(-2, 2), this.rng.float(-0.6, 0.6), this.rng.float(-2, 2)), alive: true, t: 0, ph: this.rng.float(0, 6) });
    }
    this.world.scene.add(this.planktonMesh);
  }

  // ---------- косяки мелкой рыбы ----------
  buildSchools() {
    const S = 22, per = 16;
    this.schools = [];
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.65, roughness: 0.25, side: THREE.DoubleSide, emissive: new THREE.Color('#203040'), emissiveIntensity: 0.5 });
    this.schoolMesh = new THREE.InstancedMesh(smallFishGeometry(), mat, S * per);
    this.schoolMesh.frustumCulled = false;
    const cols = ['#dfeaf2', '#ffd27a', '#9ad8ff', '#ff9a8a'];
    const col = new THREE.Color();
    for (let s = 0; s < S; s++) {
      let z = this.rng.float(-120, 190) * MAP_K, x = this.rng.float(-180, 180) * MAP_K;
      const rr = Math.hypot(x, z), lim = SEA.radius - 45; if (rr > lim) { x *= lim / rr; z *= lim / rr; }
      const sc = { c: new THREE.Vector3(x, this.world.heightAt(x, z) + 6, z), dir: this.rng.float(0, 6.28), fish: [], flee: 0 };
      for (let i = 0; i < per; i++) {
        sc.fish.push({ off: new THREE.Vector3(this.rng.float(-3, 3), this.rng.float(-1.2, 1.2), this.rng.float(-3, 3)), alive: true, t: 0, pos: new THREE.Vector3(), ph: this.rng.float(0, 6) });
        this.schoolMesh.setColorAt(s * per + i, col.set(cols[s % cols.length]));
      }
      this.schools.push(sc);
    }
    this.world.scene.add(this.schoolMesh);
  }

  // ---------- хищные Тени открытой воды ----------
  // ---------- кадр ----------
  update(dt, move, actions) {
    const p = this.p, W = this.world;
    // заморозка кадра на сильном ударе: эффекты идут в реальном времени, мир — почти стоит
    this.fx.update(dt);
    this.juice.update(dt);
    // раны: заживают, когда оболочка почти цела; израненные истекают кровью
    if (this.p.shell > this.p.shellMax * 0.75) this.fish.healWounds(dt * 0.06);
    this.bleedT = (this.bleedT || 0) - dt;
    if (this.bleedT <= 0) {
      this.bleedT = 0.22;
      const drip = (pos, f, k) => { if (f?.wounded && k < 0.6) this.effects.burst(pos, '#7a0806', 1 + (k < 0.3 ? 1 : 0), 0.6, 0.26, 1.4); };
      drip(this.p.pos, this.fish, this.p.shell / this.p.shellMax);
      for (const pk of this.life.packs) for (const m of pk.members) if (m.alive) drip(m.pos, m.f, m.hp / m.hpMax);
      for (const m of this.houses.members) if (m.alive) drip(m.pos, m.f, m.hp / m.hpMax);
      for (const sh of this.shadows) drip(sh.pos, sh.f, sh.hp / sh.hpMax);
      if (this.boss.alive && this.boss.f) drip(this.boss.pos, this.boss.f, this.boss.hp / this.boss.hpMax);
    }
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.08; }
    // атака
    this.held = !!actions.held;
    if ((actions.attack || (this.held && !this.atk)) && !p.dead && !this.cine) {
      const t = this.acquire();
      if (t) this.atk = { ...t, t: 2.5 };
    }
    if (move.lengthSq() > 0.25 && this.atk && !this.held) this.atk = null;
    const steer = this.attackUpdate(dt, move);
    if (steer) move = steer;
    // рывок
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.dashT = Math.max(0, p.dashT - dt);
    if (actions.dash) this.ab.cast();
    p.biteCd = Math.max(0, p.biteCd - dt);
    // движение: разворот плавный, скорость вдоль курса
    if (!p.dead && !this.cine && !this.ab.locked()) {
      // рывок летит и без джойстика; наведённый бросок не сбивается
      const want = p.dashT > 0 ? Math.max(1, move.length()) : move.length();
      if (want > 0.05 && move.length() > 0.05 && !(p.dashT > 0 && this.ab.aim)) {
        const target = Math.atan2(move.x, move.y);
        let d = target - p.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const turn = Math.max(-1, Math.min(1, d / 0.6));
        p.heading += Math.max(-dt * 5 * this.L.turn, Math.min(dt * 5 * this.L.turn, d));
        p.turn = turn;
      } else p.turn = 0;
      // крейсерский ход: долго плывёшь прямо по спокойной воде — разгоняешься (море большое)
      const calm = (!this.threat || this.threat.dist > 40) && !this.atk && p.dashT <= 0 && !(p.slowT > 0);
      if (calm && want > 0.8 && Math.abs(p.turn || 0) < 0.35) p.cruiseT = (p.cruiseT || 0) + dt; else p.cruiseT = Math.max(0, (p.cruiseT || 0) - dt * 4);
      const cruise = Math.max(0, Math.min(1, ((p.cruiseT || 0) - 1.5) / 1.5));
      if (cruise > 0.9 && !this.lineage.era2.saidCruise) { this.lineage.era2.saidCruise = true; this.hud.showHint('Крейсерский ход: плывёшь прямо по спокойной воде — разгоняешься. Рядом враги или поворот — скорость обычная', 7); }
      const sp = p.speed * (1 + (p.size - 1) * 0.12) * Math.min(1, want) * (p.dashT > 0 ? 2.8 : 1) * (p.slowT > 0 ? 0.55 : 1) * this.ab.speedMul() * (1 + cruise * 0.6);
      p.cruise = cruise;
      const dir = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
      p.vel.x += (dir.x * sp - p.vel.x) * Math.min(1, dt * 3);
      p.vel.z += (dir.z * sp - p.vel.z) * Math.min(1, dt * 3);
      p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
      this.juice.wake(dt, p.pos, p.heading, Math.hypot(p.vel.x, p.vel.z), p.radius * (1.2 + (p.cruise || 0) * 0.8));
      const r = Math.hypot(p.pos.x, p.pos.z);
      if (r > SEA.radius - 22) { p.pos.x *= (SEA.radius - 22) / r; p.pos.z *= (SEA.radius - 22) / r; }
      // высота: держится над дном
      const floor = W.heightAt(p.pos.x, p.pos.z);
      const wantY = Math.min(SEA.surfaceY - 4, floor + 2.5 + p.size * 1.2);
      p.pos.y += (wantY - p.pos.y) * Math.min(1, dt * 2);
      // голод и возраст
      p.satiety = Math.max(0, p.satiety - dt * 0.8 * this.L.hunger);
      if (this.L.photo && W.zone === 'shallows') p.satiety = Math.min(100, p.satiety + dt * 0.7);
      this.sinceHit = (this.sinceHit || 0) + dt;
      if (this.L.heal && this.sinceHit > 5) p.shell = Math.min(p.shellMax, p.shell + this.L.heal * dt);
      if (W.zone === 'abyss' && !this.L.gills) {
        this.hurt(dt * 1.5, 'abyss');
        if (!this.saidAbyss) { this.saidAbyss = true; this.hud.showHint('Давление бездны давит на тело. Глубинные жабры помогут здесь выжить', 6); }
      }
      this.inkCd = Math.max(0, (this.inkCd || 0) - dt);
      if (p.satiety <= 0) this.hurt(dt * 2, 'hunger');
      p.age += dt;
      p.ageFrac = Math.min(1, p.age / p.life);
      if (p.age >= p.life) { p.dead = true; p.deathCause = 'age'; }
    }
    this.ab.update(dt, move);
    this.updateTreeFx(dt);
    // тело
    const sc = SIZE_SCALE[p.size] * this.L.big;
    p.visual = (p.visual || sc) + (sc - (p.visual || sc)) * Math.min(1, dt * 2);
    p.radius = 0.55 * p.visual * (this.fish.o.L / 2);
    this.fish.setScale(p.visual);
    // панцирник сжался: короче и выше, пластины сомкнуты
    if (this.form === 'vital' && this.ab.t > 0) { this.fish.object.scale.z *= 0.72; this.fish.object.scale.y *= 1.12; }
    this.updateFlash(dt);
    this.fish.object.position.copy(p.pos);
    this.fish.object.rotation.set(0, p.heading, 0);
    this.fish.update(dt, p.vel.length() / p.speed, p.turn || 0);
    this.updateFood(dt);
    this.updateSchools(dt);
    this.predators.update(dt);
    this.life.update(dt);
    this.houses.update(dt);
    this.sites.update(dt);
    this.clarity.update(dt);
    this.quests.update(dt);
    this.events.update(dt);
    // Седая Тень выходит после встречи с Тзаррой
    if (!this.boss.f && this.lineage.era2.k07 && !this.lineage.era2.greyDead && !this.cine) this.boss.spawn();
    this.boss.update(dt);
    const nk = (W.nightK || 0).toFixed(2), mk = (W.murkK || 0).toFixed(2);
    if (nk !== this.shadeN) { this.shadeN = nk; document.getElementById('nightShade').style.opacity = nk; }
    if (mk !== this.shadeM) { this.shadeM = mk; document.getElementById('murkShade').style.opacity = mk; }
    this.fauna.update(dt);
    if (actions.divide) this.brood.lay();
    this.brood.update(dt);
    // столкновения: мягкие расталкиваются, твёрдое оплываем
    this.physics.update(dt);
    this.fish.object.position.copy(p.pos);
    W.update(dt, p.pos);
    this.effects.update(dt);
    // камера
    // во время схватки со сворой камера отъезжает, чтобы видеть всех
    // при росте мутации камера подплывает к рыбе
    const zoomTo = this.fx.growT > 0 ? 0.62 : this.life.packs.some((pk) => pk.mode === 'hunt') ? 1.35 : 1;
    this.camZoom = (this.camZoom || 1) + (zoomTo - (this.camZoom || 1)) * Math.min(1, dt * 1.5);
    this.camera.baseDist = (6.5 + p.size * 2.6) * (innerHeight < 520 ? 0.9 : 1) * this.camZoom;
    this.camera.pitch = 0.62; // ниже, чем у клетки: видно рыбу сбоку
    this.camera.update(dt, p.pos, p.vel);
    this.input.plane.constant = -p.pos.y;
    this.tui.update();
  }

  // реплика рыбы Дома над морем
  news(text) { this.clarity?.news(text); }

  // оглушение с убыванием: одну цель нельзя держать вечно — после ~3 с суммарного оглушения
  // у неё 6 секунд невосприимчивости (а Тень ещё и отмахивается хвостом)
  stunTry(o, t) {
    const now = this.world.time;
    if ((o.immuneUntil || 0) > now) return false;
    if (o.size >= 6) t *= 0.5; // крупных оглушить труднее
    o.stun = Math.max(o.stun || 0, t);
    o.stunSum = (o.stunSum || 0) + t;
    if (o.stunSum > 3) { o.stunSum = 0; o.immuneUntil = now + 6 + o.stun; }
    return true;
  }

  // смерть от укуса игрока: волны, осколки, вспышка, заморозка кадра
  killFx(o, big = 1) {
    this.juice.kill(o.pos, '#ff8a7a', big);
    this.hitstop = Math.max(this.hitstop || 0, 0.05 + big * 0.02);
    this.camera.shake = Math.max(this.camera.shake || 0, 0.25 + big * 0.15);
  }

  // поручения Домов моря
  makeQuests() {
    const g = this, Z = SEA.zones;
    return new Quests({
      scene: this.world.scene, effects: this.effects, hud: this.hud, audio: this.audio,
      store: () => (g.lineage.era2.quests ||= {}),
      player: () => g.p,
      time: () => g.world.time,
      has: (need) => !!g.lineage.era2[need],
      giver: (key) => {
        const H = g.houses;
        if (key === 'tzarra' && !g.lineage.era2.k07) return null;
        const m = H.members.find((x) => x.key === key && x.head && x.alive) || H.members.find((x) => x.key === key && x.alive && !x.hunter);
        // Дом далеко и живёт «в цифрах» — поручение ведёт к его гнезду
        if (!m) return H.state(key).pop > 0 ? { pos: H.homes[key], say: (t) => g.say(H.lines.title[key], SEA_HOUSE_COLOR[key], t) } : null;
        return { pos: m.pos, say: (t) => g.say(H.name(m), SEA_HOUSE_COLOR[key], t) };
      },
      home: (key) => g.houses.homes[key],
      spot: (name) => {
        if (name === 'bones') { const a = g.rng.float(0, 6.28); return { x: Z.bones.x + Math.cos(a) * 30, z: Z.bones.z + Math.sin(a) * 30 }; }
        return { x: g.rng.float(-50, 50) * MAP_K, z: -132 * MAP_K };
      },
      y: (x, z) => g.world.heightAt(x, z) + 0.6,
      rel: (key) => g.houses.rel(key),
      change: (key, d) => g.houses.change(key, d),
      reward: (dna) => g.eat({ sat: 0, dna, grow: dna * 0.6 }),
      feedOut: (n) => { if (g.p.satiety < n + 5) return false; g.p.satiety -= n; return true; },
      title: (key) => g.houses.lines.title[key], color: (key) => SEA_HOUSE_COLOR[key],
      blocked: () => g.cine || g.p.dead,
      news: (t) => g.news(t),
    }, this.questsData || {});
  }

  // кусать можно только пастью: пасть впереди тела и смотрит на жертву
  mouthReach(m, reach, len = 0.9) {
    const p = this.p;
    const fx = Math.sin(m.heading), fz = Math.cos(m.heading);
    const mx = m.pos.x + fx * len, mz = m.pos.z + fz * len;
    const dx = p.pos.x - mx, dz = p.pos.z - mz;
    if (dx * dx + dz * dz > reach * reach || Math.abs(p.pos.y - m.pos.y) > reach + 1) return false;
    const tx = p.pos.x - m.pos.x, tz = p.pos.z - m.pos.z, d = Math.hypot(tx, tz) || 1;
    return (tx * fx + tz * fz) / d > 0.35;
  }

  say(name, color, text) {
    const el = document.getElementById('say');
    if (!el) return;
    el.querySelector('b').textContent = name;
    el.querySelector('b').style.color = color;
    el.querySelector('span').textContent = text;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(this.sayT);
    this.sayT = setTimeout(() => el.classList.remove('on'), 4200);
    this.audio.tone?.(220, 0.25, 'triangle', 0.03, 1.2);
  }

  // постоянные эффекты дерева мутаций: засада, тёмная кожа, приманка, двойник
  updateTreeFx(dt) {
    const p = this.p, L = this.L;
    p.stillT = p.vel.length() < 0.7 && !this.atk ? (p.stillT || 0) + dt : 0;
    const ready = L.ambush && p.stillT > 2;
    if (ready && !this.ambushReady) { this.effects.burst(p.pos, '#6a7a5a', 10, 1, 0.4); if (!this.saidAmbush) { this.saidAmbush = true; this.hud.toast('Засада: тебя почти не видно', 2.2); } }
    this.ambushReady = ready;
    const zn = this.world.zone;
    L.hidden = L.hiddenBase * (this.evHidden || 1) * (ready ? 0.25 : 1) * (L.darkskin && (zn === 'kelp' || zn === 'bones' || zn === 'abyss') ? 0.45 : 1);
    // приманка: мелкая рыба сама плывёт в пасть
    if (L.lure && !p.dead && !this.cine) {
      this.lureT = (this.lureT ?? 5) - dt;
      if (this.lureT <= 0) {
        this.lureT = 5;
        let best = null, bd = 14;
        for (const s of this.schools) for (const f of s.fish) if (f.alive) { const d = f.pos.distanceTo(p.pos); if (d < bd) { bd = d; best = f; } }
        if (best) { this.effects.burst(best.pos, '#fff0b0', 8, 1.5, 0.3); this.strike('fish', best, 0); this.fish.state.bite = 1; }
      }
    }
    // двойник удильщика гаснет
    if (this.decoy) {
      this.decoy.t -= dt;
      this.decoy.mesh.scale.setScalar(0.6 + 0.15 * Math.sin(this.world.time * 9));
      this.decoy.mesh.material.opacity = Math.min(1, this.decoy.t);
      if (this.decoy.t <= 0) { this.world.scene.remove(this.decoy.mesh); this.decoy = null; }
    }
  }

  // за кем охотятся хищники: за тобой или за светящимся двойником
  preyPos() { return this.decoy ? this.decoy.pos : this.p.pos; }

  // множитель урона по цели: засада, кровавый след, Скверна
  dmgMul(o, bite) {
    const L = this.L, zn = this.world.zone;
    let k = 1;
    // bite — только засада; кровавый след и Скверну добавляет strike()
    if (bite) { if (this.ambushReady) { k *= 3; this.p.stillT = 0; this.ambushReady = false; this.effects.burst(o.pos, '#ff3a2a', 16, 3, 0.4); } return k; }
    if (L.bloodtrail && o.hpMax && o.hp < o.hpMax) k *= 1.5;
    if (L.blight && (zn === 'kelp' || zn === 'bones' || zn === 'abyss')) k *= 1.3;
    return k;
  }

  // чернильное облако: тёмное (Чернильный мешок) или светящееся (удильщик)
  inkCloud(at, glow) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: glow ? new THREE.Color('#5affe8').multiplyScalar(1.4) : '#0c0a12', transparent: true, opacity: glow ? 0.45 : 0.8, depthWrite: false });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat);
      m.position.set(this.rng.float(-1.5, 1.5), this.rng.float(-0.8, 0.8), this.rng.float(-1.5, 1.5));
      m.userData.s = this.rng.float(0.8, 1.6);
      g.add(m);
    }
    g.position.copy(at);
    this.world.scene.add(g);
    const t0 = this.world.time;
    const tick = () => {
      const k = (this.world.time - t0) / 4;
      if (k >= 1 || !this.active) { this.world.scene.remove(g); g.children.forEach((m) => m.geometry.dispose()); mat.dispose(); return; }
      g.children.forEach((m) => m.scale.setScalar(m.userData.s * (1 + k * 3.5)));
      mat.opacity = (glow ? 0.45 : 0.8) * (1 - k);
      requestAnimationFrame(tick);
    };
    tick();
  }

  // вспышка удильщика: белый экран на миг
  updateFlash(dt) {
    const el = document.getElementById('flash');
    if (!el) return;
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 2.5); el.style.opacity = (this.flash * 0.75).toFixed(3); }
    else if (el.style.opacity !== '0') el.style.opacity = '0';
  }

  // урон по любой цели (умения, бросок): true — цель погибла
  strike(kind, o, dmg, opts) {
    const p = this.p;
    if (kind === 'fish') {
      if (!o.alive) return true;
      o.alive = false; o.t = 30;
      this.houses.onPlayerFish(o.pos);
      const w = this.L.swallow ? 1.6 : 1;
      this.eat({ sat: 9 * w, dna: 5, grow: 6 * w });
      this.effects.burst(o.pos, '#ffe0c0', 10, 2.5, 0.3);
      this.juice.wave(o.pos, '#ffe0c0', 1.8, 0.3, 0.3); this.juice.punch(this.fish.object, 0.12, 0.16);
      return true;
    }
    if (kind !== 'fish') dmg *= this.dmgMul(o, false);
    let kk = 1;
    if (kind !== 'fish' && kind !== 'corpse' && kind !== 'jelly') {
      let k = this.sizeFactor(kind, o);
      // Тень: жабры открыты, пока оглушена или разворачивается после промаха
      if (kind === 'boss') k = o.stuck > 0 ? 1.5 : 0.05; // застрявшая — жабры открыты
      if (kind === 'shadow' && this.predators.vulnerable(o)) { k = Math.max(k, 1); if (!this.saidGills) { this.saidGills = true; this.hud.showHint('Жабры открыты! Пока Тень оглушена или разворачивается после промаха, укус бьёт в полную силу', 6); } }
      if (opts?.drain) k = Math.max(k, 0.4);
      if (k < 0.1 && (this.saidBig || 0) < this.world.time) { this.saidBig = this.world.time + 15; this.hud.toast('Слишком крупная — беги', 1.8); }
      dmg *= k; kk = k;
      if (dmg > 2) this.fauna.bleed(o.pos, 0.7);
      if (kind !== 'hnest') this.fx.dealt(o, dmg, k, new THREE.Vector3(o.pos.x - p.pos.x, 0, o.pos.z - p.pos.z).normalize());
      this.juice.hit(o.pos, k < 0.1 ? '#b8c8d0' : '#ffffff', k < 0.1 ? 0.15 : Math.min(1, dmg / 20));
      if (k >= 0.1) this.juice.punch(o.f?.object, Math.min(0.35, 0.12 + dmg / 60));
      // настоящая рана: рваный след зубов на боку, со стороны укуса
      if (k >= 0.1 && dmg >= 2 && o.f?.wound) o.f.wound(p.pos, Math.min(1, 0.55 + dmg / 25));
      this.camera.shake = Math.max(this.camera.shake || 0, k < 0.1 ? 0.05 : Math.min(0.35, 0.1 + dmg / 60));
    }
    if (kind === 'crab' || kind === 'puffer' || kind === 'moray' || kind === 'corpse') { const dead = this.fauna.strike(kind, o, dmg); if (dead && kind !== 'corpse') { this.quests.onKill(kind, o); this.killFx(o, 0.8); } return dead; }
    if (kind === 'pack' || kind === 'shadow') this.houses.onPlayerHit(kind, o); // отбила рыбу Дома — долг
    if (kind === 'boss') { this.boss.damage(dmg); return !o.alive; }
    if (kind === 'pack') { this.life.damage(o, dmg); if (!o.alive) { this.quests.onKill('pack', o); this.killFx(o, o.leader ? 1.3 : 1); this.houses.onPackKill(o); this.houses.respect(o.pos, o.leader ? 6 : 2); } return !o.alive; }
    if (kind === 'house') { this.quests.onBite(o.key); this.houses.damage(o, dmg); if (!o.alive) { this.quests.onKill('house', o); this.killFx(o, 1.1); } return !o.alive; }
    if (kind === 'hnest') return this.houses.biteNest(o);
    if (kind === 'shadow') {
      o.hp -= dmg; o.f.state.hurt = 1; o.angry = 15; o.hits = (o.hits || 0) + 1;
      if (o.hp <= 0) { this.shadowDown(o, 'Убила Тень'); return true; }
      return false;
    }
    return false;
  }

  shadowDown(o, news) {
    this.eat({ sat: 60, dna: 40, grow: 50 });
    this.houses.respect(o.pos, 12, true);
    this.hud.toast('Тень повержена', 2.8);
    this.killFx(o, 2.2);
    this.news(news);
    this.effects.burst(o.pos, '#ff9a8a', 40, 4, 0.6);
    this.lineage.era2.blood = (this.lineage.era2.blood || 0) + 3;
    this.predators.killed(o);
  }

  // укус союзника (рыбы Дома, спутника, потомка): урон без наград за сам укус;
  // добычу рядом с игроком род делит с ним
  allyHit(kind, o, dmg, from) {
    if (!o || o.alive === false) return false;
    const near = o.pos.distanceTo(this.p.pos) < 30 && !this.p.dead;
    let dead = false;
    if (kind === 'pack') {
      this.life.damage(o, dmg, true);
      dead = !o.alive;
      if (dead && near) { this.quests.onKill('pack', o); this.eat({ sat: 5, dna: o.leader ? 7 : 4, grow: 4 }); if (o.leader) this.hud.toast('Род загрыз вожака — свора разбегается', 2.4); }
    } else if (kind === 'house') {
      this.houses.damage(o, dmg, 'ally');
      dead = !o.alive;
    } else if (kind === 'shadow') {
      if (!this.predators.vulnerable(o)) dmg *= 0.15;
      o.hp -= dmg; o.f.state.hurt = 1;
      if (o.hp <= 0) { this.shadowDown(o, 'Род одолел Тень'); dead = true; }
    } else return false;
    this.effects.burst(o.pos, '#ffb0a0', 6, 1.6, 0.25);
    if (dmg >= 3 && o.f?.wound && from) o.f.wound(from, Math.min(0.8, 0.4 + dmg / 30));
    if (near) this.juice.hit(o.pos, '#ffd8c0', Math.min(0.6, dmg / 25));
    if (dead && near) this.juice.kill(o.pos, '#ffb08a', 0.6);
    return dead;
  }

  hurt(n, by, attacker) {
    if (attacker?.pos && n >= 3 && this.fish?.wound) this.fish.wound(attacker.pos, Math.min(1, 0.5 + n / this.p.shellMax * 2));
    const p = this.p;
    if (p.dead || p.god) return;
    // ответ тела на укус: камень ломает зубы, блеск слепит
    if (attacker) {
      if (this.L.stonearmor) { attacker.stun = Math.max(attacker.stun || 0, 2); this.effects.burst(attacker.pos, '#c8c0b0', 10, 2, 0.3); }
      if (this.L.glitter) { attacker.stun = Math.max(attacker.stun || 0, 1.5); if ('chasing' in attacker) { attacker.chasing = false; attacker.flee = 3; } this.effects.burst(p.pos, '#ffffff', 20, 3, 0.4); }
    }
    if (by && by !== 'hunger' && by !== 'abyss' && this.ab?.absorb()) return;
    n *= this.ab ? this.ab.hurtMul() : 1;
    p.shell -= n;
    if (by && by !== 'hunger' && by !== 'abyss' && n > 0.5) { this.juice.punch(this.fish.object, 0.3, 0.25); this.juice.wave(p.pos, '#ff4a3a', 2.5 + Math.min(4, n / 6), 0.3, 0.25); }
    if (by && by !== 'hunger' && by !== 'abyss') this.fx.taken(n);
    if (by && by !== 'hunger' && by !== 'abyss') {
      this.fish.state.hurt = 1; this.audio.hurt?.(); this.camera.shake = 0.4; this.sinceHit = 0;
      // чернила: все хищники теряют тебя
      if ((this.L.ink || this.L.glowink) && this.inkCd <= 0) {
        this.inkCd = this.L.glowink ? 15 : 20;
        this.inkCloud(p.pos.clone(), this.L.glowink);
        if (this.L.glowink) for (const e of this.ab.enemies(8)) e.o.stun = Math.max(e.o.stun || 0, 2);
        for (const sh of this.shadows) { sh.flee = 4; sh.chasing = false; }
        for (const pk of this.packs || []) pk.flee = 4;
        this.hud.toast('Чернила!', 1.6);
      }
    }
    if (p.shell <= 0) { p.shell = 0; p.dead = true; p.deathCause = by === 'hunger' ? 'hunger' : 'shell'; p.lastHitBy = by; }
  }

  eat(food) {
    const p = this.p, e = this.lineage.era2;
    p.satiety = Math.min(100, p.satiety + food.sat);
    p.dna += food.dna;
    this.fx?.gain(p.pos, food.dna);
    p.growth += food.grow;
    e.eaten++;
    this.stats.eaten++;
    this.houses?.onEat();
    if (food.sat > 0) this.brood?.onParentEat(food);
    // Запас для икры копится у взрослой рыбы
    if (p.size >= 2 && p.satiety > 40 && p.reserve < p.divideCost) {
      p.reserve = Math.min(p.divideCost, p.reserve + food.grow * 1.6 * (this.L.reserve || 1));
      if (p.reserve >= p.divideCost && !e.saidReserve) { e.saidReserve = true; this.hud.showHint(this.broodLines.reserveFull, 8); }
    }
    if (p.size < 3 && p.growth >= (p.size === 1 ? 50 : 140)) {
      p.size++;
      p.shellMax = Math.round(p.shellMax * 1.25); p.shell = Math.min(p.shellMax, p.shell + 12);
      this.hud.toast(p.size === 3 ? 'Зрелость' : 'Ты выросла', 2.4);
      if (p.size === 3) this.news('Выросла до взрослой');
      this.audio.grow?.();
      this.effects.ring(p.pos, '#ffd88a', 40, 4 + p.size * 2, 0.5);
    }
    if (p.dna >= p.dnaNeed) {
      p.dna = 0; p.dnaNeed = Math.round(p.dnaNeed * 1.4);
      this.hooks?.offerMutation?.();
    }
  }

  // атака как в MOBA: выбрать ближнюю цель, подплыть, укусить
  acquire() {
    const p = this.p;
    let best = null, bd = 11;
    for (const s of this.schools) for (const f of s.fish) {
      if (!f.alive) continue;
      const d = f.pos.distanceTo(p.pos);
      if (d < bd) { bd = d; best = { kind: 'fish', o: f }; }
    }
    for (const sh of this.shadows) { const d = sh.pos.distanceTo(p.pos) - 2 - (sh.chasing ? 4 : 0); if (d < bd) { bd = d; best = { kind: 'shadow', o: sh }; } }
    const bt = this.boss.target(p);
    for (const t of [...this.life.targets(), ...this.houses.targets(), ...this.fauna.targets(), ...(bt ? [bt] : [])]) { const d = t.o.pos.distanceTo(p.pos) - t.bias; if (d < bd) { bd = d; best = { kind: t.o.kind, o: t.o }; } }
    return best;
  }

  attackUpdate(dt, want) {
    const p = this.p;
    if (!this.atk) return null;
    const a = this.atk;
    a.t -= dt;
    const pos = a.o.pos;
    if (a.t <= 0 || (a.kind !== 'shadow' && !a.o.alive) || p.dead) { this.atk = null; return null; }
    const mouth = p.pos.clone().add(new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading)).multiplyScalar(p.radius * 0.9));
    const reach = (a.kind === 'boss' ? 3.6 : a.kind === 'shadow' ? 2.6 : a.kind === 'jelly' ? 0.4 + a.o.R * 0.9 : a.kind === 'pack' || a.kind === 'house' || a.kind === 'moray' ? 1.1 : a.kind === 'corpse' ? 1.4 : 0.6) + p.radius * 0.6;
    const d = Math.hypot(pos.x - mouth.x, pos.z - mouth.z);
    if (d < reach && p.biteCd <= 0) {
      p.biteCd = 0.5;
      this.fish.state.bite = 1;
      // бросок вперёд при укусе
      p.vel.addScaledVector(new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading)), 4);
      this.audio.bite?.();
      if (a.kind === 'fish') {
        this.strike('fish', a.o, 0);
        if (!this.held) this.atk = null;
        else { const n = this.acquire(); this.atk = n && n.kind === 'fish' ? { ...n, t: 2 } : null; }
      } else if (a.kind === 'jelly') {
        const j = a.o;
        j.alive = false; j.t = 40; j.root.visible = false;
        this.eat({ sat: 12, dna: 5, grow: 5 });
        this.effects.burst(pos, '#ffc8f0', 16, 2.5, 0.4);
        this.life.sting(pos, 4);
        this.atk = null;
      } else {
        // укус по хищнику: засада, кровавый след, Скверна, оглушение
        const o = a.o, L = this.L;
        const dead = this.strike(a.kind, o, p.biteDmg * L.pierce * (p.size >= 3 ? 1.5 : 1) * this.dmgMul(o, true));
        const st = Math.max(L.stun ? 1.5 : 0, L.iceBite ? 0.5 : 0);
        if (st && !dead && this.stunTry(o, st)) { this.effects.burst(o.pos, L.iceBite && !L.stun ? '#d8f8ff' : '#6ad8ff', 14, 3, 0.3); }
        this.effects.burst(o.pos, '#ff9a8a', 12, 2.5, 0.3);
        if (a.kind === 'shadow' && !dead) { o.flee = 2.5; if (L.pierce < 2 && !this.saidPierce) { this.saidPierce = true; this.hud.showHint('Тень крепкая. Клыки и рост пробивают её лучше', 5); } }
        if (dead || (a.kind === 'house' && !this.houses.hostile(o))) this.atk = null;
      }
    }
    // направление к цели вместо джойстика
    return new THREE.Vector2(pos.x - p.pos.x, pos.z - p.pos.z).normalize();
  }

  updateFood(dt) {
    const p = this.p, d = new THREE.Object3D(), t = this.world.time;
    this.plankton.forEach((f, i) => {
      if (!f.alive) { f.t -= dt; if (f.t <= 0) f.alive = true; }
      d.position.copy(f.c).add(f.off);
      d.position.x += Math.sin(t * 0.7 + f.ph) * 0.4; d.position.y += Math.sin(t * 0.9 + f.ph * 2) * 0.3;
      d.scale.setScalar(f.alive ? 1 + Math.sin(t * 3 + f.ph) * 0.2 : 0.0001);
      d.updateMatrix();
      this.planktonMesh.setMatrixAt(i, d.matrix);
      if (f.alive && !p.dead && !this.saidPlankton && Math.abs(d.position.x - p.pos.x) < 14 && Math.abs(d.position.z - p.pos.z) < 14) {
        this.saidPlankton = true;
        this.hud.showHint('Зелёные огоньки — планктон. Проплыви прямо сквозь облачко, чтобы съесть. Мелкую рыбу кусай кнопкой атаки', 7);
      }
      if (f.alive && !p.dead && Math.abs(d.position.x - p.pos.x) < 3 && Math.abs(d.position.z - p.pos.z) < 3 && Math.hypot(d.position.x - p.pos.x, d.position.z - p.pos.z) < p.radius + 1.1 && Math.abs(d.position.y - p.pos.y) < 4) {
        f.alive = false; f.t = 25;
        this.eat({ sat: 3, dna: 1.6, grow: 1.6 });
        this.clarity.onPlankton();
        this.effects.burst(d.position, '#bfffd0', 4, 1.5, 0.25);
        this.audio.eat?.('algae');
      }
    });
    this.planktonMesh.instanceMatrix.needsUpdate = true;
  }

  updateSchools(dt) {
    const p = this.p, d = new THREE.Object3D(), t = this.world.time;
    let k = 0;
    for (const s of this.schools) {
      // косяк кружит и убегает от игрока
      const toP = new THREE.Vector3(s.c.x - p.pos.x, 0, s.c.z - p.pos.z);
      const dist = toP.length();
      if (dist < 7 && !p.dead) { s.dir = Math.atan2(toP.x, toP.z) + Math.sin(t) * 0.4; s.flee = 1.2; }
      s.flee = Math.max(0, s.flee - dt);
      s.dir += Math.sin(t * 0.3 + s.c.x) * dt * 0.4;
      const sp = s.flee > 0 ? 4.8 : 2.0;
      s.c.x += Math.sin(s.dir) * sp * dt; s.c.z += Math.cos(s.dir) * sp * dt;
      const r = Math.hypot(s.c.x, s.c.z);
      if (r > SEA.radius - 40) s.dir = Math.atan2(-s.c.x, -s.c.z);
      s.c.y += (this.world.heightAt(s.c.x, s.c.z) + 6 - s.c.y) * Math.min(1, dt);
      for (const f of s.fish) {
        if (!f.alive) { f.t -= dt; if (f.t <= 0 && dist > 25) f.alive = true; }
        f.pos.copy(s.c).add(f.off);
        f.pos.x += Math.sin(t * 1.3 + f.ph) * 0.5; f.pos.y += Math.sin(t * 1.7 + f.ph) * 0.3;
        d.position.copy(f.pos);
        d.rotation.set(0, s.dir + Math.sin(t * 8 + f.ph) * 0.15, 0);
        d.scale.setScalar(f.alive ? 1 : 0.0001);
        d.updateMatrix();
        this.schoolMesh.setMatrixAt(k++, d.matrix);
      }
    }
    this.schoolMesh.instanceMatrix.needsUpdate = true;
  }

  minimap() {
    const Z = SEA.zones, p = this.p;
    const zones = [
      { r: SEA.radius, c: '#0d3a52' },
      { x: Z.abyss.x, z: Z.abyss.z, r: Z.abyss.r, c: '#06142a' },
      { x: Z.shallows.x, z: Z.shallows.z, r: Z.shallows.r, c: '#3a8a8a' },
      { x: Z.reef.x, z: Z.reef.z, r: Z.reef.r, c: '#7a4a6a' },
      { x: Z.kelp.x, z: Z.kelp.z, r: Z.kelp.r, c: '#2a4a22' },
      { x: Z.bones.x, z: Z.bones.z, r: Z.bones.r, c: '#8a8270' },
    ];
    const see = 60 * this.L.sight;
    const dots = this.shadows.filter((s) => s.pos.distanceTo(p.pos) < see).map((s) => ({ x: s.pos.x, z: s.pos.z, c: '#ff3a2a', r: 2.2, scale: 1.4, pulse: s.chasing, label: 'Тень' }));
    for (const s of this.schools) dots.push({ x: s.c.x, z: s.c.z, c: '#e8f2ff', r: 1.6, scale: 1 });
    dots.push(...this.life.dots(see), ...this.houses.dots(see), ...this.fauna.dots(see));
    const marks = [...this.houses.marks(), ...this.sites.marks(), ...this.brood.marks(), ...this.fauna.marks(), ...this.quests.marks()];
    if (!this.lineage.era2.k07) marks.push({ x: this.houses.tzarraSpot.x, z: this.houses.tzarraSpot.z, type: 'star', c: '#4fe08a' });
    return { R: SEA.radius, view: 190, zones, player: p.pos, heading: p.heading, dots, marks, threat: this.threat };
  }

  stop() { this.active = false; }
}
