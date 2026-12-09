import * as THREE from 'three';
import { SEA } from './seaWorld.js';

// Эпизод 4 «Новое тело»: сценки в море (К-06, К-07) и цели эпизода.
// Сценка идёт прямо в мире моря: камера свободна, рыба не управляется и неуязвима.

const sm = (x) => x * x * (3 - 2 * x);
const k = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

export class SeaStory {
  constructor({ sea, cine, audio, hud, lines, blocked, onEpisodeDone }) {
    this.blocked = blocked || (() => false);
    this.sea = sea;
    this.cine = cine;
    this.audio = audio;
    this.hud = hud;
    this.lines = lines;
    this.onEpisodeDone = onEpisodeDone;
    this.active = null;
    this.el = document.getElementById('goal');
  }

  get e() { return this.sea.lineage.era2; }

  // ---------- проигрыватель ----------
  run(scene) {
    const s = this.sea, cam = s.camera;
    return new Promise((resolve) => {
      s.cine = true;
      s.p.god = true;
      cam.free = true;
      this.hud.show(false);
      this.active = { ...scene, t: 0, next: 0, resolve, done: false };
      this.cine.begin(() => this.finish());
    });
  }

  finish() {
    const a = this.active, s = this.sea;
    if (!a || a.done) return;
    a.done = true;
    a.end?.();
    this.cine.end();
    this.active = null;
    s.cine = false;
    s.p.god = false;
    s.camera.free = false;
    s.camera.snap(s.p.pos);
    this.hud.show(true);
    a.resolve();
  }

  update(dt) {
    const a = this.active;
    if (a) {
      a.t += dt;
      while (a.next < a.steps.length && a.steps[a.next].t <= a.t) { a.steps[a.next].fn(); a.next++; }
      a.update?.(a.t, dt);
      if (a.t >= a.length) this.finish();
      return;
    }
    this.checkGoals();
  }

  // ---------- К-06 «Новое тело» ----------
  // Камера опускается от светлой поверхности сквозь лучи к спящей на песке рыбе.
  // Вдали проходит огромная Тень. Рыба просыпается и разворачивается к открытому морю.
  k06() {
    const s = this.sea, cam = s.camera.cam, p = s.p, L = this.lines.k06;
    const c0 = p.pos.clone();
    const floor = s.world.heightAt(c0.x, c0.z);
    p.pos.y = floor + 0.9;
    const h0 = p.heading;
    // Тень проплывает по дальнему краю кадра
    const sh = s.shadows[0];
    const shStart = c0.clone().add(new THREE.Vector3(-70, 0, -62)), shEnd = c0.clone().add(new THREE.Vector3(70, 0, -72));
    const look = new THREE.Vector3();
    return this.run({
      length: 17,
      steps: [
        { t: 0.3, fn: () => this.audio.bell?.(330, 0.04) },
        { t: 2.5, fn: () => this.cine.say(L.voice1, 'Голос') },
        { t: 6.8, fn: () => this.cine.say(L.voice2, 'Голос') },
        { t: 7.2, fn: () => this.audio.tone?.(55, 2.5, 'sine', 0.06, 0.8) },
        { t: 11.5, fn: () => this.cine.say(null) },
        { t: 12, fn: () => { s.fish.state.bite = 1; s.effects.burst(p.pos, '#d8f6ff', 16, 2, 0.4); this.audio.bell?.(523, 0.04); } },
        { t: 13.5, fn: () => this.cine.say(L.voice3, 'Голос') },
      ],
      update: (t, dt) => {
        // рыба дремлет на песке, потом поднимается
        const wake = sm(k(t, 11.5, 15));
        p.pos.y = floor + 0.9 + wake * 2.6;
        p.heading = h0 + Math.sin(t * 0.3) * 0.1 * (1 - wake);
        s.fish.object.rotation.z = (1 - wake) * 0.35;
        // Тень
        const ks = k(t, 5, 13);
        if (sh) {
          sh.pos.lerpVectors(shStart, shEnd, ks);
          sh.pos.y = s.world.heightAt(sh.pos.x, sh.pos.z) + 15;
          sh.heading = Math.atan2(shEnd.x - shStart.x, shEnd.z - shStart.z);
          sh.chasing = false;
        }
        // камера: от поверхности вниз к рыбе
        const d = sm(k(t, 0, 11));
        const top = new THREE.Vector3(c0.x + 6, SEA.surfaceY - 2, c0.z + 26);
        // сбоку и чуть сзади: виден весь силуэт рыбы
        const near = new THREE.Vector3(c0.x + Math.sin(h0 + Math.PI * 0.62) * 8, floor + 3.8, c0.z + Math.cos(h0 + Math.PI * 0.62) * 8);
        cam.position.lerpVectors(top, near, d);
        const lookTop = c0.clone().add(new THREE.Vector3(0, 0, -8));
        look.lerpVectors(lookTop, p.pos, d);
        if (t > 6 && t < 12) look.lerp(sh ? sh.pos : look, 0.25 * Math.sin(k(t, 6, 12) * Math.PI));
        cam.lookAt(look);
      },
      end: () => { s.fish.object.rotation.z = 0; p.pos.y = floor + 3.5; this.e.k06 = true; },
    });
  }

