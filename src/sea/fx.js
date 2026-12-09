import * as THREE from 'three';

// Эффекты боя и роста: каждое действие чувствуется.
// — числа урона над целью (золотые — твой укус, серые «слабо» — цель слишком крупная,
//   красные — урон по тебе, зелёные — ДНК);
// — красная вспышка по краям экрана при ранении, сильнее при большом уроне;
// — короткая «заморозка кадра» на сильных ударах;
// — рост мутации: тело светится, камера подплывает, искры вьются вокруг.

const POOL = 24;

export class SeaFx {
  constructor(g) {
    this.g = g;
    this.layer = document.getElementById('fxLayer');
    this.nums = [];
    for (let i = 0; i < POOL; i++) {
      const el = document.createElement('span');
      el.className = 'fxn';
      this.layer?.appendChild(el);
      this.nums.push({ el, t: 0, T: 1, pos: new THREE.Vector3(), dy: 0 });
    }
    this.next = 0;
    this.hit = 0;
    this.hitEl = document.getElementById('hitFlash');
    this.v = new THREE.Vector3();
    this.growT = 0;
  }

  // число над точкой мира
  num(pos, text, cls, big = 1, color) {
    const n = this.nums[this.next]; this.next = (this.next + 1) % POOL;
    n.pos.copy(pos); n.pos.x += (Math.random() - 0.5) * 0.6; n.pos.y += 0.4;
    n.t = n.T = cls === 'weak' ? 0.8 : 1.1;
    n.el.textContent = text;
    n.el.className = 'fxn on ' + cls;
    n.el.style.fontSize = Math.round(15 * big) + 'px';
    n.el.style.color = color || '';
  }

  // твой удар по цели: число и дуга челюстей
  dealt(o, dmg, k, dir) {
    const g = this.g;
    if (k < 0.1) this.num(o.pos, 'слабо', 'weak');
    else this.num(o.pos, String(Math.max(1, Math.round(dmg))), 'out', Math.min(1.7, 0.9 + dmg / 25));
    if (dir) g.effects.arc(o.pos.clone().addScaledVector(dir, -0.3), dir, k < 0.1 ? '#b8c8d0' : '#ffffff', 12, 0.7 + (o.R || 0.6) * 0.4, 0.28);
    if (k >= 1 && dmg >= 12) this.stop(0.06);
  }

  // урон по тебе
  taken(n) {
    const g = this.g, p = g.p;
    if (n < 0.5) return;
    this.num(p.pos, '−' + Math.round(n), 'in', Math.min(1.8, 1 + n / 20));
    this.hit = Math.min(1, this.hit + 0.35 + n / p.shellMax * 2.5);
    if (n / p.shellMax > 0.2) this.stop(0.09);
  }

  gain(pos, dna) { if (dna >= 3) this.num(pos, '+' + Math.round(dna) + ' ДНК', 'gain', 0.85); }

  // заморозка кадра: на миг всё почти встаёт — удар ощущается весомым
  stop(t) { this.g.hitstop = Math.max(this.g.hitstop || 0, t); }

  // рост мутации
  grow(name) {
    const g = this.g;
    this.growT = 2.2;
    g.fish.state.grow = 1;
    g.effects.ring(g.p.pos, '#7ff7ff', 50, 6, 0.6);
    g.effects.burst(g.p.pos, '#ffffff', 26, 4, 0.4, 1.2);
    g.audio.grow?.();
    if (name) g.hud.toast('Выросло: ' + name, 2.6);
  }

  update(dt) {
    const g = this.g, cam = g.camera.cam;
    const W = innerWidth, H = innerHeight;
    for (const n of this.nums) {
      if (n.t <= 0) continue;
      n.t -= dt;
      if (n.t <= 0) { n.el.classList.remove('on'); continue; }
      const k = 1 - n.t / n.T;
      this.v.copy(n.pos); this.v.y += k * 1.0;
      this.v.project(cam);
      if (this.v.z > 1) { n.el.style.opacity = '0'; continue; }
      const x = (this.v.x * 0.5 + 0.5) * W, y = (-this.v.y * 0.5 + 0.5) * H;
      n.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(k < 0.15 ? 0.6 + k * 3 : 1).toFixed(2)})`;
      n.el.style.opacity = (k > 0.6 ? (1 - k) / 0.4 : 1).toFixed(2);
    }
    // красные края экрана
    this.hit = Math.max(0, this.hit - dt * 1.1);
    const low = g.p && !g.p.dead && g.p.shell < g.p.shellMax * 0.3 ? 0.25 + 0.12 * Math.sin(g.world.time * 5) : 0; // мало оболочки — края пульсируют
    const v = Math.max(this.hit, low);
    if (this.hitEl && Math.abs((this.lastHit || 0) - v) > 0.01) { this.hitEl.style.opacity = v.toFixed(3); this.lastHit = v; }
    // рост мутации: искры по спирали вокруг рыбы
    if (this.growT > 0) {
      this.growT -= dt;
      const p = g.p.pos, a = g.world.time * 7;
      for (let i = 0; i < 2; i++) {
        const b = a + i * Math.PI;
        g.effects.burst(new THREE.Vector3(p.x + Math.cos(b) * 1.6, p.y + (2.2 - this.growT) * 0.8 - 0.6, p.z + Math.sin(b) * 1.6), i ? '#ffe08a' : '#7ff7ff', 1, 0.3, 0.35, 0.7);
      }
    }
  }
}
