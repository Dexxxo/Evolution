import * as THREE from 'three';
import { SeaWorld, SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';
import { Effects } from '../world/effects.js';
import { Rng } from '../core/random.js';
import { legacyStats } from './legacy.js';
import { SeaLife } from './seaLife.js';
import { Brood, traitById } from './brood.js';
import { SeaHouses } from './seaHouses.js';
import { Abilities, ABILITY } from './abilities.js';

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

  start(lineage, formKey, at) {
    this.lineage = lineage;
    this.form = formKey;
    if (!this.world) {
      this.world = new SeaWorld(this.quality);
      this.effects = new Effects(this.world.scene);
      this.buildFood();
      this.buildSchools();
      this.buildShadows();
      this.life = new SeaLife(this);
      this.packs = this.life.packs;
      this.brood = new Brood(this, this.broodLines);
      this.houses = new SeaHouses(this, this.houseLines);
    }
    this.brood.reset();
    this.houses.reset();
    this.stats = { eaten: 0, clutches: 0 };
    if (this.fish) { this.world.scene.remove(this.fish.object); this.fish.dispose(); }
    lineage.seaMuts ||= [];
    this.computeStats();
    this.buildFish();
    const e = (lineage.era2 ||= { gen: 1, eaten: 0, bonus: 0 });
    this.p = this.makePlayer(e);
    if (at) { this.p.pos.set(at.x, this.world.heightAt(at.x, at.z) + 3, at.z); }
    (this.ab ||= new Abilities(this)).reset();
    // кнопка Q: значок и название умения формы
    const btn = document.getElementById('btnDash'), A = ABILITY[this.form] || ABILITY.hunter;
    if (btn) { btn.querySelector('svg').innerHTML = A.icon; btn.setAttribute('aria-label', A.name); }
    this.renderer.view(this.world.scene, this.camera.cam);
    this.camera.snap(this.p.pos);
    this.active = true;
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
  applyMutation(id) {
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
    this.effects.ring(p.pos, '#7ff7ff', 50, 6, 0.6);
    this.effects.burst(p.pos, '#ffffff', 26, 4, 0.4, 1.2);
  }

  makePlayer(e) {
    const st = FORM_STATS[this.form] || FORM_STATS.hunter;
    const L = this.L;
    const shellMax = Math.round((st.shell + L.shell) * (1 + e.bonus * 0.06));
    const p = {
      lineage: this.lineage, form: this.form,
      pos: new THREE.Vector3(this.rng.float(-15, 15), 0, 150), vel: new THREE.Vector3(), heading: Math.PI,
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
    const n = 70, per = 10;
    this.plankton = [];
    const geo = new THREE.IcosahedronGeometry(0.11, this.quality && this.quality.particles < 0.5 ? 0 : 1);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7dffa0').multiplyScalar(1.25) });
    this.planktonMesh = new THREE.InstancedMesh(geo, mat, n * per);
    this.planktonMesh.frustumCulled = false;
    for (let c = 0; c < n; c++) {
      const z = this.rng.chance(0.4) ? this.rng.float(60, 200) : this.rng.float(-140, 200);
      const x = this.rng.float(-190, 190);
      // планктон висит на той высоте, где плавает рыба — его всегда можно достать
      const y = this.world.heightAt(x, z) + 4;
      for (let i = 0; i < per; i++) this.plankton.push({ c: new THREE.Vector3(x, y, z), off: new THREE.Vector3(this.rng.float(-2, 2), this.rng.float(-0.6, 0.6), this.rng.float(-2, 2)), alive: true, t: 0, ph: this.rng.float(0, 6) });
    }
    this.world.scene.add(this.planktonMesh);
  }

  // ---------- косяки мелкой рыбы ----------
  buildSchools() {
    const S = 12, per = 16;
    this.schools = [];
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.65, roughness: 0.25, side: THREE.DoubleSide, emissive: new THREE.Color('#203040'), emissiveIntensity: 0.5 });
    this.schoolMesh = new THREE.InstancedMesh(smallFishGeometry(), mat, S * per);
    this.schoolMesh.frustumCulled = false;
    const cols = ['#dfeaf2', '#ffd27a', '#9ad8ff', '#ff9a8a'];
    const col = new THREE.Color();
    for (let s = 0; s < S; s++) {
      const z = this.rng.float(-120, 190), x = this.rng.float(-180, 180);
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
  buildShadows() {
    this.shadows = [];
    for (let i = 0; i < 3; i++) {
      const f = new FishBody('hunter', { top: '#141c26', belly: '#4a5660', stripe: '#8a2a2a', fin: '#202a34' });
      f.setScale(2.6);
      const a = this.rng.float(0, 6.28);
      const pos = new THREE.Vector3(Math.cos(a) * 110, 0, Math.sin(a) * 80 - 20);
      pos.y = this.world.heightAt(pos.x, pos.z) + 9;
      this.world.scene.add(f.object);
      this.shadows.push({ f, pos, vel: new THREE.Vector3(), heading: a, wander: pos.clone(), cd: 0, chasing: false, hp: 60, hpMax: 60, kind: 'shadow' });
    }
  }

  // ---------- кадр ----------
  update(dt, move, actions) {
    const p = this.p, W = this.world;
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
      const sp = p.speed * (1 + (p.size - 1) * 0.12) * Math.min(1, want) * (p.dashT > 0 ? 2.8 : 1) * (p.slowT > 0 ? 0.55 : 1) * this.ab.speedMul();
      const dir = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
      p.vel.x += (dir.x * sp - p.vel.x) * Math.min(1, dt * 3);
      p.vel.z += (dir.z * sp - p.vel.z) * Math.min(1, dt * 3);
      p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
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
    this.updateShadows(dt);
    this.life.update(dt);
    this.houses.update(dt);
    if (actions.divide) this.brood.lay();
    this.brood.update(dt);
    W.update(dt, p.pos);
    this.effects.update(dt);
    // камера
    // во время схватки со сворой камера отъезжает, чтобы видеть всех
    this.camZoom = (this.camZoom || 1) + ((this.life.packs.some((pk) => pk.mode === 'hunt') ? 1.35 : 1) - (this.camZoom || 1)) * Math.min(1, dt * 1.5);
    this.camera.baseDist = (6.5 + p.size * 2.6) * (innerHeight < 520 ? 0.9 : 1) * this.camZoom;
    this.camera.pitch = 0.62; // ниже, чем у клетки: видно рыбу сбоку
    this.camera.update(dt, p.pos, p.vel);
    this.input.plane.constant = -p.pos.y;
  }

  // реплика рыбы Дома над морем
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
    L.hidden = L.hiddenBase * (ready ? 0.25 : 1) * (L.darkskin && (zn === 'kelp' || zn === 'bones' || zn === 'abyss') ? 0.45 : 1);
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
  strike(kind, o, dmg) {
    const p = this.p;
    if (kind === 'fish') {
      if (!o.alive) return true;
      o.alive = false; o.t = 30;
      const w = this.L.swallow ? 1.6 : 1;
      this.eat({ sat: 9 * w, dna: 5, grow: 6 * w });
      this.effects.burst(o.pos, '#ffe0c0', 10, 2.5, 0.3);
      return true;
    }
    if (kind !== 'fish') dmg *= this.dmgMul(o, false);
    if (kind === 'pack') { this.life.damage(o, dmg); return !o.alive; }
    if (kind === 'house') { this.houses.damage(o, dmg); return !o.alive; }
    if (kind === 'shadow') {
      o.hp -= dmg; o.f.state.hurt = 1; o.angry = 10;
      if (o.hp <= 0) {
        this.eat({ sat: 40, dna: 25, grow: 30 });
        this.hud.toast('Тень повержена', 2.4);
        this.effects.burst(o.pos, '#ff9a8a', 24, 3.5, 0.5);
        o.hp = 60; o.stun = 0;
        const ang = this.rng.float(0, 6.28);
        o.pos.set(Math.cos(ang) * 180, 0, Math.sin(ang) * 120 - 40);
        o.pos.y = this.world.heightAt(o.pos.x, o.pos.z) + 9;
        if (this.atk?.o === o) this.atk = null;
        return true;
      }
      return false;
    }
    return false;
  }

  hurt(n, by, attacker) {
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
    p.growth += food.grow;
    e.eaten++;
    this.stats.eaten++;
    // Запас для икры копится у взрослой рыбы
    if (p.size >= 2 && p.satiety > 40 && p.reserve < p.divideCost) {
      p.reserve = Math.min(p.divideCost, p.reserve + food.grow * 1.6 * (this.L.reserve || 1));
      if (p.reserve >= p.divideCost && !e.saidReserve) { e.saidReserve = true; this.hud.showHint(this.broodLines.reserveFull, 8); }
    }
    if (p.size < 3 && p.growth >= (p.size === 1 ? 50 : 140)) {
      p.size++;
      p.shellMax = Math.round(p.shellMax * 1.25); p.shell = Math.min(p.shellMax, p.shell + 12);
      this.hud.toast(p.size === 3 ? 'Зрелость' : 'Ты выросла', 2.4);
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
    for (const t of [...this.life.targets(), ...this.houses.targets()]) { const d = t.o.pos.distanceTo(p.pos) - t.bias; if (d < bd) { bd = d; best = { kind: t.o.kind, o: t.o }; } }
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
    const reach = (a.kind === 'shadow' ? 2.6 : a.kind === 'jelly' ? 0.4 + a.o.R * 0.9 : a.kind === 'pack' || a.kind === 'house' ? 1.1 : 0.6) + p.radius * 0.6;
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
        if (st && !dead) { o.stun = Math.max(o.stun || 0, st); this.effects.burst(o.pos, L.iceBite && !L.stun ? '#d8f8ff' : '#6ad8ff', 14, 3, 0.3); }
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

  // Тени: патрулируют открытую воду, в риф и лес не заплывают, охотятся на мелких
  updateShadows(dt) {
    const p = this.p;
    this.threat = null;
    for (const sh of this.shadows) {
      sh.cd = Math.max(0, sh.cd - dt);
      sh.flee = Math.max(0, (sh.flee || 0) - dt);
      sh.stun = Math.max(0, (sh.stun || 0) - dt);
      if (this.L.whip && p.whipT > 0 && this.whipHit && !this.whipHit.has(sh) && sh.pos.distanceTo(p.pos) < 3.5) {
        this.whipHit.add(sh); sh.hp -= 10; sh.f.state.hurt = 1; sh.flee = 2;
        this.effects.burst(sh.pos, '#ffffff', 12, 3, 0.3);
      }
      if (sh.stun > 0) { sh.f.update(dt, 0, 0); continue; }
      const zoneP = seaZoneAt(p.pos.x, p.pos.z);
      const safe = zoneP === 'reef' || zoneP === 'kelp' || zoneP === 'shallows';
      const dP = sh.pos.distanceTo(p.pos);
      const was = sh.chasing;
      const deep = this.L.deepvoice && (zoneP === 'abyss' || zoneP === 'bones');
      sh.chasing = !p.dead && !this.cine && !safe && !deep && (p.size < 3 || sh.angry > 0) && dP < 26 * this.L.hidden && sh.flee <= 0;
      if (sh.chasing && !was && this.L.keen) { this.hud.toast('Стая кричит: Тень!', 1.8); this.audio.tone?.(880, 0.2, 'square', 0.04, 0.7); }
      sh.angry = Math.max(0, (sh.angry || 0) - dt);
      let target;
      if (sh.flee > 0) target = sh.pos.clone().add(sh.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(10));
      else if (sh.chasing) target = this.preyPos();
      else {
        if (sh.pos.distanceTo(sh.wander) < 6 || this.rng.chance(dt * 0.05)) {
          for (let i = 0; i < 10; i++) { const a = this.rng.float(0, 6.28), r = this.rng.float(40, 190); const x = Math.cos(a) * r, z = Math.sin(a) * r; const zn = seaZoneAt(x, z); if (zn === 'open' || zn === 'abyss' || zn === 'bones') { sh.wander.set(x, 0, z); break; } }
        }
        target = sh.wander;
      }
      const want = Math.atan2(target.x - sh.pos.x, target.z - sh.pos.z);
      let dd = want - sh.heading;
      while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      sh.heading += Math.max(-dt * 2, Math.min(dt * 2, dd));
      const sp = sh.chasing ? 7.4 : sh.flee > 0 ? 8 : 3.2;
      sh.vel.set(Math.sin(sh.heading) * sp, 0, Math.cos(sh.heading) * sp);
      sh.pos.addScaledVector(sh.vel, dt);
      // не заходит в укрытия
      const zn = seaZoneAt(sh.pos.x, sh.pos.z);
      if (zn === 'reef' || zn === 'kelp' || zn === 'shallows') { sh.pos.addScaledVector(sh.vel, -dt * 1.5); sh.wander.set(0, 0, -60); sh.chasing = false; }
      sh.pos.y += (this.world.heightAt(sh.pos.x, sh.pos.z) + 7 - sh.pos.y) * Math.min(1, dt);
      sh.f.object.position.copy(sh.pos);
      sh.f.object.rotation.y = sh.heading;
      sh.f.update(dt, sp / 6, dd);
      if (sh.chasing) {
        if (!this.threat || dP < this.threat.dist) this.threat = { x: sh.pos.x, z: sh.pos.z, dist: dP, level: 0.5 };
        if (dP < 2.4 + p.radius && sh.cd <= 0) {
          sh.cd = 1.6; sh.f.state.bite = 1;
          if (this.decoy && this.decoy.pos.distanceTo(sh.pos) < 4) { this.decoy.t = 0; sh.flee = 2; continue; }
          this.hurt(12 * this.L.armor, 'Тень', sh);
          this.effects.burst(p.pos, '#ff6a5a', 14, 3, 0.35);
          sh.flee = this.L.acid || this.L.venom ? 4 : 1.2;
          if (this.L.thorns) { sh.hp -= this.L.thorns; sh.f.state.hurt = 1; this.effects.burst(sh.pos, '#e8d0a0', 8, 2, 0.3); }
        }
      }
    }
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
    dots.push(...this.life.dots(see), ...this.houses.dots(see));
    const marks = this.brood.marks();
    if (!this.lineage.era2.k07) marks.push({ x: this.houses.tzarraSpot.x, z: this.houses.tzarraSpot.z, type: 'star', c: '#4fe08a' });
    return { R: SEA.radius, zones, player: p.pos, heading: p.heading, dots, marks, threat: this.threat };
  }

  stop() { this.active = false; }
}
