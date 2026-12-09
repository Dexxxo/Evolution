import * as THREE from 'three';

// Поручения Домов: каждый Дом просит о своём, по характеру. Выполнила — Долг и ДНК.
// Работает в обеих эпохах: всё, что зависит от мира, даёт адаптер A.
//
// Типы поручений:
//   kill    — убить N существ нужного вида (near: только рядом с домом дающего);
//   collect — съесть N еды нужного вида и вернуться к дающему;
//   fetch   — найти вещь в указанном месте и принести дающему;
//   deliver — доплыть до точки и поделиться едой (сытость);
//   betray  — укусить рыбу/клетку другого Дома (тёмная сделка Моргов).
//
// Адаптер A: { scene, effects, hud, audio, store(), player(), giver(key) -> {pos, say(text)} | null,
//   home(key) -> Vector3, spot(name) -> {x, z}, y(x, z), rel(key), change(key, d), reward(dna), feedOut(n) -> bool,
//   title(key), color(key), blocked() }

const OFFER_R = 8, RETURN_R = 5, PICK_R = 2.2, COOLDOWN = 90;

export class Quests {
  constructor(A, defs) {
    this.A = A;
    this.defs = defs;  // { key: [def, ...] }
    this.item = null;  // меш вещи/цели на карте
    this.scanT = 0;
    this.cd = {};      // перерыв между поручениями одного Дома (не сохраняется)
  }

  get st() { return this.A.store(); }

  // ---------- кадр ----------
  update(dt) {
    const A = this.A, st = this.st, p = A.player();
    if (!p || p.dead || A.blocked()) return;
    this.animItem(dt);
    const q = st.active;
    if (q) { this.progress(q, p); return; }
    this.scanT -= dt;
    if (this.scanT > 0) return;
    this.scanT = 0.5;
    // предложение: подплыла к дающему, у которого есть поручение
    const now = A.time();
    for (const key of Object.keys(this.defs)) {
      if ((this.cd[key] || 0) > now) continue;
      if (key !== 'morg' && A.rel(key) <= -50) continue;
      const g = A.giver(key);
      if (!g || g.pos.distanceTo(p.pos) > OFFER_R) continue;
      const list = this.defs[key].filter((d) => !d.need || A.has(d.need));
      if (!list.length) continue;
      const n = (st.count?.[key] || 0);
      this.start(key, list[n % list.length], g);
      return;
    }
  }

  start(key, def, g) {
    const A = this.A, st = this.st;
    st.active = { key, id: def.id, n: 0, have: false, spot: null };
    if (def.spot) { const s = A.spot(def.spot); st.active.spot = { x: s.x, z: s.z }; }
    g.say(def.ask);
    A.hud.toast(`Поручение · ${A.title(key)}`, 2.6);
    A.audio.tone?.(520, 0.3, 'sine', 0.04, 1.3);
    if (!st.saidHow) { st.saidHow = true; setTimeout(() => A.hud.showHint('Дома дают поручения. Что сделать — написано в «Цели» справа, место отмечено на карте. Выполнишь — Дом будет в долгу', 7), 1500); }
    this.buildItem();
  }

  def(q) { return (this.defs[q.key] || []).find((d) => d.id === q.id); }

  progress(q, p) {
    const A = this.A, d = this.def(q);
    if (!d) { this.st.active = null; return; }
    if (d.type === 'fetch' && !q.have && q.spot && Math.hypot(p.pos.x - q.spot.x, p.pos.z - q.spot.z) < PICK_R + p.radius) {
      q.have = true;
      A.effects.burst(p.pos, '#ffe9a0', 24, 3, 0.4);
      A.hud.toast('Нашла! Теперь отнеси', 2.2);
      this.removeItem();
    }
    if (d.type === 'deliver' && q.spot && Math.hypot(p.pos.x - q.spot.x, p.pos.z - q.spot.z) < PICK_R + 1 + p.radius) {
      if (A.feedOut(20)) { A.effects.burst(p.pos, '#ff9ab8', 24, 3, 0.4); this.complete(q); }
      else if (!this.saidHungry) { this.saidHungry = true; A.hud.showHint('Мало сытости, чтобы поделиться. Поешь и вернись', 3); }
      return;
    }
    // вернуться к дающему
    const back = (d.type === 'fetch' && q.have) || (d.type === 'collect' && q.n >= d.n);
    if (back) {
      const g = A.giver(q.key);
      if (g && g.pos.distanceTo(p.pos) < RETURN_R) this.complete(q);
    }
  }

