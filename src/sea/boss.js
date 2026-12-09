import * as THREE from 'three';
import { FishBody } from './fishBody.js';
import { SEA, seaZoneAt } from './seaWorld.js';

// Седая Тень — финал эпизода 4. Старейшая из Теней, живёт у Рифа Костей.
// Её не прокусить — размер 8. Но у неё одна слабость: бросок вслепую.
// Если увернуться так, чтобы она врезалась в рёбра Тхаракса, она застревает,
// жабры раскрываются, и укус бьёт в полторы силы. Со второй половины — злее и быстрее.

const SAFE = new Set(['reef', 'kelp', 'shallows']);

export class GreyShadow {
  constructor(g) {
    this.g = g;
    this.alive = false;
    this.kind = 'boss';
  }

  spawn() {
    const g = this.g, w = g.world, Z = SEA.zones.bones;
    if (this.f) this.remove();
    const f = new FishBody('hunter', { top: '#8a9298', belly: '#d8dcdc', stripe: '#3a3e42', fin: '#6a7278', features: ['teeth', 'fangs'] });
    f.setScale(4.4);
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3a1a').multiplyScalar(3) });
    const eyes = new THREE.Group();
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), eyeMat); e.position.copy(f.surf(0.12, s > 0 ? 0.35 : Math.PI - 0.35, 0.9)); eyes.add(e); }
    f.root.add(eyes);
    // жабры: светятся, когда открыты
    this.gillMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4a3a').multiplyScalar(2.5), transparent: true, opacity: 0 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const gm = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.16), this.gillMat);
      gm.position.copy(f.surf(0.22 + i * 0.035, s > 0 ? Math.PI / 2 : -Math.PI / 2, 1.02));
      gm.rotation.y = s * Math.PI / 2;
      f.root.add(gm);
    }
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.4, depthWrite: false }));
    stripe.rotation.x = -Math.PI / 2; stripe.visible = false;
    w.scene.add(f.object, stripe);
    const pos = new THREE.Vector3(Z.x - 30, 0, Z.z + 20);
    pos.y = w.heightAt(pos.x, pos.z) + 6;
    Object.assign(this, { f, stripe, pos, vel: new THREE.Vector3(), heading: 0, state: 'lurk', st: 0, hp: 900, hpMax: 900, size: 8, R: 4.4, alive: true, stuck: 0, dir: new THREE.Vector3(), orbit: 0, said: {} });
    this.bar(true);
  }

  remove() {
    const w = this.g.world;
    if (!this.f) return;
    w.scene.remove(this.f.object, this.stripe);
    this.f.dispose();
    this.f = null;
    this.alive = false;
    this.bar(false);
  }

  bar(on) {
    const el = document.getElementById('bossBar');
    if (el) el.classList.toggle('on', on);
  }

  get rage() { return this.hp < this.hpMax * 0.5; }

  update(dt) {
    if (!this.alive) return;
    const g = this.g, p = g.p, sh = this;
    const zP = seaZoneAt(p.pos.x, p.pos.z);
    const toP = new THREE.Vector3(p.pos.x - sh.pos.x, 0, p.pos.z - sh.pos.z);
    const dP = toP.length();
    sh.st -= dt;
    let target = null, sp = 6, ty = p.pos.y;
    if (sh.stuck > 0) {
      sh.stuck -= dt;
      sh.vel.multiplyScalar(0.8);
      this.gillMat.opacity = 0.6 + 0.4 * Math.sin(g.world.time * 10);
      sh.f.state.hurt = Math.max(sh.f.state.hurt, 0.2);
      if (sh.stuck <= 0) {
        sh.state = 'circle'; sh.st = 1.5; this.gillMat.opacity = 0; g.hud.toast('Седая Тень вырвалась', 1.8);
        // вырываясь, бьёт хвостом всех рядом
        g.juice.wave(sh.pos, '#ff6a4a', 12, 0.5, 0.2);
        if (dP < 9 && !p.dead) { p.vel.addScaledVector(toP.clone().normalize(), 18); g.hurt(p.shellMax * 0.2, 'Седая Тень', sh); g.camera.shake = 0.9; }
      }
    } else {
      this.gillMat.opacity = Math.max(0, this.gillMat.opacity - dt * 2);
      const safe = SAFE.has(zP) || p.dead;
      if (sh.state === 'lurk') {
        // ждёт у Костей; выходит, когда игрок близко
        target = new THREE.Vector3(SEA.zones.bones.x + Math.cos(g.world.time * 0.2) * 30, 0, SEA.zones.bones.z + Math.sin(g.world.time * 0.2) * 30);
        sp = 4; ty = g.world.heightAt(sh.pos.x, sh.pos.z) + 6;
        if (!safe && dP < 45) { sh.state = 'circle'; sh.st = 3; this.intro(); }
      } else if (safe) {
        sh.state = 'lurk'; sh.stripe.visible = false;
        if (!sh.said.safe) { sh.said.safe = true; g.hud.toast('Седая Тень не идёт за тобой в укрытие', 2.2); }
      } else if (sh.state === 'circle') {
        sh.orbit += dt * 0.45;
        target = new THREE.Vector3(p.pos.x + Math.cos(sh.orbit) * 17, 0, p.pos.z + Math.sin(sh.orbit) * 17);
        sp = 9;
        if (sh.st <= 0) { sh.state = 'windup'; sh.st = sh.rage ? 0.75 : 1.1; }
      } else if (sh.state === 'windup') {
        // красная полоса: куда будет бросок
        sh.dir.copy(toP).normalize();
        target = sh.pos.clone().sub(sh.dir); sp = 1.5;
        const len = 30;
        sh.stripe.visible = true;
        sh.stripe.position.set(sh.pos.x + sh.dir.x * len / 2, g.world.heightAt(sh.pos.x, sh.pos.z) + 0.3, sh.pos.z + sh.dir.z * len / 2);
        sh.stripe.scale.set(3.2, len, 1);
        sh.stripe.rotation.z = Math.atan2(sh.dir.x, sh.dir.z);
        sh.stripe.material.opacity = 0.2 + 0.3 * Math.abs(Math.sin(g.world.time * 16));
        sh.f.state.bite = Math.max(sh.f.state.bite, 0.8);
        if (sh.st <= 0) { g.juice.wave(sh.pos, '#ff3a1a', 6, 0.4, 0.2); sh.state = 'charge'; sh.st = 1.3; sh.stripe.visible = false; sh.heading = Math.atan2(sh.dir.x, sh.dir.z); g.audio.tone?.(70, 0.6, 'sawtooth', 0.07, 0.5); }
      } else if (sh.state === 'charge') {
        // бросок по прямой: не сворачивает
        sh.vel.set(sh.dir.x * 30, 0, sh.dir.z * 30);
        sh.f.state.bite = 1;
        if (this.hitRibs()) {
          sh.stuck = sh.rage ? 4.5 : 6; sh.state = 'stuck'; sh.vel.set(0, 0, 0);
          g.camera.shake = 1;
          g.juice.wave(sh.pos, '#ffffff', 10, 0.6, 0.25); g.juice.wave(sh.pos, '#ffd8a0', 18, 1, 0.1); g.juice.glow(sh.pos, '#ffd8a0', 6, 0.5); g.hitstop = 0.12;
          g.effects.burst(sh.pos, '#e8e0d0', 40, 5, 0.6, 1.4);
          g.hud.toast('Застряла в рёбрах! Жабры открыты — кусай!', 2.6);
          g.audio.tone?.(55, 1, 'square', 0.08, 0.4);
        } else {
          const mouth = sh.pos.clone().addScaledVector(sh.dir, 3);
          if (!p.dead && mouth.distanceTo(p.pos) < 2.8 + p.radius && !sh.bit) {
            sh.bit = true;
            g.hurt(p.shellMax * (sh.rage ? 0.5 : 0.4), 'Седая Тень', sh);
            p.vel.addScaledVector(sh.dir, 14);
            g.effects.burst(p.pos, '#ff3a2a', 26, 4, 0.5);
          }
          if (sh.st <= 0) { sh.state = 'circle'; sh.st = sh.rage ? 1.6 : 2.6; sh.bit = false; if (!sh.said.ribs) { sh.said.ribs = true; g.hud.showHint('Не прокусить! Встань так, чтобы между тобой и ней были рёбра Тхаракса, и увернись от броска — она врежется', 7); } }
        }
      }
    }
    if (target) {
      const want = Math.atan2(target.x - sh.pos.x, target.z - sh.pos.z);
      let dd = want - sh.heading;
      while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      sh.heading += Math.max(-dt * 2.2, Math.min(dt * 2.2, dd));
      const k = Math.min(1, Math.hypot(target.x - sh.pos.x, target.z - sh.pos.z) / 4);
      sh.vel.x += (Math.sin(sh.heading) * sp * k - sh.vel.x) * Math.min(1, dt * 2);
      sh.vel.z += (Math.cos(sh.heading) * sp * k - sh.vel.z) * Math.min(1, dt * 2);
    }
    sh.pos.addScaledVector(sh.vel, dt);
    const r = Math.hypot(sh.pos.x, sh.pos.z);
    if (r > SEA.radius - 25) { sh.pos.x *= (SEA.radius - 25) / r; sh.pos.z *= (SEA.radius - 25) / r; }
    if (sh.state !== 'charge' && !sh.stuck && SAFE.has(seaZoneAt(sh.pos.x, sh.pos.z))) sh.pos.addScaledVector(sh.vel, -dt * 1.5);
    const floor = g.world.heightAt(sh.pos.x, sh.pos.z);
    sh.pos.y += (Math.max(floor + 2.5, ty) - sh.pos.y) * Math.min(1, dt * 2);
    sh.f.object.position.copy(sh.pos);
    sh.f.object.rotation.y = sh.heading;
    sh.f.update(dt, sh.vel.length() / 8, 0);
    if (!g.threat || dP < g.threat.dist) g.threat = { x: sh.pos.x, z: sh.pos.z, dist: dP, level: sh.state === 'lurk' ? 0.3 : 0.9, boss: true, near: 20 };
    this.updateBar();
  }

  // врезалась ли в кости Тхаракса
  hitRibs() {
    const sh = this;
    const head = sh.pos.clone().addScaledVector(sh.dir, 2.2);
    for (const s of this.g.world.solids) {
      if (!s.bone) continue;
      const dx = head.x - s.x, dz = head.z - s.z, dy = head.y - s.y0;
      const min = s.r + 1.6;
      if (dx * dx + dz * dz < min * min && Math.abs(dy) < min + 1.5) return true;
    }
    return false;
  }

  intro() {
    const g = this.g;
    if (this.said.intro) return;
    this.said.intro = true;
    g.say('Тзарра', '#4fe08a', 'Это она. Седая. Её не прокусить — заманивай в рёбра Тхаракса!');
    g.audio.tone?.(48, 2, 'sawtooth', 0.07, 0.4);
  }

  // урон: только застрявшую можно ранить по-настоящему
  damage(n) {
    const g = this.g;
    if (!this.alive) return;
    this.hp -= n;
    this.f.state.hurt = 1;
    if (!this.said.half && this.rage) { this.said.half = true; g.hud.toast('Седая Тень в ярости: бросается чаще', 2.4); }
    if (this.hp <= 0) this.die();
  }

  die() {
    const g = this.g, e = g.lineage.era2;
    this.alive = false;
    this.stripe.visible = false;
    const body = new FishBody('hunter', { top: '#8a9298', belly: '#d8dcdc', stripe: '#3a3e42', fin: '#6a7278' });
    body.setScale(4.4); g.world.scene.add(body.object);
    g.fauna?.addCorpse(body, this.pos, 6, 120);
    g.effects.burst(this.pos, '#ffffff', 60, 6, 0.8, 2);
    g.effects.ring(this.pos, '#ffe08a', 80, 12, 1);
    g.juice.kill(this.pos, '#ffe08a', 3); g.hitstop = 0.25; g.camera.shake = 1.2;
    this.f.object.visible = false;
    this.bar(false);
    e.greyDead = true;
    g.eat({ sat: 40, dna: 60, grow: 40 });
    for (const k of ['garr', 'silve', 'ardan', 'tzarra']) g.houses.change(k, 15);
    g.lineage.era2.blood = (g.lineage.era2.blood || 0) + 4;
    g.hud.toast('Седая Тень повержена', 4);
    g.news('Победила Седую Тень');
    setTimeout(() => g.say('Тзарра', '#4fe08a', 'Сто поколений мы прятались от неё. Твой род — первый, кто не прятался.'), 2500);
  }

  updateBar() {
    const el = document.getElementById('bossBar');
    if (!el) return;
    const k = Math.max(0, this.hp / this.hpMax);
    const key = k.toFixed(3) + (this.stuck > 0);
    if (key === this.barKey) return;
    this.barKey = key;
    el.querySelector('i').style.width = (k * 100).toFixed(1) + '%';
    el.classList.toggle('weak', this.stuck > 0);
  }

  target(p) { return this.alive && this.state !== 'lurk' ? { o: this, bias: this.stuck > 0 ? 8 : 1 } : null; }
}
