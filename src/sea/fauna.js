import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Мелкая жизнь и законы моря: тела погибших тонут, их разбирают крабы-падальщики;
// раненые оставляют кровь, которая зовёт хищников; колючки раздуваются шаром;
// мурены сидят в норах рифа; иногда цветёт планктон, и на него сплываются все.

const crabGeo = (() => {
  const parts = [];
  const body = new THREE.SphereGeometry(0.42, 14, 10); body.scale(1.25, 0.45, 0.9); body.translate(0, 0.22, 0); parts.push(body);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) { const l = new THREE.CylinderGeometry(0.035, 0.025, 0.5, 5); l.rotateZ(s * 1.1); l.translate(s * 0.55, 0.12, -0.2 + i * 0.2); parts.push(l); }
    const arm = new THREE.CylinderGeometry(0.05, 0.04, 0.4, 6); arm.rotateX(-1.2); arm.translate(s * 0.32, 0.3, 0.45); parts.push(arm);
    const claw = new THREE.SphereGeometry(0.14, 10, 8); claw.scale(1, 0.7, 1.4); claw.translate(s * 0.34, 0.42, 0.66); parts.push(claw);
    const eye = new THREE.SphereGeometry(0.05, 8, 6); eye.translate(s * 0.12, 0.5, 0.32); parts.push(eye);
  }
  return parts;
})();

