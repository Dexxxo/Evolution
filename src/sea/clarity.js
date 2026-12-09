import * as THREE from 'three';

// Эпоха II: понятность. Игрок всегда знает, что перед ним и зачем:
// — карточка знакомства при первой встрече с существом (что это, почему важно, как быть);
// — табличка места при входе в новую зону (какие тут правила);
// — обучающее кольцо вокруг первого планктона;
// — хроника жизни для «Ранее…» в начале следующей жизни;
// — бестиарий в паузе.

export const ZONES = {
  shallows: { name: 'Отмель', rule: 'Тёплая мелкая вода. Ни Тени, ни своры сюда не заплывают. Безопасно, но еды мало' },
  reef: { name: 'Риф', rule: 'Укрытие: Тени сюда не заходят. Но в норах сидят мурены, а своры охотятся и здесь. Здесь можно прятать икру' },
  kelp: { name: 'Водорослевый лес', rule: 'Укрытие от Теней и место для икры. Своры заходят и сюда. Рядом живут Арданы' },
  open: { name: 'Открытая вода', rule: 'Больше всего планктона и косяков, но здесь охотятся Тени. Не задерживайся без нужды' },
  bones: { name: 'Риф Костей', rule: 'Скелет древнего Тхаракса. Здесь живут Тзарры' },
  abyss: { name: 'Край бездны', rule: 'Холод и давление: без жабр бездна раздавит. Рядом живут Морги' },
};

export class Clarity {
  constructor(game, bestiary) {
    this.g = game;
    this.byId = Object.fromEntries(bestiary.map((b) => [b.id, b]));
    this.list = bestiary;
    this.queue = [];
    this.cardT = 0;
    this.scanT = 0;
    this.zone = null; this.zoneT = 0; this.zoneSeen = {};
    // обучающее кольцо у планктона
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.08, 8, 48), new THREE.MeshBasicMaterial({ color: '#b8ffc8', transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 14, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#b8ffc8', transparent: true, opacity: 0.35, depthWrite: false }));
    beam.position.y = 7;
    this.tut = new THREE.Group(); this.tut.add(ring, beam); this.tut.visible = false;
    this.tutRing = ring;
    game.world.scene.add(this.tut);
  }

  get e() { return this.g.lineage.era2; }
  seen() { return (this.e.seen ||= {}); }

  reset() {
    this.queue = [];
    this.cardT = 0;
    this.zone = null; this.zoneT = 0;
    this.e.news = [];
    this.hide('meet'); this.hide('zoneBanner');
    this.planktonEaten = 0;
  }

  // ---------- хроника жизни: из неё складывается «Ранее…» ----------
  news(text) {
    const n = (this.e.news ||= []);
    if (n[n.length - 1] === text) return;
    n.push(text);
    if (n.length > 8) n.shift();
  }

  // ---------- кадр ----------
  update(dt) {
    const g = this.g, p = g.p;
    if (g.cine || p.dead) return;
    this.updateTutorial(dt);
    this.updateZone(dt);
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.35; this.scan(); }
    if (this.cardT > 0) { this.cardT -= dt; if (this.cardT <= 0) this.hide('meet'); }
    else if (this.queue.length) this.showCard(this.queue.shift());
  }

  // кого игрок видит впервые
  scan() {
    const g = this.g, p = g.p, S = this.seen();
    const near = (o, r) => o.pos.distanceTo(p.pos) < r;
    const meet = (id) => { if (!S[id] && !this.queue.includes(id)) { S[id] = true; this.queue.push(id); } };
    if (!S.school) for (const s of g.schools) if (s.c.distanceTo(p.pos) < 14 && s.fish.some((f) => f.alive)) meet('school');
    if (!S.crab) for (const c of g.fauna.crabs) if (c.alive && c.hide <= 0 && near(c, 12)) meet('crab');
    if (!S.puffer) for (const u of g.fauna.puffers) if (u.alive && near(u, 13)) meet('puffer');
    if (!S.moray) for (const m of g.fauna.morays) if (m.alive && near(m, 12)) meet('moray');
    if (!S.corpse) for (const c of g.fauna.corpses) if (c.pos.distanceTo(p.pos) < 14) meet('corpse');
    if (!S.jelly) for (const j of g.life.jellies) if (j.alive && near(j, 14)) meet('jelly');
    if (!S.pack) for (const pk of g.life.packs) if (pk.members.some((m) => m.alive && near(m, 20))) meet('pack');
    if (!S.shadow) for (const sh of g.shadows) if (sh.pos.distanceTo(p.pos) < 32) meet('shadow');
    for (const m of g.houses.members) if (m.alive && !S['house_' + m.key] && near(m, 16) && !(m.key === 'tzarra' && !this.e.k07)) meet('house_' + m.key);
    if (!S.fry) for (const c of g.brood.clutches) if (c.hatched && c.pos.distanceTo(p.pos) < 18) meet('fry');
  }

