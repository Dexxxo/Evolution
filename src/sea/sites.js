import * as THREE from 'three';
import { SEA_HOUSE_COLOR } from './seaHouses.js';
import { MAP_K } from './seaWorld.js';

// Стратегические объекты моря: у каждого есть хозяин (Дом, игрок или никто), состояние и выгода.
// Захват — присутствием: кто держится у объекта, пока хозяина рядом нет, тот его и забирает.
// Состояние хранится в роду (lineage.era2.sites) и переживает смерть и наследника.

const K = MAP_K;
export const SITES = [
  { id: 'reefE', type: 'food', name: 'Пищевой риф Восхода', x: -55 * K, z: 75 * K, owner: null },
  { id: 'garden', type: 'food', name: 'Глубинный сад', x: -110 * K, z: -70 * K, owner: 'ardan' },
  { id: 'spring', type: 'spring', name: 'Целебный родник', x: 150 * K, z: 75 * K, owner: 'silve' },
  { id: 'vent', type: 'mutation', name: 'Источник мутаций', x: 40 * K, z: -150 * K, owner: 'morg' },
  { id: 'wild', type: 'wild', name: 'Брошенное гнездо', x: -10 * K, z: 20 * K, owner: null },
  { id: 'ruin', type: 'ruin', name: 'Древние руины', x: -60 * K, z: -140 * K, owner: null },
  // новые места на широкой карте
  { id: 'reefW', type: 'food', name: 'Западная отмель', x: -235, z: 210, owner: null },
  { id: 'reefS', type: 'food', name: 'Южный сад', x: 300, z: -60, owner: null },
  { id: 'spring2', type: 'spring', name: 'Тёплый родник', x: -300, z: -180, owner: null },
  { id: 'wild2', type: 'wild', name: 'Старое гнездо', x: 230, z: 230, owner: null },
  { id: 'wild3', type: 'wild', name: 'Гнездо у обрыва', x: -150, z: -270, owner: null },
];

const R = { food: 9, spring: 8, mutation: 8, wild: 10, ruin: 12 };
const CAPTURE = 18;          // секунд на захват одной рыбой
const PLAYER_C = '#ffd88a';
const NONE_C = '#8a9aa8';
const ORB_N = 8;

function glow(c, k = 1.3) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }); }
function mat(c, o = {}) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o }); }

function build(type, rng) {
  const g = new THREE.Group(), solids = [], anim = {};
  if (type === 'food') {
    const coral = mat('#c86a8a', { flatShading: true });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, r = i ? 3 : 0, m = new THREE.Mesh(new THREE.DodecahedronGeometry(i ? 1.2 : 2, 0), coral);
      m.scale.y = 0.6; m.position.set(Math.cos(a) * r, i ? 0.5 : 0.9, Math.sin(a) * r); g.add(m);
    }
    solids.push([0, 0, 2.2]);
    const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 1), glow('#d8ff7a', 1.4), ORB_N);
    orbs.frustumCulled = false; g.add(orbs); anim.orbs = orbs;
  } else if (type === 'spring') {
    const rock = mat('#5a6a78', { flatShading: true });
    for (let i = 0; i < 8; i++) { const a = i * 0.785, m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), rock); m.position.set(Math.cos(a) * 2.6, 0.4, Math.sin(a) * 2.6); g.add(m); }
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), glow('#8ae0ff', 1.2)); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.15; g.add(pool);
    const bub = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: '#dff6ff', transparent: true, opacity: 0.7 }), 14);
    bub.frustumCulled = false; g.add(bub); anim.bub = bub;
  } else if (type === 'mutation') {
    const cr = new THREE.MeshStandardMaterial({ color: '#7a4aff', emissive: '#5affb0', emissiveIntensity: 0.6, roughness: 0.2, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, r = i ? 1.6 + (i % 2) : 0, h = i ? rng.float(1.5, 3) : 4.2;
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), cr); m.scale.set(1, h, 1);
      m.position.set(Math.cos(a) * r, h * 0.5, Math.sin(a) * r); m.rotation.set(rng.float(-0.3, 0.3), a, rng.float(-0.3, 0.3)); g.add(m);
    }
    solids.push([0, 0, 1.2]);
    anim.cr = cr;
  } else if (type === 'wild') {
    const shell = mat('#d8d0bc'), dark = mat('#4a4438');
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.6, 6, 18), dark); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3; g.add(ring);
    for (let i = 0; i < 12; i++) { const a = rng.float(0, 6.28), r = rng.float(0.5, 3.6), m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), shell); m.position.set(Math.cos(a) * r, 0.15, Math.sin(a) * r); m.rotation.set(rng.float(0, 3), 0, rng.float(0, 3)); g.add(m); }
  } else if (type === 'ruin') {
    const stone = mat('#d8d4c8', { roughness: 0.6 });
    const cols = [[-5, -3, 5.5], [-2, -5, 3], [3, -4, 6], [6, 0, 2.2], [4, 5, 4.5], [-4, 4, 1.6]];
    for (const [x, z, h] of cols) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, h, 10), stone); c.position.set(x, h / 2, z); g.add(c);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.6), stone); cap.position.set(x, h + 0.2, z); if (h > 4) g.add(cap);
      solids.push([x, z, 0.8]);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.4, 6, 16, Math.PI), stone); arch.position.set(-0.5, 5.5, -4.3); g.add(arch);
    for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(rng.float(1, 2), 0.7, rng.float(0.8, 1.4)), stone); b.position.set(rng.float(-6, 6), 0.3, rng.float(-6, 6)); b.rotation.y = rng.float(0, 3); g.add(b); }
    const glyph = new THREE.Mesh(new THREE.CircleGeometry(1.4, 6), glow('#ffe6a0', 0.9)); glyph.rotation.x = -Math.PI / 2; glyph.position.y = 0.1; g.add(glyph);
  }
  return { g, solids, anim };
}