  complete(q) {
    const A = this.A, d = this.def(q), st = this.st;
    st.active = null;
    this.cd[q.key] = A.time() + COOLDOWN;
    st.count = st.count || {}; st.count[q.key] = (st.count[q.key] || 0) + 1;
    this.removeItem();
    A.change(q.key, d.rel ?? 20);
    A.reward(d.dna ?? 12);
    const g = A.giver(q.key);
    if (g && d.thanks) g.say(d.thanks);
    A.hud.toast(`Поручение выполнено · ${A.title(q.key)}`, 2.8);
    A.effects.ring(A.player().pos, A.color(q.key), 40, 5, 0.5);
    A.audio.tone?.(784, 0.5, 'sine', 0.05, 1.4);
    A.news?.(`Выполнила поручение Дома ${A.title(q.key)}`);
    if (d.onDone) d.onDone();
  }

  // ---------- события мира ----------
  onKill(kind, o) {
    const q = this.st.active, d = q && this.def(q);
    if (!d || d.type !== 'kill' || !d.kinds.includes(kind)) return;
    if (d.near) { const h = this.A.home(q.key); if (!h || Math.hypot(o.pos.x - h.x, o.pos.z - h.z) > d.near) return; }
    q.n++;
    this.A.hud.toast(`${d.short}: ${Math.min(q.n, d.n)}/${d.n}`, 1.8);
    if (q.n >= d.n) this.complete(q);
  }

  onEat(kind) {
    const q = this.st.active, d = q && this.def(q);
    if (!d || d.type !== 'collect' || d.food !== kind || q.n >= d.n) return;
    q.n++;
    if (q.n >= d.n) this.A.hud.toast('Готово. Возвращайся к ' + this.A.title(q.key), 2.4);
  }

  onBite(houseKey) {
    const q = this.st.active, d = q && this.def(q);
    if (!d || d.type !== 'betray' || d.victim !== houseKey) return;
    this.complete(q);
  }

  // ---------- вывод ----------
  line() {
    const q = this.st.active, d = q && this.def(q);
    if (!d) return '';
    let s = d.short;
    if (d.type === 'kill') s += ` ${q.n}/${d.n}`;
    if (d.type === 'collect') s += q.n >= d.n ? ' — вернись' : ` ${q.n}/${d.n}`;
    if (d.type === 'fetch') s += q.have ? ' — отнеси' : ' — место на карте';
    if (d.type === 'deliver') s += ' — место на карте';
    return `♦ ${(this.A.short || this.A.title)(q.key)}: ${s}`;
  }

  marks() {
    const A = this.A, q = this.st.active, d = q && this.def(q);
    if (!d) return [];
    const c = A.color(q.key);
    if ((d.type === 'fetch' && !q.have) || d.type === 'deliver') return q.spot ? [{ type: 'star', x: q.spot.x, z: q.spot.z, c }] : [];
    const back = (d.type === 'fetch' && q.have) || (d.type === 'collect' && q.n >= d.n);
    const g = back || d.type === 'betray' || d.near ? A.giver(d.type === 'betray' ? d.victim : q.key) : null;
    if (g) return [{ type: 'goal', x: g.pos.x, z: g.pos.z, c }];
    return [];
  }

  // ---------- вещь на месте ----------
  buildItem() {
    this.removeItem();
    const A = this.A, q = this.st.active, d = q && this.def(q);
    if (!q || !q.spot || (d.type === 'fetch' && q.have)) return;
    const g = new THREE.Group();
    const col = new THREE.Color(d.type === 'deliver' ? '#ff9ab8' : '#ffe08a');
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6) }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 16, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false }));
    beam.position.y = 8;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.07, 6, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    if (d.type === 'deliver') gem.visible = false;
    g.add(gem, beam, ring);
    g.position.set(q.spot.x, A.y(q.spot.x, q.spot.z), q.spot.z);
    A.scene.add(g);
    this.item = { g, gem, ring, t: 0 };
  }

  animItem(dt) {
    if (!this.item) { if (this.st.active && this.st.active.spot && !this.st.active.have) this.buildItem(); return; }
    const it = this.item; it.t += dt;
    it.gem.rotation.y += dt * 2;
    it.gem.position.y = 1.2 + Math.sin(it.t * 2) * 0.25;
    it.ring.scale.setScalar(1 + Math.sin(it.t * 4) * 0.1);
  }

  removeItem() {
    if (!this.item) return;
    this.A.scene.remove(this.item.g);
    this.item.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.item = null;
  }

  reset() { this.removeItem(); this.scanT = 1; }
}
