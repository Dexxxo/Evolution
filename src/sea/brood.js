import * as THREE from 'three';
import { seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Эпоха II: кладка икры и мальки. Рыба копит Запас, прячет икру в рифе или водорослях;
// через минуту вылупляются 3–5 мальков с чертами. Мальки живут у кладки, кормятся в своём
// ареале (~20 м), растут по стадиям: малёк → подросток → молодая рыба. При угрозе мальки
// сбиваются в клубок, а подростки бросаются на мелких врагов. Своры охотятся на кладки.
// После смерти игрок выбирает наследника; стадия решает, с какого размера он начнёт.

export const STAGES = [
  { name: 'Малёк',        scale: 0.36, hp: 3,  bite: 0, speed: 3.6, need: 5 },
  { name: 'Подросток',    scale: 0.56, hp: 10, bite: 3, speed: 5.2, need: 14 },
  { name: 'Молодая рыба', scale: 0.78, hp: 18, bite: 5, speed: 6.4, need: Infinity },
];
const AREA = 20;          // ареал мальков вокруг кладки
const MAXF = 4;           // сколько потомков плывёт с родителем
const FEED_N = 16;        // мелкий корм у дна (коловратки) на кладку

function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return n + ' ' + (a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many);
}

export const SEA_TRAITS = [
  { id: 'fast',   w: 3, name: 'Быстрая',          desc: 'Плавает на 10% быстрее', fx: { speed: 1.1 } },
  { id: 'tough',  w: 3, name: 'Крепкая',          desc: 'Оболочка +12', fx: { shell: 12 } },
  { id: 'sharp',  w: 3, name: 'Острозубая',       desc: 'Укус +3', fx: { bite: 3 } },
  { id: 'long',   w: 2, name: 'Долгожительница',  desc: 'Живёт на 20% дольше', fx: { life: 1.2 } },
  { id: 'calm',   w: 2, name: 'Неторопливая',     desc: 'Голод на 20% медленнее', fx: { hunger: 0.8 } },
  { id: 'keen',   w: 2, name: 'Чуткая',           desc: 'Хищники видны на карте дальше', fx: { sight: 1.5 } },
  { id: 'fertile',w: 2, name: 'Плодовитая',       desc: 'Запас для икры копится быстрее', fx: { reserve: 1.35 } },
  { id: 'none',   w: 3, name: 'Без особых черт',  desc: '', fx: {} },
  { id: 'golden', w: 0.6, name: 'Золотая',        desc: 'Редкая: быстрее, крепче и зубастее', fx: { speed: 1.06, shell: 8, bite: 2, golden: true } },
];

function rollTrait(rng) {
  const sum = SEA_TRAITS.reduce((s, t) => s + t.w, 0);
  let r = rng.float(0, sum);
  for (const t of SEA_TRAITS) { r -= t.w; if (r <= 0) return t.id === 'none' ? null : t; }
  return null;
}
export const traitById = (id) => SEA_TRAITS.find((t) => t.id === id) || null;

const GOLD = { top: '#a8782a', belly: '#fff0c0', stripe: '#ffe08a', fin: '#e8b850' };

// ---------- икра ----------
const eggGeo = new THREE.SphereGeometry(0.2, 16, 12);
const dotGeo = new THREE.SphereGeometry(0.055, 8, 6);
const eggMat = new THREE.MeshPhysicalMaterial({ color: '#ffb27a', emissive: '#ff7a30', emissiveIntensity: 0.9, transparent: true, opacity: 0.85, roughness: 0.15, clearcoat: 1, depthWrite: false });
const dotMat = new THREE.MeshBasicMaterial({ color: '#2a0e08' });
const feedGeo = new THREE.IcosahedronGeometry(0.07, 0);
const feedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8ffd8').multiplyScalar(1.3) });

export function buildEggs(rng, n) {
  const eggs = new THREE.InstancedMesh(eggGeo, eggMat, n);
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, n);
  const d = new THREE.Object3D();
  const list = [];
  for (let i = 0; i < n; i++) {
    // горка икры: плотнее в центре, выше к середине
    const a = rng.float(0, 6.28), r = Math.sqrt(rng.float(0, 1)) * 0.95;
    const p = new THREE.Vector3(Math.cos(a) * r, 0.18 + (0.95 - r) * 0.55 * rng.float(0.4, 1), Math.sin(a) * r);
    list.push({ p, ph: rng.float(0, 6), dot: new THREE.Vector3(rng.float(-0.06, 0.06), 0.05, 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rng.float(0, 6.28)) });
  }
  const g = new THREE.Group();
  // мягкое свечение вокруг кладки — её видно издалека
  const glow = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Color('#ff9a50') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; varying vec2 vU; void main(){ float d = length(vU - 0.5) * 2.0; gl_FragColor = vec4(uC * pow(max(0.0, 1.0 - d), 2.0) * 0.55, 1.0); }',
  }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06;
  g.add(glow, eggs, dots);
  const set = (t, k, shown) => {
    list.forEach((e, i) => {
      const s = i < shown ? 1 + Math.sin(t * (3 + k * 10) + e.ph) * (0.04 + k * 0.08) : 0.0001;
      d.position.copy(e.p); d.scale.setScalar(s); d.rotation.set(0, 0, 0); d.updateMatrix(); eggs.setMatrixAt(i, d.matrix);
      d.position.copy(e.p).add(e.dot); d.updateMatrix(); dots.setMatrixAt(i, d.matrix);
    });
    eggs.instanceMatrix.needsUpdate = true; dots.instanceMatrix.needsUpdate = true;
  };
  return { g, set, n };
}

