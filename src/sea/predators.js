import * as THREE from 'three';
import { seaZoneAt, MAP_K } from './seaWorld.js';
import { FishBody } from './fishBody.js';

// Тени — высшие хищники моря (размер 6). Их можно прочитать:
// патруль → заметила (глаза загораются) → кружит 3–5 с → полоса броска на дне 0,8 с →
// бросок → укус (40% оболочки) или промах (2 с разворот, жабры открыты) → сытая уходит.
// Охотятся не только на игрока: на своры и рыб Домов. В риф, лес и на отмель не заходят.

const SAFE = new Set(['reef', 'kelp', 'shallows']);

export class Shadows {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.telegraphMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.5, depthWrite: false });
    this.blobMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vU; void main(){ vec2 d = (vU - 0.5) * vec2(2.0, 2.0); float r = length(d * vec2(1.0, 0.55)); gl_FragColor = vec4(0.0, 0.02, 0.05, smoothstep(1.0, 0.2, r) * 0.45); }',
    });
  }

  // сколько Теней в этом поколении: больше с поколениями и с пролитой кровью
  wanted() {
    const e = this.g.lineage.era2 || {};
    return Math.min(6, 3 + Math.floor((this.g.lineage.generation - 1) / 4) + Math.floor((e.blood || 0) / 8));
  }

  spawn(far) {
    const g = this.g;
    const f = new FishBody('hunter', { top: '#141c26', belly: '#4a5660', stripe: '#8a2a2a', fin: '#202a34', features: ['teeth'] });
    f.setScale(2.6);
    // глаза, которые загораются, когда Тень заметила добычу
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3a1a').multiplyScalar(3) });
    const eyes = new THREE.Group();
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), eyeMat); e.position.copy(f.surf(0.12, s > 0 ? 0.35 : Math.PI - 0.35, 0.9)); eyes.add(e); }
    eyes.visible = false;
    f.root.add(eyes);
    // тень на дне — её видно раньше самой рыбы
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), this.blobMat);
    blob.rotation.x = -Math.PI / 2;
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.telegraphMat);
    stripe.rotation.x = -Math.PI / 2; stripe.visible = false;
    g.world.scene.add(f.object, blob, stripe);
    const a = g.rng.float(0, 6.28), r = far ? 200 : 110;
    const pos = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r * 0.75 - 20);
    pos.y = g.world.heightAt(pos.x, pos.z) + 9;
    const sh = { f, eyes, blob, stripe, pos, vel: new THREE.Vector3(), heading: a, wander: pos.clone(), state: 'patrol', st: 0, hp: 300, hpMax: 300, size: 6, kind: 'shadow', hunger: g.rng.float(0.4, 0.8), prey: null, cd: 0, chasing: false, flee: 0, stun: 0, angry: 0, orbit: g.rng.float(0, 6.28) };
    this.list.push(sh);
    return sh;
  }

  build() { while (this.list.length < this.wanted()) this.spawn(false); }

  // уязвима: оглушена или разворачивается после промаха — жабры открыты
  vulnerable(sh) { return sh.stun > 0 || sh.state === 'recover'; }

  // добыча рядом: игрок, своры, рыбы Домов (не в укрытии)
  pickPrey(sh) {
    const g = this.g, p = g.p, L = g.L;
    let best = null, bd = 42;
    const consider = (kind, o, d) => { if (d < bd) { bd = d; best = { kind, o }; } };
    if (!p.dead && !g.cine) {
      const zn = seaZoneAt(p.pos.x, p.pos.z);
      const deep = L.deepvoice && (zn === 'abyss' || zn === 'bones');
      const want = p.size < 3 || sh.hunger > 0.75 || sh.angry > 0 || g.night; // ночью Тени смелеют
      if (!SAFE.has(zn) && !deep && want) consider('player', null, sh.pos.distanceTo(g.preyPos()) / Math.max(0.15, L.hidden) * 0.85);
    }
    if (sh.hunger > 0.5) {
      for (const pk of g.life.packs) for (const m of pk.members) if (m.alive && !SAFE.has(seaZoneAt(m.pos.x, m.pos.z))) consider('pack', m, sh.pos.distanceTo(m.pos) * 1.1);
      for (const m of g.houses.members) if (m.alive && m.key !== 'tzarra' && !SAFE.has(seaZoneAt(m.pos.x, m.pos.z))) consider('house', m, sh.pos.distanceTo(m.pos) * 1.2);
      // потомки, что плывут с игроком, — тоже добыча: их надо беречь
      for (const m of g.brood.followers()) if (!SAFE.has(seaZoneAt(m.pos.x, m.pos.z))) consider('kin', m, sh.pos.distanceTo(m.pos) * 1.3);
    }
    return best;
  }

  preyPosOf(sh) { return sh.prey.kind === 'player' ? this.g.preyPos() : sh.prey.o.pos; }
  preyValid(sh) {
    const g = this.g, pr = sh.prey;
    if (!pr) return false;
    if (pr.kind === 'player') { const zn = seaZoneAt(g.p.pos.x, g.p.pos.z); return !g.p.dead && !g.cine && !SAFE.has(zn) && !(g.L.deepvoice && (zn === 'abyss' || zn === 'bones')); }
    return pr.o.alive && !SAFE.has(seaZoneAt(pr.o.pos.x, pr.o.pos.z));
  }

  setState(sh, s, t) { sh.state = s; sh.st = t; if (s === 'recover' || s === 'stalk') sh.hits = 0; }

  // удар хвостом: отбрасывает и ранит тех, кто рядом, и сразу снова на охоту
  thrash(sh) {
    const g = this.g, p = g.p;
    sh.hits = 0; sh.angry = 10; sh.flee = 0; sh.stun = 0;
    sh.immuneUntil = Math.max(sh.immuneUntil || 0, g.world.time + 4); // после рывка — не оглушить
    sh.f.state.bite = 1;
    g.juice?.wave(sh.pos, '#ff6a4a', 8, 0.45, 0.2);
    g.effects.burst(sh.pos, '#ffffff', 24, 5, 0.4);
    if (g.ab?.target?.o === sh) { g.ab.target = null; g.ab.t = 0; if (g.fish?.u?.uCoil) g.fish.u.uCoil.value = 0; }
    const d = sh.pos.distanceTo(p.pos);
    if (d < 7 && !p.dead) {
      const away = new THREE.Vector3(p.pos.x - sh.pos.x, 0, p.pos.z - sh.pos.z).normalize();
      p.vel.addScaledVector(away, 16);
      g.hurt(p.shellMax * 0.12 * g.L.armor, 'Тень', sh);
      g.camera.shake = 0.7;
      if (!this.saidThrash) { this.saidThrash = true; g.hud.showHint('Тень отмахнулась хвостом! Долго её не удержать — кусай и отплывай', 5); }
    }
    sh.prey = sh.prey || (p.dead ? null : { kind: 'player', o: null });
    this.setState(sh, 'stalk', 1.2);
  }

  update(dt) {
    const g = this.g, p = g.p;
    g.threat = null;
    for (const sh of this.list) this.updateOne(sh, dt);
    // новые Тени приходят, если мир стал кровавее
    if (this.list.length < this.wanted() && g.rng.chance(dt * 0.02)) this.spawn(true);
  }

  updateOne(sh, dt) {
    const g = this.g, p = g.p, L = g.L;
    sh.cd = Math.max(0, sh.cd - dt);
    sh.flee = Math.max(0, sh.flee - dt);
    sh.angry = Math.max(0, sh.angry - dt);
    sh.st -= dt;
    // хлыст угря
    if (L.whip && p.whipT > 0 && g.whipHit && !g.whipHit.has(sh) && sh.pos.distanceTo(p.pos) < 4) { g.whipHit.add(sh); g.strike('shadow', sh, 10); g.effects.burst(sh.pos, '#ffffff', 12, 3, 0.3); }
    const floor = g.world.heightAt(sh.pos.x, sh.pos.z);
    sh.blob.position.set(sh.pos.x, floor + 0.12, sh.pos.z);
    sh.blob.rotation.z = -sh.heading;
    // оглушение не бесконечно: продержали дольше 2,5 с — вырывается и бьёт хвостом
    if ((sh.immuneUntil || 0) > g.world.time) sh.stun = 0;
    if (sh.stun > 0) {
      sh.stunAcc = (sh.stunAcc || 0) + dt;
      if (sh.stunAcc > 2.5) { sh.stun = 0; sh.stunAcc = 0; sh.immuneUntil = g.world.time + 6; this.thrash(sh); return; }
    } else sh.stunAcc = Math.max(0, (sh.stunAcc || 0) - dt * 0.5);
    // по ней бьют, пока она разворачивается: на третий укус — отмахивается
    if (sh.state === 'recover' && (sh.hits || 0) >= 3) { this.thrash(sh); return; }
    if (sh.stun > 0) {
      sh.stun = Math.max(0, sh.stun - dt);
      sh.stripe.visible = false;
      sh.f.update(dt, 0, 0);
      if (sh.state === 'charge' || sh.state === 'windup') this.setState(sh, 'recover', 1);
      return;
    }
    // чернила, вспышка, хлыст: на время отпускает
    if (sh.flee > 0 && sh.state !== 'leave') { sh.prey = null; this.setState(sh, 'patrol', 0); }
    let target = sh.wander, sp = 3.2, turn = 2;
    const dP = sh.pos.distanceTo(p.pos);
    switch (sh.state) {
      case 'patrol': {
        sh.hunger = Math.min(1, sh.hunger + dt * 0.006);
        if (sh.pos.distanceTo(sh.wander) < 8 || g.rng.chance(dt * 0.04)) this.newWander(sh);
        if (sh.flee <= 0) {
          const pr = this.pickPrey(sh);
          if (pr) {
            sh.prey = pr; this.setState(sh, 'stalk', g.rng.float(3, 5));
            sh.orbit = Math.atan2(sh.pos.x - this.preyPosOf(sh).x, sh.pos.z - this.preyPosOf(sh).z);
            if (pr.kind === 'player') {
              g.audio.tone?.(62, 1.2, 'sawtooth', 0.05, 0.8);
              if (!g.saidShadow) { g.saidShadow = true; g.hud.showHint('Тень заметила тебя! Она покружит и бросится. Уходи в риф или водоросли — туда она не заплывает', 7); }
            }
          }
        }
        break;
      }
      case 'stalk': {
        if (!this.preyValid(sh)) { sh.prey = null; this.setState(sh, 'patrol', 0); break; }
        const pp = this.preyPosOf(sh);
        sh.orbit += dt * 0.55;
        const r = 13 + Math.max(0, sh.st) * 0.6;
        target = new THREE.Vector3(pp.x + Math.sin(sh.orbit) * r, 0, pp.z + Math.cos(sh.orbit) * r);
        sp = 7.5; turn = 2.6;
        if (sh.st <= 0) {
          this.setState(sh, 'windup', 0.8);
          // точка броска: туда, где добыча будет через полсекунды
          const v = sh.prey.kind === 'player' ? p.vel : (sh.prey.o.vel || new THREE.Vector3());
          sh.aim = pp.clone().addScaledVector(v, 0.45);
          sh.dir = new THREE.Vector3(sh.aim.x - sh.pos.x, 0, sh.aim.z - sh.pos.z).normalize();
        }
        break;
      }
      case 'windup': {
        // замирает и разворачивается; на дне — красная полоса броска
        target = sh.aim; sp = 1; turn = 6;
        const len = sh.pos.distanceTo(sh.aim) + 8, mid = sh.pos.clone().addScaledVector(sh.dir, len / 2);
        sh.stripe.visible = true;
        sh.stripe.position.set(mid.x, g.world.heightAt(mid.x, mid.z) + 0.15, mid.z);
        sh.stripe.scale.set(1.5, len, 1);
        sh.stripe.rotation.z = Math.atan2(sh.dir.x, sh.dir.z);
        this.telegraphMat.opacity = 0.18 + 0.27 * Math.abs(Math.sin(g.world.time * 14));
        sh.f.state.bite = Math.max(sh.f.state.bite, 0.6);
        if (sh.st <= 0) { g.juice?.wave(sh.pos, '#ff3a1a', 5, 0.35, 0.2); this.setState(sh, 'charge', 0.9); sh.stripe.visible = false; g.audio.tone?.(90, 0.4, 'sawtooth', 0.06, 0.5); }
        break;
      }
      case 'charge': {
        sh.heading = Math.atan2(sh.dir.x, sh.dir.z);
        sh.vel.set(sh.dir.x * 26, 0, sh.dir.z * 26);
        sh.pos.addScaledVector(sh.vel, dt);
        sh.f.state.bite = 1;
        const mouth = sh.pos.clone().addScaledVector(sh.dir, 2.2);
        if (sh.prey.kind === 'player') {
          if (g.decoy && g.decoy.pos.distanceTo(mouth) < 3) { g.decoy.t = 0; this.setState(sh, 'recover', 2); break; }
          if (!p.dead && !g.cine && mouth.distanceTo(p.pos) < 2.2 + p.radius) {
            g.hurt(p.shellMax * 0.4 * L.armor, 'Тень', sh);
            g.hitstop = Math.max(g.hitstop || 0, 0.1); g.camera.shake = 0.9; g.juice?.glow(p.pos, '#ff3a1a', 4, 0.3);
            p.slowT = 1;
            g.camera.shake = 0.8;
            g.effects.burst(p.pos, '#ff3a2a', 26, 4, 0.5);
            sh.hunger = Math.max(0, sh.hunger - 0.35);
            this.afterMeal(sh);
            break;
          }
        } else if (sh.prey.o.alive && mouth.distanceTo(sh.prey.o.pos) < 3) {
          // съела другое существо: оно погибает, Тень сыта
          const o = sh.prey.o;
          if (sh.prey.kind === 'pack') g.life.damage(o, 999, true);
          else if (sh.prey.kind === 'kin') g.brood.hurtKin(o, 999, 'Тень');
          else g.houses.damage(o, 999, true);
          g.effects.burst(o.pos, '#ff3a2a', 30, 4, 0.6);
          sh.hunger = 0;
          this.afterMeal(sh);
          break;
        }
        if (sh.st <= 0) this.setState(sh, 'recover', 2);
        this.place(sh, dt, 26, 0);
        this.threaten(sh, dP);
        return;
      }
      case 'recover': {
        // промах: медленный разворот, жабры открыты
        target = sh.pos.clone().addScaledVector(sh.dir || new THREE.Vector3(0, 0, 1), 6); sp = 2; turn = 1;
        if (sh.st <= 0) { if (this.preyValid(sh)) this.setState(sh, 'stalk', 2); else { sh.prey = null; this.setState(sh, 'patrol', 0); } }
        break;
      }
      case 'eat':
        sp = 1.5; turn = 1;
        if (sh.st <= 0) { if (sh.hunger < 0.25) this.leave(sh); else this.setState(sh, 'recover', 1.5); }
        break;
      case 'leave':
        sp = 4; turn = 1.5;
        if (sh.st <= 0) { this.setState(sh, 'patrol', 0); this.newWander(sh); }
        break;
    }
    if (sh.flee > 0) { target = sh.pos.clone().add(sh.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(10)); sp = 8; }
    // курс
    const want = Math.atan2(target.x - sh.pos.x, target.z - sh.pos.z);
    let dd = want - sh.heading;
    while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
    sh.heading += Math.max(-dt * turn, Math.min(dt * turn, dd));
    sh.vel.set(Math.sin(sh.heading) * sp, 0, Math.cos(sh.heading) * sp);
    sh.pos.addScaledVector(sh.vel, dt);
    this.place(sh, dt, sp, dd);
    this.threaten(sh, dP);
  }

  place(sh, dt, sp, dd) {
    const g = this.g;
    // в укрытия не заходит
    if (SAFE.has(seaZoneAt(sh.pos.x, sh.pos.z))) {
      sh.pos.addScaledVector(sh.vel, -dt * 1.5);
      if (sh.state === 'charge') this.setState(sh, 'recover', 2);
      if (sh.state === 'stalk' && sh.prey?.kind !== 'player') { sh.prey = null; this.setState(sh, 'patrol', 0); }
    }
    const r = Math.hypot(sh.pos.x, sh.pos.z);
    if (r > 215) { sh.pos.x *= 215 / r; sh.pos.z *= 215 / r; }
    const floor = g.world.heightAt(sh.pos.x, sh.pos.z);
    const ty = sh.prey?.kind === 'player' && sh.state !== 'patrol' ? g.p.pos.y : floor + 7;
    sh.pos.y += (Math.max(floor + 2.5, ty) - sh.pos.y) * Math.min(1, dt * 1.5);
    sh.f.object.position.copy(sh.pos);
    sh.f.object.rotation.y = sh.heading;
    sh.f.update(dt, sp / 6, Math.max(-1, Math.min(1, dd)));
    const hunting = sh.state === 'stalk' || sh.state === 'windup' || sh.state === 'charge';
    sh.eyes.visible = hunting;
    sh.chasing = hunting && sh.prey?.kind === 'player';
    if (!hunting) sh.stripe.visible = false;
  }

  threaten(sh, dP) {
    const g = this.g;
    if (!sh.chasing) return;
    const level = sh.state === 'windup' || sh.state === 'charge' ? 1 : 0.6;
    if (!g.threat || dP < g.threat.dist) g.threat = { x: sh.pos.x, z: sh.pos.z, dist: dP, level };
  }

  afterMeal(sh) { this.setState(sh, 'eat', 1); sh.stripe.visible = false; }
  leave(sh) {
    sh.prey = null;
    this.setState(sh, 'leave', this.g.rng.float(60, 90));
    // уходит в глубину
    sh.wander.set(this.g.rng.float(-150, 150) * MAP_K, 0, this.g.rng.float(-200, -170) * MAP_K);
  }

  newWander(sh) {
    const g = this.g;
    // цветение планктона манит всех
    if (g.fauna?.bloom && g.rng.chance(0.5)) { sh.wander.copy(g.fauna.bloom.pos); return; }
    for (let i = 0; i < 10; i++) {
      const a = g.rng.float(0, 6.28), r = g.rng.float(40, 190) * MAP_K;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, zn = seaZoneAt(x, z);
      if (zn === 'open' || zn === 'abyss' || zn === 'bones') { sh.wander.set(x, 0, z); return; }
    }
  }

  // Тень убита: огромное тело тонет, на него сползаются падальщики
  killed(sh) {
    const g = this.g;
    g.fauna?.addCorpse(sh.f, sh.pos, 6, 120);
    g.world.scene.remove(sh.blob, sh.stripe);
    this.list = this.list.filter((x) => x !== sh);
    if (g.atk?.o === sh) g.atk = null;
  }
}
