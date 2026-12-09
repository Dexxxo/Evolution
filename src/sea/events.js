import * as THREE from 'three';
import { SEA, seaZoneAt } from './seaWorld.js';

// События моря: раз в 2–3 минуты море меняется на минуту, и привычная тактика перестаёт работать.
// — Течение: всех сносит в одну сторону; против него плыть тяжело, по нему — быстро.
// — Муть: видно только рядом; ты тоже незаметнее, но и Тень заметишь поздно.
// — Нерест: Дома собираются у своих кладок, своры идут их грабить — шанс заслужить долг.
// — Ночь: темно, светящиеся видны издалека, Тени смелеют и охотятся даже на взрослых.

const KINDS = ['current', 'murk', 'spawn', 'night'];
const TEXT = {
  current: ['Течение', 'Всё море сносит в одну сторону. По течению плыть быстро, против — тяжело'],
  murk: ['Муть', 'Со дна поднялся ил: видно только рядом. Тебя тоже не видно — но и Тень ты заметишь поздно'],
  spawn: ['Нерест', 'Дома собрались у своих кладок, и своры идут грабить. Отбей их — Дом будет в долгу'],
  night: ['Ночь', 'Стемнело. Тени смелеют и охотятся даже на взрослых. Держись укрытий'],
};

export class SeaEvents {
  constructor(g) {
    this.g = g;
    this.ev = null;
    this.t = 140;
    this.last = null;
    this.streak = new THREE.Vector3();
  }

  reset() {
    this.end(true);
    this.t = 120 + this.g.rng.float(0, 60);
  }

  update(dt) {
    const g = this.g;
    if (g.cine) return;
    if (!this.ev) {
      this.t -= dt;
      if (this.t <= 0) this.begin(g.rng.pick(KINDS.filter((k) => k !== this.last)));
      return;
    }
    const e = this.ev;
    e.t -= dt;
    if (e.t <= 0) { this.end(); return; }
    if (e.kind === 'current') this.current(dt, e);
    if (e.kind === 'spawn') this.spawning(dt, e);
  }

  begin(kind) {
    const g = this.g;
    this.last = kind;
    const e = this.ev = { kind, t: kind === 'night' ? 75 : 55 };
    const [title, text] = TEXT[kind];
    g.hud.toast(title, 3);
    setTimeout(() => g.hud.showHint(text, 6), 900);
    g.audio.tone?.(kind === 'night' ? 110 : 220, 1.2, 'sine', 0.05, 0.6);
    g.news(`${title} в море`);
    if (kind === 'current') { const a = g.rng.float(0, 6.28); e.dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); }
    if (kind === 'murk') { g.world.murk = 1; g.evHidden = 0.6; }
    if (kind === 'night') { g.world.night = 1; g.night = true; }
    if (kind === 'spawn') {
      g.houses.spawning = true;
      // своры идут к кладкам Домов
      const nests = g.houses.nests.filter((n) => n.alive && n.key !== 'tzarra');
      g.life.packs.forEach((pk, i) => {
        const n = nests[i % nests.length];
        if (!n || pk.mode === 'flee') return;
        pk.mode = 'raid'; pk.raid = { pos: n.pos, hatched: false, fake: true, key: n.key };
      });
    }
  }

  end(silent) {
    const g = this.g, e = this.ev;
    this.ev = null;
    this.t = 120 + g.rng.float(0, 70);
    g.world.murk = 0; g.world.night = 0; g.night = false; g.evHidden = 1;
    if (silent) { g.world.murkK = 0; g.world.nightK = 0; for (const id of ['nightShade', 'murkShade']) { const el = document.getElementById(id); if (el) el.style.opacity = 0; } }
    if (g.houses) g.houses.spawning = false;
    for (const pk of g.life?.packs || []) if (pk.raid?.fake) { pk.raid = null; pk.mode = 'roam'; }
    if (e && !silent) g.hud.toast(e.kind === 'night' ? 'Рассвет' : 'Море успокоилось', 2.2);
  }

  // течение сносит игрока, своры, Дома и мальков; пузырьки-полосы показывают направление
  current(dt, e) {
    const g = this.g, d = e.dir, k = 2.2 * dt;
    const push = (pos) => { pos.x += d.x * k; pos.z += d.z * k; };
    push(g.p.pos);
    for (const pk of g.life.packs) for (const m of pk.members) if (m.alive) push(m.pos);
    for (const m of g.houses.members) if (m.alive) push(m.pos);
    for (const c of g.brood.clutches) if (c.hatched) for (const m of c.fry) if (m.alive) push(m.pos);
    e.fxT = (e.fxT || 0) - dt;
    if (e.fxT <= 0) {
      e.fxT = 0.12;
      const p = g.p.pos;
      for (let i = 0; i < 2; i++) {
        this.streak.set(p.x + g.rng.float(-12, 12), p.y + g.rng.float(-2, 4), p.z + g.rng.float(-12, 12));
        g.effects.arc(this.streak, d, '#cfefff', 4, 0.4, 0.12);
      }
    }
  }

  // нерест: Дома держатся у кладок
  spawning(dt, e) {
    const g = this.g;
    for (const m of g.houses.members) {
      if (!m.alive || m.hunter || m.chase) continue;
      const n = g.houses.nests.find((x) => x.key === m.key);
      if (n && m.wander.distanceTo(n.pos) > 6) m.wander.set(n.pos.x + g.rng.float(-4, 4), 0, n.pos.z + g.rng.float(-4, 4));
    }
  }

  line() { return this.ev ? `${TEXT[this.ev.kind][0]} · ещё ${Math.ceil(this.ev.t)} с` : ''; }
}