export class SeaSites {
  constructor(game) {
    this.g = game;
    const w = game.world;
    this.list = SITES.map((def) => {
      const b = build(def.type, game.rng);
      const y = w.heightAt(def.x, def.z);
      b.g.position.set(def.x, y, def.z);
      w.scene.add(b.g);
      for (const [x, z, r] of b.solids) w.solids.push({ x: def.x + x, z: def.z + z, r, y0: y, y1: y + 5 });
      // кольцо хозяина: светится цветом Дома, игрока или серым
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R[def.type], 0.12, 6, 48), new THREE.MeshBasicMaterial({ color: NONE_C, transparent: true, opacity: 0.75 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.25; b.g.add(ring);
      const orbT = new Array(ORB_N).fill(0);
      return { ...def, r: R[def.type], y, pos: new THREE.Vector3(def.x, y, def.z), ...b, ring, orbT, ringC: '' };
    });
    this.el = document.getElementById('siteBar');
    this.shown = null;
  }

  get S() {
    const e = this.g.lineage.era2;
    e.sites ||= {};
    for (const d of SITES) e.sites[d.id] ||= { owner: d.owner, prog: 0, by: null, lost: null, lostT: 0 };
    return e.sites;
  }
  owner(id) { return this.S[id].owner; }
  title(o) { return o === 'player' ? 'ты' : o ? 'Дом ' + this.g.houses.lines.title[o] : 'никто'; }
  color(o) { return o === 'player' ? PLAYER_C : o ? SEA_HOUSE_COLOR[o] : NONE_C; }
  // можно ли игроку пользоваться объектом: свой, ничей или у друзей
  open(id) { const o = this.owner(id); return !o || o === 'player' || this.g.houses.isAlly(o); }

  // выгоды Дому от его владений
  bonus(key) {
    const out = { food: 0, clock: 1, grow: 1, pop: 0 };
    for (const s of this.list) {
      if (this.owner(s.id) !== key) continue;
      if (s.type === 'food') out.food += 0.22;
      else if (s.type === 'spring') out.grow *= 1.5;
      else if (s.type === 'mutation') out.clock *= 1.5;
      else if (s.type === 'wild') out.pop += 2;
      else if (s.type === 'ruin') { out.clock *= 1.2; out.pop += 1; }
    }
    return out;
  }
  holdings(o) { return this.list.filter((s) => this.owner(s.id) === o).map((s) => s.name); }
  // кладка игрока в своём Брошенном гнезде созревает быстрее
  hatchK(pos) {
    for (const s of this.list) if (s.type === 'wild' && this.owner(s.id) === 'player' && Math.hypot(pos.x - s.x, pos.z - s.z) < s.r + 3) return 1.5;
    return 1;
  }

  // кто сейчас у объекта: сила присутствия по сторонам
  presence(s) {
    const g = this.g, p = g.p, out = {};
    const R2 = s.r + 4;
    if (!p.dead && !g.cine && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < R2) {
      out.player = 1 + g.brood.followers().filter((m) => Math.hypot(m.pos.x - s.x, m.pos.z - s.z) < R2).length * 0.4;
    }
    for (const m of g.houses.members) {
      if (!m.alive || m.young || m.escort) continue;
      if (Math.hypot(m.pos.x - s.x, m.pos.z - s.z) < R2) out[m.key] = (out[m.key] || 0) + (m.role === 'warrior' ? 1.3 : 1);
    }
    for (const m of g.houses.members) if (m.alive && m.escort && out.player && Math.hypot(m.pos.x - s.x, m.pos.z - s.z) < R2) out.player += 0.5;
    return out;
  }

  update(dt) {
    const g = this.g, p = g.p, t = g.world.time, S = this.S;
    let near = null;
    for (const s of this.list) {
      const st = S[s.id];
      const pres = this.presence(s);
      const sides = Object.keys(pres);
      const own = st.owner;
      const rivals = sides.filter((k) => k !== own);
      // захват: у объекта один претендент и нет хозяина
      if (rivals.length === 1 && !(own && pres[own])) {
        const who = rivals[0];
        // Дома сами не захватывают ничьё и чужое просто проплывая — только игрок (отряды Домов — следующий этап)
        if (who === 'player') {
          if (st.by !== who) { st.by = who; st.prog = 0; }
          st.prog = Math.min(100, st.prog + dt * (100 / CAPTURE) * pres[who]);
          if (st.prog >= 100) this.take(s, who);
        }
      } else if (rivals.length === 0 || (own && pres[own])) st.prog = Math.max(0, st.prog - dt * 6);
      // бывший хозяин возвращает своё, пока игрока рядом нет
      if (st.lost && st.lost !== 'player' && st.owner !== st.lost && !pres.player) {
        st.lostT -= dt;
        const H = g.houses, k = st.lost;
        if (st.lostT <= 0) {
          if (H.state(k).pop >= 2 && !H.isAlly(k)) {
            this.take(s, k, true);
          } else { st.lost = null; }
        }
      }
      if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < s.r + 6 && !p.dead) near = s;
      this.effect(s, dt, t, Math.hypot(p.pos.x - s.x, p.pos.z - s.z));
      const c = this.color(st.owner);
      if (c !== s.ringC) { s.ringC = c; s.ring.material.color.set(c); }
      s.ring.material.opacity = 0.55 + Math.sin(t * 2) * 0.2;
    }
    this.hud(near);
  }