  showCard(id) {
    const g = this.g, b = this.byId[id];
    const el = document.getElementById('meet');
    if (!b || !el) return;
    // цвет рамки: по размеру относительно игрока
    const sz = parseInt(b.size, 10);
    const diff = isNaN(sz) ? -9 : sz - g.p.size;
    el.className = 'meet on ' + (id === 'fry' ? 'kin' : id === 'school' || id === 'crab' || id === 'corpse' ? 'prey' : diff >= 2 ? 'danger' : diff >= 0 ? 'equal' : 'prey');
    el.querySelector('.mt').textContent = b.name;
    el.querySelector('.ms').textContent = b.size !== '—' ? `размер ${b.size} · ты ${g.p.size}` : '';
    el.querySelector('.mw').textContent = b.why;
    el.querySelector('.mh').textContent = b.how;
    this.cardT = 7.5;
    g.audio.tone?.(740, 0.25, 'sine', 0.03, 1.2);
  }

  hide(id) { const el = document.getElementById(id); if (el) el.classList.remove('on'); }

  // табличка места: при входе в новую зону (зона должна «устояться» на секунду)
  updateZone(dt) {
    const g = this.g, zn = g.world.zone || 'open';
    if (zn !== this.zoneCand) { this.zoneCand = zn; this.zoneT = 0; }
    this.zoneT += dt;
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) { this.hide('zoneBanner'); document.getElementById('hint')?.classList.remove('low'); } }
    if (this.zoneT < 1 || zn === this.zone) return;
    const first = this.zone === null;
    this.zone = zn;
    const now = g.world.time;
    if ((this.zoneSeen[zn] || -1e9) > now - 60) return;
    this.zoneSeen[zn] = now;
    const Z = ZONES[zn], el = document.getElementById('zoneBanner');
    if (!Z || !el) return;
    const told = (this.e.zonesTold ||= {});
    el.querySelector('b').textContent = Z.name;
    // правила места — подробно в первый раз, потом только название
    // правила места — подробно в первый раз; если сейчас висит подсказка, расскажем в следующий раз
    const busy = document.getElementById('hint')?.classList.contains('on');
    el.querySelector('span').textContent = told[zn] || busy ? '' : Z.rule;
    if (!busy) told[zn] = true;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    // пока висит табличка с правилами — подсказка опускается ниже, чтобы не налезать
    this.bannerT = first ? 4 : 5.5;
  }

  // первый планктон: кольцо и луч над ближним облачком, пока не съешь три
  updateTutorial(dt) {
    const g = this.g, p = g.p;
    if (this.e.planktonLearned) { this.tut.visible = false; return; }
    this.retarget = (this.retarget || 0) - dt;
    if (this.retarget <= 0 || !this.tutAt) {
      this.retarget = 2;
      let best = null, bd = 60;
      for (const f of g.plankton) if (f.alive) { const d = f.c.distanceTo(p.pos); if (d < bd) { bd = d; best = f.c; } }
      this.tutAt = best;
    }
    this.tut.visible = !!this.tutAt;
    if (!this.tutAt) return;
    this.tut.position.copy(this.tutAt);
    const k = 1 + Math.sin(g.world.time * 4) * 0.12;
    this.tutRing.scale.setScalar(k);
    // стрелка угрозы показывает и путь к еде
    if (!g.threat) g.threat = { x: this.tutAt.x, z: this.tutAt.z, dist: this.tutAt.distanceTo(p.pos), level: 0, food: true, near: 6 };
  }

  onPlankton() {
    if (this.e.planktonLearned) return;
    this.planktonEaten = (this.planktonEaten || 0) + 1;
    if (this.planktonEaten >= 3) {
      this.e.planktonLearned = true;
      this.seen().plankton = true;
      this.g.hud.toast('Так и растут: ешь — растёшь', 2.4);
    }
  }
}