  // ---------- К-07 «Риф Костей» ----------
  // Тзарра у черепа Тхаракса. Камера медленно проходит вдоль рёбер.
  k07() {
    const s = this.sea, cam = s.camera.cam, L = this.lines.k07;
    const tz = s.houses.tzarra();
    const bones = s.world.bones;
    bones.updateMatrixWorld(true);
    const P = (x, y, z) => bones.localToWorld(new THREE.Vector3(x, y, z));
    const camA = P(12, 24, 38), camB = P(-22, 13, 36), camC = P(-70, 7.5, 40);
    const lookA = P(0, 6, 0), lookB = P(-42, 5, 10);
    const look = new THREE.Vector3();
    const name = s.houseNames?.tzarra || 'Тзарра';
    s.p.pos.copy(P(-44, 0, 31));
    const tzAt = this.sea.houses.tzarraSpot.clone(); tzAt.y = s.world.heightAt(tzAt.x, tzAt.z) + 3.2; s.p.pos.y = s.world.heightAt(s.p.pos.x, s.p.pos.z) + 3.5;
    s.p.heading = Math.atan2(tz.pos.x - s.p.pos.x, tz.pos.z - s.p.pos.z);
    return this.run({
      length: 25,
      steps: [
        { t: 0.5, fn: () => this.audio.bell?.(262, 0.05) },
        { t: 3, fn: () => this.cine.say(L[0], name) },
        { t: 8, fn: () => this.cine.say(L[1], name) },
        { t: 13, fn: () => this.cine.say(L[2], name) },
        { t: 18.5, fn: () => { this.cine.say(L[3], name); this.audio.bell?.(392, 0.04); } },
        { t: 24, fn: () => this.cine.say(null) },
      ],
      update: (t) => {
        const a = sm(k(t, 0, 10)), b = sm(k(t, 10, 18));
        cam.position.lerpVectors(camA, camB, a).lerp(camC, b);
        look.lerpVectors(lookA, lookB, a).lerp(tz.pos, b);
        cam.lookAt(look);
        // Тзарра поворачивается к гостье
        // Тзарра неподвижно висит у черепа и поворачивается к гостье
        tz.pos.copy(tzAt); tz.vel.set(0, 0, 0);
        if (t > 12) tz.heading += (Math.atan2(s.p.pos.x - tz.pos.x, s.p.pos.z - tz.pos.z) - tz.heading) * 0.03;
        tz.f.object.position.copy(tz.pos); tz.f.object.rotation.y = tz.heading;
      },
      end: () => {
        this.e.k07 = true;
        s.houses.change('tzarra', 10);
        s.houses.greeted.add('tzarra');
      },
    });
  }

  // ---------- цели эпизода ----------
  goals() {
    const e = this.e, G = this.lines.goals;
    return [
      { done: !!e.grown, text: G.grow },
      { done: !!e.laid, text: G.lay },
      { done: !!e.hallSeen, text: G.heir },
      { done: !!e.k07, text: G.tzarra },
      { done: !!e.greyDead, text: G.boss },
    ];
  }

  checkGoals() {
    const s = this.sea, e = this.e;
    if (!s.p || s.p.dead || s.cine || this.blocked()) return;
    if (!e.grown && s.p.size >= 2) e.grown = true;
    if (!e.laid && s.stats.clutches > 0) e.laid = true;
    // Тзарра у Рифа Костей
    const tz = s.houses.tzarra();
    if (!e.k07 && tz && tz.alive && s.p.pos.distanceTo(tz.pos) < 18 && !this.busy) {
      this.busy = true;
      this.k07().then(() => { this.busy = false; });
      return;
    }
    const gs = this.goals();
    const left = gs.filter((g) => !g.done);
    if (this.el) {
      const show = !e.ep4done && left.length;
      this.el.classList.toggle('hidden', !show);
      if (show) {
        const ql = this.sea.quests?.line(), el2 = this.sea.events?.line();
        const txt = `${gs.length - left.length + 1}/${gs.length} · ${left[0].text}` + (ql ? '\n' + ql : '') + (el2 ? '\n◆ ' + el2 : '');
        if (this.el.lastChild.textContent !== txt) this.el.lastChild.textContent = txt;
      }
    }
    if (!left.length && !e.ep4done && !this.busy) {
      e.ep4done = true;
      this.onEpisodeDone?.();
    }
  }
}