function mergeSimple(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export class Fauna {
  constructor(game) {
    this.g = game;
    this.corpses = [];
    this.blood = [];
    this.bloodT = 0;
    this.bloom = null;
    this.bloomT = game.rng.float(90, 150);
    this.bloodMat = new THREE.MeshBasicMaterial({ color: '#8a0a10', transparent: true, opacity: 0.5, depthWrite: false });
    this.bloodGeo = new THREE.SphereGeometry(1, 10, 8);
    this.buildCrabs();
    this.buildPuffers();
    this.buildMorays();
  }

  // ---------- тела погибших ----------
  // f — FishBody погибшего (остаётся в сцене), size — сколько еды в теле
  addCorpse(f, pos, size, life = 40) {
    this.corpses.push({ f, pos: pos.clone(), size, meat: size * 10, t: life, spin: this.g.rng.float(-1, 1) });
  }

  updateCorpses(dt) {
    const g = this.g;
    for (const c of [...this.corpses]) {
      c.t -= dt;
      const floor = g.world.heightAt(c.pos.x, c.pos.z) + 0.4 * c.size * 0.4;
      c.pos.y += (floor - c.pos.y) * Math.min(1, dt * 0.6);
      c.f.object.position.copy(c.pos);
      c.f.object.rotation.z += (Math.PI - c.f.object.rotation.z) * Math.min(1, dt * 0.8); // брюхом вверх
      c.f.object.rotation.y += c.spin * dt * 0.1;
      c.f.state.hurt = 0;
      if (c.t <= 0 || c.meat <= 0) {
        g.world.scene.remove(c.f.object); c.f.dispose();
        this.corpses = this.corpses.filter((x) => x !== c);
      } else if (c.meat < c.size * 5) c.f.object.scale.multiplyScalar(1 - dt * 0.05);
    }
  }

  // игрок ест тело: сытно, но мало ДНК
  eatCorpse(c) {
    const bite = Math.min(c.meat, 8);
    c.meat -= bite;
    this.g.eat({ sat: bite * 1.2, dna: bite * 0.3, grow: bite * 0.5 });
    this.g.effects.burst(c.pos, '#c84a4a', 8, 1.5, 0.3);
  }

  // ---------- кровь ----------
  bleed(at, amount = 1) {
    if (this.blood.length > 40) return;
    const m = new THREE.Mesh(this.bloodGeo, this.bloodMat.clone());
    m.position.copy(at).add(new THREE.Vector3(this.g.rng.float(-0.4, 0.4), this.g.rng.float(-0.2, 0.4), this.g.rng.float(-0.4, 0.4)));
    m.scale.setScalar(0.3 * amount);
    this.g.world.scene.add(m);
    this.blood.push({ m, t: 3.5, T: 3.5, pos: m.position, s: amount });
  }

  // ближайшая кровь в воде (зовёт свор и Теней)
  bloodNear(at, r) {
    let best = null, bd = r;
    for (const b of this.blood) { const d = b.pos.distanceTo(at); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  updateBlood(dt) {
    const g = this.g, p = g.p;
    // раненые кровоточат
    this.bloodT -= dt;
    if (this.bloodT <= 0) {
      this.bloodT = 0.8;
      if (!p.dead && p.shell < p.shellMax * 0.5) this.bleed(p.pos, 1.2);
      for (const pk of g.life.packs) for (const m of pk.members) if (m.alive && m.hpMax && m.hp < m.hpMax * 0.5) this.bleed(m.pos, 0.8);
      for (const m of g.houses.members) if (m.alive && m.hp < m.hpMax * 0.5) this.bleed(m.pos, 0.9);
      for (const sh of g.shadows) if (sh.hp < sh.hpMax * 0.6) this.bleed(sh.pos, 2);
    }
    for (const b of [...this.blood]) {
      b.t -= dt;
      const k = 1 - b.t / b.T;
      b.m.scale.setScalar((0.3 + k * 1.6) * b.s);
      b.m.material.opacity = 0.45 * (1 - k);
      b.m.position.y += dt * 0.3;
      if (b.t <= 0) { g.world.scene.remove(b.m); b.m.material.dispose(); this.blood = this.blood.filter((x) => x !== b); }
    }
  }

  // ---------- крабы-падальщики ----------
  buildCrabs() {
    const g = this.g;
    const geo = mergeSimple(crabGeo.map((x) => x.clone()));
    const mat = new THREE.MeshStandardMaterial({ color: '#e0603a', roughness: 0.55 });
    this.crabs = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, mat);
      const pos = this.randomFloor(['reef', 'bones', 'open', 'kelp']);
      g.world.scene.add(m);
      this.crabs.push({ m, pos, heading: g.rng.float(0, 6.28), alive: true, t: 0, hp: 4, hpMax: 4, size: 1, kind: 'crab', wander: pos.clone(), hide: 0, R: 0.5 });
    }
  }

  randomFloor(zones) {
    const g = this.g;
    for (let i = 0; i < 40; i++) {
      const a = g.rng.float(0, 6.28), r = g.rng.float(10, SEA.radius - 30);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (zones.includes(seaZoneAt(x, z))) return new THREE.Vector3(x, g.world.heightAt(x, z), z);
    }
    return new THREE.Vector3(0, g.world.heightAt(0, 0), 0);
  }

  updateCrabs(dt) {
    const g = this.g, p = g.p, t = g.world.time;
    for (const c of this.crabs) {
      if (!c.alive) {
        c.t -= dt;
        if (c.t <= 0 && c.pos.distanceTo(p.pos) > 40) { c.alive = true; c.hp = 4; c.m.visible = true; }
        continue;
      }
      c.hide = Math.max(0, c.hide - dt);
      // бежит к ближнему телу, от крупных — прячется в песок
      let target = c.wander, sp = 1.4;
      const dP = c.pos.distanceTo(p.pos);
      let corpse = null, bd = 35;
      for (const k of this.corpses) { const d = k.pos.distanceTo(c.pos); if (d < bd) { bd = d; corpse = k; } }
      if (dP < 4 && !p.dead) { c.hide = 3; }
      if (c.hide > 0) { sp = 0; c.m.position.y = c.pos.y - 0.25; }
      else if (corpse) { target = corpse.pos; sp = 2.6; if (bd < 1.5) corpse.meat -= dt * 0.8; }
      else if (c.pos.distanceTo(c.wander) < 1 || g.rng.chance(dt * 0.1)) c.wander = c.pos.clone().add(new THREE.Vector3(g.rng.float(-8, 8), 0, g.rng.float(-8, 8)));
      if (sp > 0) {
        const want = Math.atan2(target.x - c.pos.x, target.z - c.pos.z);
        // крабы ходят боком
        c.heading = want - Math.PI / 2;
        c.pos.x += Math.sin(want) * sp * dt; c.pos.z += Math.cos(want) * sp * dt;
        c.pos.y = g.world.heightAt(c.pos.x, c.pos.z);
        c.m.position.set(c.pos.x, c.pos.y + Math.abs(Math.sin(t * 12 + c.heading)) * 0.05, c.pos.z);
      }
      c.m.rotation.y = c.heading;
    }
  }

  // ---------- колючки: раздуваются шаром с шипами ----------
  buildPuffers() {
    const g = this.g;
    this.puffers = [];
    const spikeMat = new THREE.MeshStandardMaterial({ color: '#f0e0b0', roughness: 0.4 });
    for (let i = 0; i < 8; i++) {
      const f = new FishBody('vital', { top: '#c8a040', belly: '#f8f0d0', stripe: '#5a4a20', fin: '#e8c060' });
      f.setScale(0.7);
      const spikes = new THREE.Group();
      for (let k = 0; k < 26; k++) {
        const v = new THREE.Vector3().randomDirection();
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.3, 4), spikeMat);
        c.position.copy(v.clone().multiplyScalar(0.55)); c.lookAt(v.clone().multiplyScalar(2)); c.rotateX(Math.PI / 2);
        spikes.add(c);
      }
      spikes.visible = false;
      f.object.add(spikes);
      g.world.scene.add(f.object);
      const pos = this.randomFloor(['reef', 'open', 'shallows']); pos.y += 3;
      this.puffers.push({ f, spikes, pos, heading: g.rng.float(0, 6.28), wander: pos.clone(), alive: true, t: 0, hp: 10, hpMax: 10, size: 2, kind: 'puffer', puff: 0, puffT: 0, R: 0.6 });
    }
  }

  updatePuffers(dt) {
    const g = this.g, p = g.p;
    for (const u of this.puffers) {
      if (!u.alive) { u.t -= dt; if (u.t <= 0 && u.pos.distanceTo(p.pos) > 40) { u.alive = true; u.hp = 10; u.f.object.visible = true; } continue; }
      const dP = u.pos.distanceTo(p.pos);
      if (dP < 5 && !p.dead && u.puffT <= 0) {
        u.puffT = 4;
        if (!g.saidPuffer) { g.saidPuffer = true; g.hud.showHint('Колючка раздулась шаром! Укус по шипам ранит тебя самого. Подожди, пока сдуется', 6); }
      }
      u.puffT = Math.max(0, u.puffT - dt);
      u.puff += ((u.puffT > 0 ? 1 : 0) - u.puff) * Math.min(1, dt * 5);
      u.spikes.visible = u.puff > 0.4;
      u.size = u.puff > 0.4 ? 3 : 2;
      if (u.pos.distanceTo(u.wander) < 1 || g.rng.chance(dt * 0.1)) u.wander = u.pos.clone().add(new THREE.Vector3(g.rng.float(-6, 6), 0, g.rng.float(-6, 6)));
      const sp = u.puff > 0.4 ? 0.3 : 1.2;
      const want = Math.atan2(u.wander.x - u.pos.x, u.wander.z - u.pos.z);
      u.heading += Math.max(-dt, Math.min(dt, want - u.heading));
      u.pos.x += Math.sin(u.heading) * sp * dt; u.pos.z += Math.cos(u.heading) * sp * dt;
      u.pos.y += (g.world.heightAt(u.pos.x, u.pos.z) + 3 - u.pos.y) * Math.min(1, dt);
      u.f.object.position.copy(u.pos);
      u.f.object.rotation.y = u.heading;
      const k = 1 + u.puff * 0.9;
      u.f.object.scale.set(k, k * (1 + u.puff * 0.5), k * (1 - u.puff * 0.25));
      u.f.update(dt, sp / 3, 0);
    }
  }

  // ---------- мурены: глаза в норе рифа ----------
  buildMorays() {
    const g = this.g, Z = SEA.zones.reef;
    this.morays = [];
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8ff6a').multiplyScalar(2.2) });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#6a6258', roughness: 0.95 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4, r = Z.r * g.rng.float(0.35, 0.8);
      const x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r;
      const floor = g.world.heightAt(x, z);
      // нора: тёмный камень с дырой
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), rockMat);
      rock.scale.set(1.3, 0.9, 1.1); rock.position.set(x, floor + 0.6, z);
      // тёмная впадина, утопленная в камень
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshBasicMaterial({ color: '#0a0806' }));
      const face = a + Math.PI; // нора смотрит к центру рифа
      hole.scale.set(1, 0.75, 0.5);
      hole.position.set(x + Math.sin(face) * 1.75, floor + 0.7, z + Math.cos(face) * 1.75); hole.rotation.y = face;
      const eyes = new THREE.Group();
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), eyeMat); e.position.set(s * 0.18, 0.08, 0); eyes.add(e); }
      eyes.position.copy(hole.position).add(new THREE.Vector3(Math.sin(face) * 0.22, 0, Math.cos(face) * 0.22)); eyes.rotation.y = face;
      const f = new FishBody('parasite', { top: '#2a4a1a', belly: '#c8d890', stripe: '#e8f06a', fin: '#3a5a2a', features: ['teeth'] });
      f.setScale(1.1); f.object.visible = false;
      g.world.scene.add(rock, hole, eyes, f.object);
      const home = hole.position.clone().add(new THREE.Vector3(Math.sin(face) * 0.3, 0, Math.cos(face) * 0.3));
      this.morays.push({ f, eyes, home, face, pos: home.clone(), heading: face, out: 0, cd: 0, hp: 40, hpMax: 40, size: 3, kind: 'moray', alive: true, t: 0, R: 0.8 });
    }
  }

  updateMorays(dt) {
    const g = this.g, p = g.p;
    for (const m of this.morays) {
      if (!m.alive) { m.t -= dt; m.eyes.visible = false; if (m.t <= 0) { m.alive = true; m.hp = 40; } continue; }
      m.cd = Math.max(0, m.cd - dt);
      m.stun = Math.max(0, (m.stun || 0) - dt);
      const dP = m.home.distanceTo(p.pos);
      const strike = !p.dead && !g.cine && dP < 4.5 && m.cd <= 0 && m.stun <= 0;
      if (strike && m.out <= 0) { m.out = 1.6; if (!g.saidMoray) { g.saidMoray = true; g.hud.showHint('Мурена! Сидит в норах рифа и хватает тех, кто проплывает рядом. Держись дальше от тёмных нор', 6); } }
      m.out = Math.max(0, m.out - dt);
      const k = m.out > 0 ? Math.sin(Math.min(1, (1.6 - m.out) / 0.4) * Math.PI / 2) : 0;
      const dir = new THREE.Vector3(p.pos.x - m.home.x, p.pos.y - m.home.y, p.pos.z - m.home.z).normalize();
      m.pos.copy(m.home).addScaledVector(dir, k * 2.6);
      m.heading = Math.atan2(dir.x, dir.z);
      m.f.object.visible = k > 0.05;
      m.eyes.visible = !m.f.object.visible;
      if (m.f.object.visible) {
        m.f.object.position.copy(m.home).addScaledVector(dir, k * 2.6 - 1.4);
        m.f.object.rotation.y = m.heading;
        m.f.state.bite = k > 0.7 ? 1 : 0.5;
        m.f.update(dt, 1, 0);
        if (k > 0.85 && m.cd <= 0 && m.pos.distanceTo(p.pos) < 1.6 + p.radius) {
          m.cd = 3;
          g.hurt(8 * g.L.armor, 'Мурена', m);
          g.effects.burst(p.pos, '#ff5a3a', 12, 2.5, 0.3);
        }
      }
    }
  }

  // ---------- цветение планктона ----------
  updateBloom(dt) {
    const g = this.g;
    if (this.bloom) {
      this.bloom.t -= dt;
      if (this.bloom.t <= 0) { this.bloom = null; this.bloomT = g.rng.float(150, 240); }
      return;
    }
    this.bloomT -= dt;
    if (this.bloomT > 0) return;
    const pos = this.randomFloor(['open']);
    // восемь облачков планктона переезжают в одно место
    const clusters = [];
    for (let i = 0; i < 8; i++) {
      const c = pos.clone().add(new THREE.Vector3(g.rng.float(-8, 8), 0, g.rng.float(-8, 8)));
      c.y = g.world.heightAt(c.x, c.z) + 4;
      clusters.push(c);
    }
    let ci = 0;
    for (let i = 0; i < g.plankton.length && ci < 8 * 10; i++) { const f = g.plankton[i * 7 % g.plankton.length]; f.c.copy(clusters[Math.floor(ci / 10)]); f.alive = true; ci++; }
    this.bloom = { pos, t: 60 };
    g.hud.toast('Цветение планктона', 2.6);
    if (!g.saidBloom) { g.saidBloom = true; g.hud.showHint('Где-то в открытой воде цветёт планктон — много еды. На карте жёлтая звезда. Но туда сплываются и хищники', 7); }
  }

  // цели для укуса
  targets() {
    const out = [];
    for (const c of this.crabs) if (c.alive && c.hide <= 0) out.push({ o: c, bias: 0 });
    for (const u of this.puffers) if (u.alive) out.push({ o: u, bias: 0.3 });
    for (const m of this.morays) if (m.alive && m.f.object.visible) out.push({ o: m, bias: 1 });
    for (const c of this.corpses) out.push({ o: Object.assign(c, { kind: 'corpse', alive: c.meat > 0 }), bias: 0.5 });
    return out;
  }

  // укус игрока по мелкой жизни; true — съедено или убито
  strike(kind, o, dmg) {
    const g = this.g;
    if (kind === 'corpse') { this.eatCorpse(o); o.alive = o.meat > 0; return o.meat <= 0; }
    if (kind === 'puffer' && o.puff > 0.4) {
      // шипы: больно самому
      g.hurt(6 * g.L.armor, 'Колючка', null);
      g.effects.burst(g.p.pos, '#f0e0b0', 12, 2.5, 0.3);
      return false;
    }
    o.hp -= dmg;
    g.effects.burst(o.pos, '#ff9a8a', 8, 2, 0.3);
    if (o.hp > 0) return false;
    o.alive = false;
    if (kind === 'crab') { o.t = 30; o.m.visible = false; g.eat({ sat: 6, dna: 3, grow: 3 }); }
    if (kind === 'puffer') { o.t = 45; o.f.object.visible = false; g.eat({ sat: 12, dna: 6, grow: 6 }); }
    if (kind === 'moray') { o.t = 90; o.f.object.visible = false; g.eat({ sat: 22, dna: 14, grow: 14 }); g.hud.toast('Мурена повержена', 2); }
    return true;
  }

  dots(see) {
    const p = this.g.p, out = [];
    for (const c of this.crabs) if (c.alive && c.pos.distanceTo(p.pos) < see * 0.5) out.push({ x: c.pos.x, z: c.pos.z, c: '#e0603a', r: 0.9, scale: 0.7 });
    return out;
  }

  marks() { return this.bloom ? [{ x: this.bloom.pos.x, z: this.bloom.pos.z, type: 'star', c: '#ffe04a' }] : []; }

  update(dt) {
    this.updateCorpses(dt);
    this.updateBlood(dt);
    this.updateCrabs(dt);
    this.updatePuffers(dt);
    this.updateMorays(dt);
    this.updateBloom(dt);
  }
}