export class Brood {
  constructor(game, lines) {
    this.g = game;
    this.lines = lines;
    this.clutches = [];
    this.raidCd = 40;
    this.callT = 0;
    // строка «Род» — кнопка: позвать потомков с собой или оставить у кладки
    const el = document.getElementById('kinLine');
    if (el) el.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); this.toggleStay(); };
  }

  get stay() { return !!this.g.lineage.era2?.kinStay; }
  followers() {
    const out = [];
    for (const c of this.clutches) if (c.hatched) for (const m of c.fry) if (m.alive && m.follow) out.push(m);
    return out;
  }
  toggleStay() {
    const g = this.g, e = g.lineage.era2;
    if (!this.clutches.some((c) => c.hatched && c.fry.some((m) => m.alive && m.stage >= 1))) { g.hud.toast(this.lines.noKin, 2.4); return; }
    e.kinStay = !e.kinStay;
    if (e.kinStay) for (const m of this.followers()) m.follow = false;
    else this.callT = g.world.time + 4; // зов: ближние потомки сразу плывут к родителю
    g.hud.toast(e.kinStay ? this.lines.stayOn : this.lines.stayOff, 2.4);
    g.audio.tone?.(e.kinStay ? 392 : 523, 0.25, 'triangle', 0.035, 1.2);
    g.effects.ring(g.p.pos, '#ffd8a8', 14, 2.5, 0.4);
    this.kinShown = '';
  }

  // рана потомку: от своры, Тени или охотников
  hurtKin(m, dmg, by) {
    const g = this.g;
    if (!m.alive) return;
    m.hp -= dmg; m.hurt = 0.6;
    g.effects.burst(m.pos, '#ff9a8a', 6, 1.4, 0.3);
    g.fauna?.bleed?.(m.pos, 0.4);
    if (m.f.wound && dmg < 50) m.f.wound(m.pos.clone().add(new THREE.Vector3(1, 0, 0)), 0.6);
    if (m.hp > 0) return;
    m.alive = false; m.f.object.visible = false;
    const c = this.clutches.find((x) => x.fry.includes(m));
    const t = m.follow ? (m.stage === 2 ? this.lines.kinDownYoung : this.lines.kinDownJuv) : (m.stage === 0 ? this.lines.eatenFry : this.lines.eatenJuv);
    if (m.follow || g.p.pos.distanceTo(m.pos) < 60) g.hud.toast(t, 2.4);
    g.news(t + (by ? ` (${by})` : ''));
    m.follow = false;
    if (c && !this.alive(c)) this.removeClutch(c);
  }

  // родитель ест рядом с кладкой — мальки подъедают крошки
  onParentEat(food) {
    const g = this.g, p = g.p;
    for (const c of this.clutches) {
      if (!c.hatched || p.pos.distanceTo(c.pos) > AREA + 3) continue;
      let fed = 0;
      for (const m of c.fry) {
        if (!m.alive || m.follow || m.stage >= 2 || m.pos.distanceTo(p.pos) > 14) continue;
        m.food += food.sat >= 9 ? 1 : 0.5; m.hunger = Math.max(0, m.hunger - 0.3); fed++;
        g.effects.burst(m.pos, '#d8ffd0', 3, 0.8, 0.2);
        if (m.food >= STAGES[m.stage].need) this.growUp(c, m);
      }
      if (fed && !g.lineage.era2.saidFeedShare) { g.lineage.era2.saidFeedShare = true; g.hud.showHint(this.lines.feedShare, 7); }
    }
  }

  // keep — выбранный наследник: его братья и сёстры остаются жить у кладки
  reset(keep) {
    if (keep && keep.c && this.clutches.includes(keep.c)) {
      const c = keep.c;
      if (keep.m) { keep.m.alive = false; keep.m.f.object.visible = false; }
      else if (c.count > 0) { c.count--; c.traits.splice(keep.i ?? 0, 1); }
      for (const x of [...this.clutches]) if (!this.alive(x)) this.removeClutch(x);
    } else {
      for (const c of this.clutches) this.dispose(c);
      this.clutches = [];
    }
    this.raidCd = 40;
    this.kinShown = '';
  }

  dispose(c) {
    this.g.world.scene.remove(c.root);
    if (c.feedMesh) this.g.world.scene.remove(c.feedMesh);
    for (const f of c.fry) f.f.dispose();
  }

  // кнопка «Икра»
  lay() {
    const g = this.g, p = g.p, L = this.lines;
    if (p.dead) return;
    if (p.reserve < p.divideCost) return;
    if (p.size < 2) { g.hud.toast(L.young, 2.2); return; }
    const zn = seaZoneAt(p.pos.x, p.pos.z);
    if (zn !== 'reef' && zn !== 'kelp') { g.hud.toast(L.notHere, 2.6); return; }
    p.reserve = 0;
    p.satiety = Math.max(5, p.satiety - 15);
    this.layAt(p.pos, false);
  }

  // кладка в точке: обычная (кнопка «Икра») или в теле жертвы (Яйцеклад угря)
  layAt(at, inVictim, quiet) {
    const g = this.g, p = g.p, L = this.lines;
    if (this.clutches.length >= 3 && !quiet) this.removeClutch(this.clutches[0]);
    if (!quiet) { g.stats.clutches++; g.news(inVictim ? 'Отложила икру в тело жертвы' : 'Отложила икру'); }
    const n = 3 + Math.floor(g.rng.float(0, 2.99)) + (p.size >= 3 ? 1 : 0) + (g.L.extraFry || 0);
    const pos = new THREE.Vector3(at.x, g.world.heightAt(at.x, at.z), at.z);
    const eggs = buildEggs(g.rng, 26);
    const root = new THREE.Group();
    root.position.copy(pos);
    root.add(eggs.g);
    g.world.scene.add(root);
    const c = { pos, root, eggs, count: n, traits: Array.from({ length: n }, () => rollTrait(g.rng)), n0: n, t: 55, T: 55, fry: [], hatched: false, eatT: 2.5, id: Math.random() };
    this.clutches.push(c);
    if (quiet) return;
    g.effects.burst(pos.clone().setY(pos.y + 0.5), '#ffc890', 24, 2.5, 0.5);
    g.effects.ring(pos.clone().setY(pos.y + 0.2), '#ffd8a0', 30, 3, 0.6);
    g.audio.grow?.();
    g.hud.showHint(inVictim ? 'Яйцеклад: икра отложена в тело жертвы' : L.laid, 6);
    this.raidCd = Math.max(this.raidCd, 30);
  }

  // ---------- сохранение: кладки и мальки переживают перезаход ----------
  serialize() {
    const r = (v) => +v.toFixed(2);
    return this.clutches.map((c) => ({
      x: r(c.pos.x), z: r(c.pos.z), t: r(c.t), n: c.count, tr: c.traits.map((t) => t?.id || null), h: c.hatched,
      fry: c.hatched ? c.fry.filter((m) => m.alive).map((m) => ({ x: r(m.pos.x), z: r(m.pos.z), s: m.stage, f: r(m.food), hp: r(m.hp), tr: m.trait?.id || null, i: m.i, fl: m.follow ? 1 : 0 })) : [],
    }));
  }
  restore(list) {
    const g = this.g;
    for (const d of list || []) {
      this.layAt({ x: d.x, z: d.z }, false, true);
      const c = this.clutches[this.clutches.length - 1];
      c.t = d.t; c.count = d.n; c.traits = d.tr.map((id) => traitById(id));
      if (!d.h) continue;
      // вылупившиеся: восстанавливаем каждого малька с его стадией и едой
      c.count = d.fry.length; c.traits = d.fry.map((m) => traitById(m.tr));
      this.hatch(c, true);
      c.fry.forEach((m, k) => {
        const s = d.fry[k];
        m.pos.set(s.x, g.world.heightAt(s.x, s.z) + 1.2, s.z); m.wander.copy(m.pos);
        m.stage = s.s; m.food = s.f; m.hp = s.hp; m.i = s.i ?? k; m.follow = !!s.fl && m.stage >= 1;
        m.f.setScale(STAGES[m.stage].scale);
      });
      if (!c.fry.length) this.removeClutch(c);
    }
  }

  removeClutch(c) {
    this.dispose(c);
    this.clutches = this.clutches.filter((x) => x !== c);
    for (const pk of this.g.life.packs) if (pk.raid === c) { pk.raid = null; pk.mode = 'roam'; }
  }

  hatch(c, quiet) {
    const g = this.g, L = g.lineage;
    c.hatched = true;
    c.eggs.g.visible = false;
    g.effects.burst(c.pos.clone().setY(c.pos.y + 0.4), '#fff0d0', 30, 2.5, 0.6);
    for (let i = 0; i < c.count; i++) {
      const tr = c.traits[i];
      const f = new FishBody(g.form, { features: [...L.mutations, ...(L.seaMuts || [])], ...(tr?.fx.golden ? GOLD : {}) });
      f.setScale(STAGES[0].scale);
      g.world.scene.add(f.object);
      const a = g.rng.float(0, 6.28);
      const pos = c.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6));
      c.fry.push({ f, pos, heading: a, trait: tr, alive: true, wander: pos.clone(), ph: g.rng.float(0, 6), i,
        stage: 0, food: 0, hunger: g.rng.float(0.2, 0.5), hp: STAGES[0].hp, tgt: null, tgtT: 0, biteCd: 0, mode: 'home', hurt: 0 });
    }
    this.buildFeed(c);
    if (quiet) return;
    if (g.p.pos.distanceTo(c.pos) < 40) g.hud.toast(this.lines.hatched, 2.2);
    if (!g.lineage.era2.saidFry) {
      g.lineage.era2.saidFry = true;
      g.hud.showHint(this.lines.fryHint, 9);
    }
  }

  // мелкий корм у дна вокруг кладки — им кормятся только мальки
  buildFeed(c) {
    const g = this.g;
    c.feed = [];
    for (let i = 0; i < FEED_N; i++) {
      const a = g.rng.float(0, 6.28), r = g.rng.float(3, AREA - 3);
      const x = c.pos.x + Math.cos(a) * r, z = c.pos.z + Math.sin(a) * r;
      c.feed.push({ p: new THREE.Vector3(x, g.world.heightAt(x, z) + g.rng.float(0.6, 1.6), z), alive: true, t: 0, ph: g.rng.float(0, 6) });
    }
    c.feedMesh = new THREE.InstancedMesh(feedGeo, feedMat, FEED_N * 4);
    c.feedMesh.frustumCulled = false;
    g.world.scene.add(c.feedMesh);
  }

  updateFeed(c, dt, t) {
    const d = new THREE.Object3D();
    c.feed.forEach((f, i) => {
      if (!f.alive) { f.t -= dt; if (f.t <= 0) f.alive = true; }
      for (let k = 0; k < 4; k++) {
        d.position.set(f.p.x + Math.sin(t * 0.8 + f.ph + k * 1.7) * 0.35, f.p.y + Math.sin(t * 1.1 + k + f.ph) * 0.2, f.p.z + Math.cos(t * 0.7 + f.ph + k * 2.1) * 0.35);
        d.scale.setScalar(f.alive ? 1 : 0.0001);
        d.updateMatrix();
        c.feedMesh.setMatrixAt(i * 4 + k, d.matrix);
      }
    });
    c.feedMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- кадр ----------
  update(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    for (const c of [...this.clutches]) {
      if (!c.hatched) {
        c.t -= dt * (g.sites?.hatchK(c.pos) || 1);
        const k = 1 - c.t / c.T;
        c.eggs.set(t, k, Math.ceil(26 * c.count / c.n0));
        if (c.t <= 0) this.hatch(c);
      } else { this.updateFeed(c, dt, t); this.updateFry(c, dt, t); }
    }
    this.updateRaids(dt);
    this.updateKinLine(dt);
  }

  // строка рода под полосками: сколько икры, мальков и подростков ждёт у кладок
  updateKinLine(dt) {
    this.kinT = (this.kinT || 0) - dt;
    if (this.kinT > 0) return;
    this.kinT = 0.5;
    const n = [0, 0, 0]; let eggs = 0;
    for (const c of this.clutches) {
      if (!c.hatched) eggs += c.count;
      else for (const m of c.fry) if (m.alive) n[m.stage]++;
    }
    const parts = [];
    if (eggs) parts.push(plural(eggs, 'икринка', 'икринки', 'икринок'));
    if (n[0]) parts.push(plural(n[0], 'малёк', 'малька', 'мальков'));
    if (n[1]) parts.push(plural(n[1], 'подросток', 'подростка', 'подростков'));
    if (n[2]) parts.push(plural(n[2], 'молодая рыба', 'молодые рыбы', 'молодых рыб'));
    const nf = this.followers().length;
    const older = this.clutches.some((c) => c.hatched && c.fry.some((m) => m.alive && m.stage >= 1));
    const tail = nf ? ` · с тобой ${nf} ▸` : older ? (this.stay ? ' · ждут у кладки ▸' : ' · позвать ▸') : '';
    const txt = parts.length ? 'Род: ' + parts.join(', ') + tail : '';
    const raided = this.g.life.packs.some((pk) => pk.raid && this.clutches.includes(pk.raid));
    const key = txt + raided;
    if (key === this.kinShown) return;
    this.kinShown = key;
    const el = document.getElementById('kinLine');
    if (!el) return;
    el.textContent = txt;
    el.classList.toggle('hidden', !txt);
    el.classList.toggle('alarm', raided);
  }

  // поиск еды в ареале: мальки — корм у дна и планктон; подростки и молодые — ещё и мелкая рыба
  findFood(c, m) {
    const g = this.g;
    let best = null, bd = 12;
    const near = (q) => Math.hypot(q.x - c.pos.x, q.z - c.pos.z) < AREA;
    for (const f of c.feed) if (f.alive) { const d = f.p.distanceTo(m.pos); if (d < bd) { bd = d; best = { kind: 'feed', o: f, pos: f.p }; } }
    for (const f of g.plankton) {
      if (!f.alive || Math.abs(f.c.x - m.pos.x) > bd || Math.abs(f.c.z - m.pos.z) > bd) continue;
      const q = f.c.clone().add(f.off);
      if (!near(q)) continue;
      const d = q.distanceTo(m.pos); if (d < bd) { bd = d; best = { kind: 'plankton', o: f, pos: q }; }
    }
    if (m.stage >= 1) for (const s of g.schools) {
      if (Math.hypot(s.c.x - c.pos.x, s.c.z - c.pos.z) > AREA + 6) continue;
      for (const f of s.fish) if (f.alive && near(f.pos)) { const d = f.pos.distanceTo(m.pos) * 0.7; if (d < bd) { bd = d; best = { kind: 'fish', o: f, pos: f.pos, s }; } }
    }
    return best;
  }

  eatFood(c, m, tg) {
    const g = this.g;
    if (tg.kind === 'feed') { tg.o.alive = false; tg.o.t = 22; m.food += 1; m.hunger = Math.max(0, m.hunger - 0.35); }
    else if (tg.kind === 'plankton') { tg.o.alive = false; tg.o.t = 25; m.food += 1.2; m.hunger = Math.max(0, m.hunger - 0.45); }
    else { tg.o.alive = false; tg.o.t = 30; tg.s.flee = 1.2; m.food += 3; m.hunger = 0; m.f.state.bite = 1; }
    g.effects.burst(tg.pos, '#d8ffd0', 3, 1, 0.2);
    const st = STAGES[m.stage];
    if (m.food >= st.need) this.growUp(c, m);
  }

  growUp(c, m) {
    const g = this.g;
    m.stage++; m.food = 0;
    const st = STAGES[m.stage];
    m.hp = st.hp;
    m.f.setScale(st.scale);
    g.effects.ring(m.pos, '#ffd88a', 16, 2, 0.4);
    if (g.p.pos.distanceTo(m.pos) < 30) {
      g.hud.toast(m.stage === 1 ? this.lines.grewJuv : this.lines.grewYoung, 2.4);
      g.audio.grow?.();
    }
    g.news(m.stage === 1 ? 'Малёк подрос до подростка' : 'Подросток стал молодой рыбой');
    if (m.stage === 1 && !g.lineage.era2.saidJuv) { g.lineage.era2.saidJuv = true; g.hud.showHint(this.lines.juvHint, 8); }
  }

  updateFry(c, dt, t) {
    const g = this.g;
    const alive = c.fry.filter((m) => m.alive);
    // центр рода: туда сбиваются мальки при опасности
    if (alive.length) { c.focus ||= new THREE.Vector3(); c.focus.set(0, 0, 0); for (const m of alive) c.focus.add(m.pos); c.focus.multiplyScalar(1 / alive.length); }
    // угрозы рядом с кладкой: члены свор и Тени
    const enemies = [];
    for (const pk of g.life.packs) for (const e of pk.members) if (e.alive && Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) < AREA + 10) enemies.push(e);
    // налётчики Домов тоже враги
    for (const e of g.houses.members) if (e.alive && e.raid?.c === c && Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) < AREA + 10) enemies.push(e);
    const shadows = g.shadows.filter((sh) => sh.alive !== false && Math.hypot(sh.pos.x - c.pos.x, sh.pos.z - c.pos.z) < AREA + 16);
    // защитники: подростки и молодые, а также родитель рядом
    const guards = alive.filter((m) => m.stage >= 1);
    const ball = new THREE.Vector3().copy(c.pos);
    if (guards.length) { ball.set(0, 0, 0); for (const m of guards) ball.add(m.pos); ball.multiplyScalar(1 / guards.length); ball.lerp(c.pos, 0.5); }
    const p = g.p, hasFry = alive.some((m) => m.stage === 0);
    let nF = this.followers().length;
    for (const m of alive) {
      const st = STAGES[m.stage];
      // молодые рыбы (и подростки, когда мальков уже нет) плывут с родителем
      if (m.follow && (this.stay || (m.stage === 1 && p.pos.distanceTo(c.pos) > 90 && !p.dead))) {
        m.follow = false; nF--;
        if (!this.stay && !c.saidTeensBack) { c.saidTeensBack = true; g.hud.toast(this.lines.teensBack, 2.6); }
      }
      if (!m.follow && m.stage >= 1 && !this.stay && !p.dead && !g.cine && nF < MAXF && (m.stage === 2 || !hasFry)) {
        const dP = m.pos.distanceTo(p.pos);
        if (dP < 10 || (this.callT > t && dP < 70)) {
          m.follow = true; nF++;
          g.effects.ring(m.pos, '#ffd88a', 10, 1.6, 0.4);
          g.hud.toast(m.stage === 2 ? this.lines.followYoung : this.lines.followJuv, 2.4);
          if (!g.lineage.era2.saidFollow) { g.lineage.era2.saidFollow = true; setTimeout(() => g.hud.showHint(this.lines.followHint, 9), 2500); }
        }
      }
      if (m.follow) { this.updateFollower(c, m, dt, t); continue; }
      m.hunger = Math.min(1.2, m.hunger + dt / 18);
      m.biteCd -= dt; m.tgtT -= dt; m.hurt = Math.max(0, m.hurt - dt);
      let target = null, sp = 1.4, ty = 1.1;
      let foe = null, fd = 1e9;
      for (const e of enemies) { const d = e.pos.distanceTo(m.pos); if (d < fd) { fd = d; foe = e; } }
      let shadow = null;
      for (const sh of shadows) if (sh.pos.distanceTo(m.pos) < 16) shadow = sh;
      if (shadow) {
        // от Тени прячутся все: к самому дну у кладки
        m.mode = 'hide';
        target = c.pos.clone().add(new THREE.Vector3(Math.cos(m.i * 2.4) * 1.2, 0, Math.sin(m.i * 2.4) * 1.2));
        sp = st.speed * 1.3; ty = 0.5;
      } else if (foe && fd < 10) {
        const foeHome = Math.hypot(foe.pos.x - c.pos.x, foe.pos.z - c.pos.z) < AREA + 2;
        if (m.stage >= 1 && foeHome && !((foe.leader || foe.kind === 'house') && m.stage === 1 && guards.length < 3)) {
          // подростки защищают младших: бросаются на врага и кусают
          m.mode = 'defend';
          target = foe.pos; sp = st.speed * 1.25; ty = foe.pos.y - g.world.heightAt(m.pos.x, m.pos.z);
          if (fd < 1.5 && m.biteCd <= 0) {
            m.biteCd = 1.1; m.f.state.bite = 1;
            if (foe.kind === 'house') {
              // налётчик Дома: искусанный подростками — уходит
              g.houses.damage(foe, st.bite, 'ally');
              if (foe.raid) foe.raid.hits = (foe.raid.hits || 0) + 1;
              g.effects.burst(foe.pos, '#ffb0a0', 5, 1.4, 0.25);
              if (!c.saidDefend && g.p.pos.distanceTo(m.pos) < 30) { c.saidDefend = true; g.hud.toast(this.lines.defend, 2.4); }
            } else {
            g.life.damage(foe, st.bite, true);
            foe.pack.fryHit = (foe.pack.fryHit || 0) + 1;
            // дружный отпор: свора, которую искусали подростки, отступает
            if (foe.pack.fryHit >= 5 && foe.pack.flee <= 0) {
              foe.pack.fryHit = 0; foe.pack.flee = 8; foe.pack.raid = null;
              if (g.p.pos.distanceTo(c.pos) < 50) g.hud.toast(this.lines.drove, 2.6);
              g.news(this.lines.drove);
            }
            g.effects.burst(foe.pos, '#ffb0a0', 5, 1.4, 0.25);
            if (!c.saidDefend && g.p.pos.distanceTo(m.pos) < 30) { c.saidDefend = true; g.hud.toast(this.lines.defend, 2.4); }
            }
          }
        } else {
          // мальки сбиваются в тесный клубок за спинами старших
          m.mode = 'ball';
          const a = m.i * 2.4 + t * 1.6;
          target = ball.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9));
          sp = st.speed * 1.35; ty = 0.9;
        }
      } else if (m.hunger > 0.25) {
        // охота в ареале
        m.mode = 'forage';
        const tg = m.tgt;
        if (!tg || !tg.o.alive || m.tgtT <= 0) { m.tgt = this.findFood(c, m); m.tgtT = 2 + g.rng.float(0, 1.5); }
        if (m.tgt) {
          target = m.tgt.pos; sp = st.speed; ty = m.tgt.pos.y - g.world.heightAt(m.pos.x, m.pos.z);
          if (m.tgt.pos.distanceTo(m.pos) < 0.5 + st.scale * 0.8) { this.eatFood(c, m, m.tgt); m.tgt = null; }
        } else {
          // ничего рядом — щиплют со дна, медленно
          m.food += dt * 0.03; m.hunger = Math.max(0, m.hunger - dt * 0.02);
          if (m.food >= st.need) this.growUp(c, m);
        }
      } else if (!p.dead && !g.cine && p.pos.distanceTo(m.pos) < 12 && p.pos.distanceTo(c.pos) < AREA + 2) {
        // родитель рядом — малыши подплывают и кружат вокруг
        m.mode = 'greet';
        const a = m.i * 2.1 + t * (1.2 + m.stage * 0.3);
        const r = 1.4 + p.radius + m.stage * 0.7;
        target = new THREE.Vector3(p.pos.x + Math.cos(a) * r, 0, p.pos.z + Math.sin(a) * r);
        sp = st.speed * 1.1; ty = p.pos.y - g.world.heightAt(m.pos.x, m.pos.z);
      } else m.mode = 'home';
      if (!target) {
        if (m.pos.distanceTo(m.wander) < 0.5 || g.rng.chance(dt * 0.4)) {
          const a = g.rng.float(0, 6.28), r = g.rng.float(0.5, 4 + m.stage * 2);
          m.wander.set(c.pos.x + Math.cos(a) * r, 0, c.pos.z + Math.sin(a) * r);
        }
        target = m.wander;
      }
      const want = Math.atan2(target.x - m.pos.x, target.z - m.pos.z);
      let dd = want - m.heading;
      while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      m.heading += Math.max(-dt * 6, Math.min(dt * 6, dd));
      const flat = Math.hypot(target.x - m.pos.x, target.z - m.pos.z);
      const v = Math.min(sp, flat * 3 + 0.4);
      m.pos.x += Math.sin(m.heading) * v * dt; m.pos.z += Math.cos(m.heading) * v * dt;
      // за пределы ареала не уплывают
      const off = new THREE.Vector3(m.pos.x - c.pos.x, 0, m.pos.z - c.pos.z);
      if (off.length() > AREA + 1) { off.setLength(AREA + 1); m.pos.x = c.pos.x + off.x; m.pos.z = c.pos.z + off.z; }
      const floor = g.world.heightAt(m.pos.x, m.pos.z);
      const hy = Math.max(0.4, Math.min(5, ty));
      m.pos.y += (floor + hy + Math.sin(t * 1.3 + m.ph) * 0.2 - m.pos.y) * Math.min(1, dt * 3);
      m.f.object.position.copy(m.pos);
      m.f.object.rotation.y = m.heading;
      if (m.hurt > 0) m.f.state.hurt = m.hurt;
      m.f.update(dt, v / 3, Math.max(-1, Math.min(1, dd)));
    }
  }

  // ---------- потомок плывёт с родителем ----------
  kinFoe(m) {
    const g = this.g, p = g.p;
    let best = null, bd = 1e9;
    const take = (kind, o, d) => { if (d < bd) { bd = d; best = { kind, o }; } };
    for (const pk of g.life.packs) {
      if (pk.mode === 'flee') continue;
      for (const e of pk.members) {
        if (!e.alive) continue;
        const d = e.pos.distanceTo(m.pos);
        if (d > 18) continue;
        if (e.foe?.o === m) take('pack', e, d * 0.5);                                   // кто укусил меня
        else if (pk.mode === 'hunt' && e.pos.distanceTo(p.pos) < 9) take('pack', e, d);  // кто нападает на родителя
      }
    }
    if (best) return best;
    const a = g.atk;
    if (a && a.o?.alive !== false && a.o.pos.distanceTo(m.pos) < 16) {
      if (a.kind === 'pack') return a;
      if (a.kind === 'house' && g.houses.hostile(a.o)) return { kind: 'house', o: a.o };
      if (a.kind === 'shadow' && m.stage === 2 && g.predators.vulnerable(a.o)) return { kind: 'shadow', o: a.o };
    }
    for (const h of g.houses.members) if (h.alive && h.chase && h.pos.distanceTo(p.pos) < 10 && h.pos.distanceTo(m.pos) < 16) return { kind: 'house', o: h };
    return null;
  }

  updateFollower(c, m, dt, t) {
    const g = this.g, p = g.p, st = STAGES[m.stage];
    m.hunger = Math.min(1.2, m.hunger + dt / 30);
    m.biteCd -= dt; m.hurt = Math.max(0, m.hurt - dt);
    const dP = m.pos.distanceTo(p.pos);
    let target, sp = st.speed, ty = p.pos.y;
    const sh = g.shadows.find((x) => x.alive !== false && x.pos.distanceTo(m.pos) < 14 && !g.predators.vulnerable(x));
    const foe = sh || p.dead ? null : this.kinFoe(m);
    let fish = null;
    if (!sh && !foe && m.hunger > 0.6 && dP < 14) {
      let bd = 7;
      for (const s of g.schools) {
        if (Math.abs(s.c.x - m.pos.x) > 30 || Math.abs(s.c.z - m.pos.z) > 30) continue;
        for (const f of s.fish) if (f.alive) { const d = f.pos.distanceTo(m.pos); if (d < bd) { bd = d; fish = { f, s }; } }
      }
    }
    if (sh) {
      // от Тени — за спину родителя
      m.mode = 'hide';
      const away = new THREE.Vector3(p.pos.x - sh.pos.x, 0, p.pos.z - sh.pos.z).normalize().multiplyScalar(3 + p.radius);
      target = p.pos.clone().add(away); sp = st.speed * 1.6;
    } else if (foe) {
      m.mode = 'fight';
      const o = foe.o;
      target = o.pos; sp = st.speed * 1.4; ty = o.pos.y;
      if (o.pos.distanceTo(m.pos) < 3) m.f.state.bite = Math.max(m.f.state.bite, 0.6);
      const reach = (foe.kind === 'shadow' ? 3 : 1.1) + st.scale;
      if (m.biteCd <= 0 && o.pos.distanceTo(m.pos) < reach) {
        m.biteCd = 1; m.f.state.bite = 1;
        const dmg = st.bite + (m.trait?.fx.bite || 0);
        const dead = g.allyHit(foe.kind, o, dmg, m.pos);
        if (!dead && foe.kind === 'pack') o.foe = { kind: 'kin', o: m };
        if (!this.saidKinFight && dP < 30) { this.saidKinFight = true; g.hud.toast(this.lines.kinFight, 2.2); }
      }
    } else if (fish) {
      m.mode = 'forage';
      target = fish.f.pos; sp = st.speed * 1.2; ty = fish.f.pos.y;
      if (fish.f.pos.distanceTo(m.pos) < 0.6 + st.scale) {
        fish.f.alive = false; fish.f.t = 30; fish.s.flee = 1.2; m.f.state.bite = 1;
        m.food += 3; m.hunger = 0;
        g.effects.burst(fish.f.pos, '#ffe0c0', 5, 1.3, 0.25);
        if (m.food >= st.need) this.growUp(c, m);
      }
    } else {
      // строй за спиной родителя
      m.mode = 'follow';
      const list = this.followers(), k = list.indexOf(m), n = list.length;
      const h = p.heading || 0, a = h + Math.PI + (k - (n - 1) / 2) * 0.75;
      const r = 2.2 + p.radius + (k % 2) * 0.8;
      target = new THREE.Vector3(p.pos.x + Math.sin(a) * r, 0, p.pos.z + Math.cos(a) * r);
      ty = p.pos.y + Math.sin(t * 1.3 + m.ph) * 0.3;
      const far = Math.hypot(target.x - m.pos.x, target.z - m.pos.z);
      sp = far > 30 ? st.speed * 3 : far > 6 ? Math.max(st.speed * 1.6, p.vel.length() * 1.15) : Math.max(1.2, Math.min(st.speed * 1.2, p.vel.length() * 1.05 + far));
    }
    const want = Math.atan2(target.x - m.pos.x, target.z - m.pos.z);
    let dd = want - m.heading;
    while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
    m.heading += Math.max(-dt * 6, Math.min(dt * 6, dd));
    const flat = Math.hypot(target.x - m.pos.x, target.z - m.pos.z);
    const v = Math.min(sp, flat * 3 + 0.3);
    m.pos.x += Math.sin(m.heading) * v * dt; m.pos.z += Math.cos(m.heading) * v * dt;
    const floor = g.world.heightAt(m.pos.x, m.pos.z);
    m.pos.y += (Math.max(floor + 0.6, ty) - m.pos.y) * Math.min(1, dt * 3);
    m.f.object.position.copy(m.pos);
    m.f.object.rotation.y = m.heading;
    if (m.hurt > 0) m.f.state.hurt = m.hurt;
    m.f.update(dt, v / 3, Math.max(-1, Math.min(1, dd)));
  }

  // свора хватает мальков, до которых дотянулась; подростка — только ранит, молодую — лишь вожак
  packBites(c, dt) {
    const g = this.g, p = g.p;
    for (const pk of g.life.packs) {
      if (pk.mode === 'flee') continue;
      for (const e of pk.members) {
        if (!e.alive) continue;
        e.fryCd = (e.fryCd || 0) - dt;
        if (e.fryCd > 0 || Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) > AREA + 3) continue;
        for (const m of c.fry) {
          if (!m.alive || m.pos.distanceTo(e.pos) > 1.8) continue;
          if (m.stage === 2 && !e.leader) continue;
          e.fryCd = 2.8; e.f.state.bite = 1;
          // плотный клубок сбивает хищника с толку: часто хватает пустую воду
          if ((m.mode === 'ball' || m.mode === 'hide') && g.rng.chance(0.55)) { g.effects.burst(m.pos, '#cfe8ff', 4, 1.2, 0.2); break; }
          m.hp -= e.leader ? 9 : 6; m.hurt = 0.6;
          g.effects.burst(m.pos, '#ff9a8a', 6, 1.4, 0.3);
          g.fauna?.bleed?.(m.pos, 0.5);
          if (m.hp <= 0) {
            m.alive = false; m.f.object.visible = false;
            pk.hunger = Math.max(0, (pk.hunger || 0) - 0.2);
            // наевшись, свора уходит: хищник берёт пару мальков, а не всех
            pk.raidEaten = (pk.raidEaten || 0) + 1;
            if (pk.raidEaten >= 2) { pk.raidEaten = 0; pk.raid = null; pk.mode = 'roam'; pk.rest = 20; if (pk.c.distanceTo(p.pos) < 60) g.hud.toast(this.lines.packFed, 2.6); }
            const dP = p.pos.distanceTo(c.pos);
            if (dP < 60) g.hud.toast(m.stage === 0 ? this.lines.eatenFry : this.lines.eatenJuv, 2);
            g.news(m.stage === 0 ? this.lines.eatenFry : this.lines.eatenJuv);
          }
          break;
        }
      }
    }
    if (!this.alive(c)) this.removeClutch(c);
  }

  alive(c) { return c.hatched ? c.fry.filter((m) => m.alive).length : c.count; }

  // своры находят кладки, если рядом нет родителя
  updateRaids(dt) {
    const g = this.g, p = g.p;
    this.raidCd -= dt;
    if (this.raidCd <= 0 && this.clutches.length && !p.dead) {
      this.raidCd = g.rng.float(40, 70);
      const c = this.clutches.find((x) => p.pos.distanceTo(x.pos) > 28);
      if (c) {
        let best = null, bd = 160;
        for (const pk of g.life.packs) {
          if (pk.mode !== 'roam' || pk.members.filter((m) => m.alive).length < 2) continue;
          const d = pk.c.distanceTo(c.pos);
          if (d < bd) { bd = d; best = pk; }
        }
        if (best) { best.mode = 'raid'; best.raid = c; g.hud.toast(this.lines.raid, 3); g.audio.tone?.(98, 0.6, 'sawtooth', 0.04, 0.8); }
      }
    }
    for (const pk of g.life.packs) {
      if (pk.mode !== 'raid' || !pk.raid) continue;
      const c = pk.raid;
      if (c.fake) { this.nestRaid(pk, c, dt); continue; } // нерест: свора грабит кладку Дома
      const dC = p.pos.distanceTo(c.pos);
      if (!g.threat || dC < g.threat.dist) g.threat = { x: c.pos.x, z: c.pos.z, dist: dC, level: 0.5 };
      if (c.hatched) continue; // мальков своры хватают сами (packBites)
      const near = pk.members.some((m) => m.alive && Math.hypot(m.pos.x - c.pos.x, m.pos.z - c.pos.z) < 3.5);
      if (!near) continue;
      c.eatT -= dt;
      if (c.eatT > 0) continue;
      c.eatT = 2.5;
      if (!c.hatched) {
        c.count--; c.traits.pop();
        g.effects.burst(c.pos.clone().setY(c.pos.y + 0.4), '#ffb27a', 8, 1.5, 0.3);
        if (c.count <= 0) { g.hud.toast(this.lines.eatenEggs, 2.4); this.removeClutch(c); }
      }
    }
    for (const c of [...this.clutches]) if (c.hatched) this.packBites(c, dt);
  }

  // наследники для Чертога: выжившие мальки и невылупившаяся икра
  // свора у кладки Дома (событие «Нерест»)
  nestRaid(pk, c, dt) {
    const g = this.g;
    const n = g.houses.nests.find((x) => x.key === c.key);
    if (!n || !n.alive) { pk.raid = null; pk.mode = 'roam'; return; }
    if (!pk.members.some((m) => m.alive && Math.hypot(m.pos.x - n.pos.x, m.pos.z - n.pos.z) < 4)) return;
    c.eatT = (c.eatT ?? 3) - dt;
    if (c.eatT > 0) return;
    c.eatT = 3;
    n.count = Math.max(0, n.count - 2);
    g.effects.burst(n.pos.clone().setY(n.pos.y + 0.4), '#ffb27a', 8, 1.5, 0.3);
    if (n.count <= 0) {
      n.alive = false; n.eggs.g.visible = false; pk.raid = null; pk.mode = 'roam';
      if (g.p.pos.distanceTo(n.pos) < 70) g.hud.toast(`Свора разорила кладку Дома ${g.houses.lines.title[n.key]}`, 2.6);
    }
  }

  survivors() {
    const out = [];
    for (const c of this.clutches) {
      if (c.hatched) { for (const m of c.fry) if (m.alive) out.push({ trait: m.trait, pos: m.pos.clone(), stage: m.stage, c, m }); }
      else for (let i = 0; i < c.count; i++) out.push({ trait: c.traits[i], pos: c.pos.clone(), egg: true, stage: -1, c, i });
    }
    return out;
  }

  marks() {
    const H = this.g.houses;
    return this.clutches.map((c) => ({ x: c.pos.x, z: c.pos.z, type: 'star', c: this.g.life.packs.some((pk) => pk.raid === c) || H.members.some((m) => m.raid?.c === c) || Object.values(H.raidOff || {}).some((r) => r?.c === c) ? '#ff5a3a' : '#ffc890' }));
  }
}