  take(s, who, back) {
    const g = this.g, st = this.S[s.id], prev = st.owner, H = g.houses;
    st.owner = who; st.prog = 0; st.by = null;
    const near = g.p.pos.distanceTo(s.pos) < 80;
    const L = H.pol;
    if (who === 'player') {
      g.effects.ring(s.pos.clone().setY(s.y + 0.6), PLAYER_C, 30, s.r + 2, 0.7);
      g.effects.burst(s.pos.clone().setY(s.y + 1.5), PLAYER_C, 24, 3, 0.5);
      g.juice?.wave?.(s.pos, PLAYER_C, s.r + 4, g.camera);
      g.audio.tone?.(523, 0.5, 'triangle', 0.05, 1.5);
      g.hud.toast(`${s.name} — твой`, 2.6);
      g.news(`Ты заняла: ${s.name}${prev ? ` (был у Дома ${H.lines.title[prev]})` : ''}`);
      if (prev) {
        // отняла у Дома: обида; у друзей — вдвое
        H.change(prev, H.isAlly(prev) ? -15 : -8);
        st.lost = prev; st.lostT = 160 + g.rng.float(0, 90);
      }
      if (s.type === 'ruin' && !g.lineage.era2.ruinDna) { g.lineage.era2.ruinDna = true; g.eat({ sat: 0, dna: 25, grow: 0 }); }
      if (!g.lineage.era2.saidTake) { g.lineage.era2.saidTake = true; setTimeout(() => g.hud.showHint(L.siteTakeHint, 9), 2400); }
    } else {
      const t = back ? `Дом ${H.lines.title[who]} вернул: ${s.name}` : `Дом ${H.lines.title[who]} занял: ${s.name}`;
      g.news(t);
      if (prev === 'player' || near) g.hud.toast(t, prev === 'player' ? 3 : 2.4);
      st.lost = null; // Дом своё вернул (у игрока назад само не возвращается — только отбить)
    }
  }

  // выгоды игроку у объекта и живость объекта
  effect(s, dt, t, dP) {
    const g = this.g, p = g.p, open = this.open(s.id), inside = dP < s.r + 1 && !p.dead;
    if (s.type === 'food') {
      const d = new THREE.Object3D();
      for (let i = 0; i < ORB_N; i++) {
        if (s.orbT[i] > 0) s.orbT[i] -= dt * (this.owner(s.id) === 'player' ? 1.6 : 1);
        const a = i * 0.785 + t * 0.1, r = 2.4 + (i % 2) * 1.2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r, y = 1.6 + Math.sin(t * 1.3 + i) * 0.3;
        d.position.set(x, y, z); d.scale.setScalar(s.orbT[i] > 0 ? 0.0001 : 1 + Math.sin(t * 3 + i) * 0.1); d.updateMatrix();
        s.anim.orbs.setMatrixAt(i, d.matrix);
        // съесть плод: свой и ничейный риф — свободно, у чужого Дома — кража
        if (s.orbT[i] <= 0 && inside && Math.hypot(p.pos.x - (s.x + x), p.pos.z - (s.z + z)) < 1.6 + p.radius && Math.abs(p.pos.y - (s.y + y)) < 2.5) {
          s.orbT[i] = 25;
          g.eat({ sat: 7, dna: 1, grow: 3 });
          g.effects.burst(new THREE.Vector3(s.x + x, s.y + y, s.z + z), '#d8ff7a', 8, 1.4, 0.3);
          const o = this.owner(s.id);
          if (!open) { g.houses.change(o, -2); if (!this.saidTheft) { this.saidTheft = true; g.hud.toast(`Это ${this.title(o).replace('Дом', 'Дома')} — кража`, 2.2); } }
        }
      }
      s.anim.orbs.instanceMatrix.needsUpdate = true;
    } else if (s.type === 'spring') {
      if (dP < 80) {
        const d = new THREE.Object3D();
        for (let i = 0; i < 14; i++) { const k = (t * 0.35 + i / 14) % 1; d.position.set(Math.sin(i * 2.3) * 1.4, 0.3 + k * 7, Math.cos(i * 1.7) * 1.4); d.scale.setScalar(0.6 + k); d.updateMatrix(); s.anim.bub.setMatrixAt(i, d.matrix); }
        s.anim.bub.instanceMatrix.needsUpdate = true;
      }
      // лечит: игрока — если родник свой, ничей или у друзей
      if (inside && open && p.shell < p.shellMax) { p.shell = Math.min(p.shellMax, p.shell + dt * 4); if (g.rng.chance(dt * 3)) g.effects.burst(p.pos, '#8ae0ff', 3, 0.8, 0.2); }
      const o = this.owner(s.id);
      if (o && o !== 'player') for (const m of g.houses.members) if (m.key === o && m.alive && m.hp < m.hpMax && m.pos.distanceTo(s.pos) < s.r + 3) m.hp = Math.min(m.hpMax, m.hp + dt * 3);
    } else if (s.type === 'mutation') {
      s.anim.cr.emissiveIntensity = 0.5 + Math.sin(t * 2.2) * 0.3;
      if (inside && open) { s.dnaT = (s.dnaT || 0) + dt; if (s.dnaT > 3) { s.dnaT = 0; g.eat({ sat: 0, dna: 2, grow: 0 }); g.effects.burst(p.pos, '#9a7aff', 5, 1, 0.25); } }
    } else if (s.type === 'ruin') {
      if (inside && open) { s.dnaT = (s.dnaT || 0) + dt; if (s.dnaT > 6) { s.dnaT = 0; g.eat({ sat: 0, dna: 1, grow: 0 }); } }
    }
    // первое знакомство с объектом: что это и что даёт
    if (inside && !g.cine) {
      const said = (g.lineage.era2.saidSite ||= {});
      if (!said[s.type]) { said[s.type] = true; g.hud.showHint(g.houses.pol.siteHint?.[s.type] || s.name, 9); }
    }
  }

  hud(s) {
    const el = this.el;
    if (!el) return;
    if (!s) { if (this.shown) { el.classList.remove('on'); this.shown = null; } return; }
    const st = this.S[s.id], H = this.g.houses;
    const pres = this.presence(s);
    const own = st.owner;
    let line;
    if (own === 'player') line = 'Твой. Выгода: ' + (H.pol.siteGives?.[s.type] || '');
    else if (own && pres[own]) line = `${this.title(own)} охраняет — прогони их, чтобы забрать`;
    else if (pres.player) line = `Захват: ${Math.round(st.by === 'player' ? st.prog : 0)}% — оставайся рядом`;
    else line = 'Подплыви ближе, чтобы забрать';
    const html = `<b>${s.name}</b><em style="color:${this.color(own)}">${own ? this.title(own) : 'ничей'}</em><span><i style="width:${st.by === 'player' && own !== 'player' ? st.prog : own === 'player' ? 100 : 0}%"></i></span><small>${line}</small>`;
    if (html !== this.lastHtml) { el.innerHTML = html; this.lastHtml = html; }
    if (this.shown !== s) { el.classList.add('on'); this.shown = s; }
  }

  marks() {
    return this.list.map((s) => ({ type: 'site', x: s.x, z: s.z, c: this.color(this.owner(s.id)), k: s.type }));
  }
}
