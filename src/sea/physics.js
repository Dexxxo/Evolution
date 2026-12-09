import * as THREE from 'three';

// Физика моря: никто не проплывает насквозь.
// — Твёрдое (кораллы, камни, кости Тхаракса) не сдвигается: его оплывают, скользя вдоль.
// — Мягкое (рыбы, медузы, мальки, тела) расталкивается: лёгкого отбрасывает сильнее,
//   тяжёлый почти не замечает. Масса растёт с размером: малёк отскакивает от Тени.

const CELL = 12, MARGIN = 3;
const key = (i, j) => i * 100003 + j;
const _n = new THREE.Vector3();

export class SeaPhysics {
  constructor(g) {
    this.g = g;
    this.grid = new Map();
    for (const s of g.world.solids) this.insert(s);
  }

  insert(s) {
    const r = s.r + MARGIN;
    for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) {
      for (let j = Math.floor((s.z - r) / CELL); j <= Math.floor((s.z + r) / CELL); j++) {
        const k = key(i, j);
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(s);
      }
    }
  }

  // вытолкнуть тело из твёрдого; гасит скорость, направленную в препятствие
  solid(pos, rad, vel) {
    const a = this.grid.get(key(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL)));
    if (!a) return false;
    let hit = false;
    for (const s of a) {
      const cy = pos.y < s.y0 ? s.y0 : pos.y > s.y1 ? s.y1 : pos.y;
      const dx = pos.x - s.x, dy = pos.y - cy, dz = pos.z - s.z;
      const min = s.r + rad;
      if (Math.abs(dx) > min || Math.abs(dz) > min || Math.abs(dy) > min) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4;
      // толкаем в основном вбок: высоту держит сам пловец
      const h = Math.hypot(dx, dz);
      if (h > 0.25 * d) { _n.set(dx / h, 0, dz / h); }
      else _n.set(dx / d, dy / d, dz / d);
      const push = min - d;
      pos.x += _n.x * push; pos.y += _n.y * push; pos.z += _n.z * push;
      if (vel) { const vn = vel.x * _n.x + vel.y * _n.y + vel.z * _n.z; if (vn < 0) { vel.x -= _n.x * vn; vel.y -= _n.y * vn; vel.z -= _n.z * vn; } }
      hit = true;
    }
    return hit;
  }

  // мягкие тела всех существ рядом с игроком
  bodies() {
    const g = this.g, p = g.p, out = [];
    const near = (pos, R) => Math.abs(pos.x - p.pos.x) < R && Math.abs(pos.z - p.pos.z) < R;
    const R = 60;
    if (!p.dead) out.push({ pos: p.pos, r: p.radius * 0.9, m: 1.5 * p.size * p.size, vel: p.vel, player: true });
    for (const pk of g.life.packs) for (const m of pk.members) if (m.alive && near(m.pos, R)) out.push({ pos: m.pos, r: m.leader ? 0.8 : 0.62, m: m.leader ? 9 : 4, vel: m.vel, obj: m.f.object });
    for (const m of g.houses.members) if (m.alive && near(m.pos, R)) out.push({ pos: m.pos, r: 0.7 * m.R, m: m.size * m.size, vel: m.vel, obj: m.f.object });
    for (const sh of g.shadows) if (near(sh.pos, R)) out.push({ pos: sh.pos, r: 2.3, m: 36, vel: sh.vel, obj: sh.f.object });
    const B = g.boss;
    if (B?.alive && B.f && !(B.stuck > 0) && B.state !== 'charge' && near(B.pos, R)) out.push({ pos: B.pos, r: 3.6, m: 300, vel: B.vel, obj: B.f.object });
    for (const u of g.fauna.puffers) if (u.alive && near(u.pos, R)) out.push({ pos: u.pos, r: u.puff > 0.5 ? 1.05 : 0.55, m: u.puff > 0.5 ? 6 : 3, obj: u.f.object, spiky: u.puff > 0.5 });
    for (const j of g.life.jellies) if (j.alive && near(j.pos, R)) out.push({ pos: j.pos, r: 0.75 * j.R, m: 1.5, vel: j.vel, obj: j.root });
    for (const c of g.fauna.corpses) if (near(c.pos, R)) out.push({ pos: c.pos, r: 0.6, m: 2, obj: c.f.object });
    for (const cl of g.brood.clutches) if (cl.hatched) for (const m of cl.fry) if (m.alive && near(m.pos, R)) out.push({ pos: m.pos, r: 0.18 + m.f.object.scale.x * 0.35, m: 0.3 + m.stage * 0.6, obj: m.f.object, fry: true });
    return out;
  }

  update(dt) {
    const g = this.g, list = this.bodies();
    const n = list.length;
    // мягкие толчки
    for (let a = 0; a < n; a++) {
      const A = list[a];
      for (let b = a + 1; b < n; b++) {
        const B = list[b];
        const min = A.r + B.r;
        const dx = B.pos.x - A.pos.x; if (dx > min || dx < -min) continue;
        const dz = B.pos.z - A.pos.z; if (dz > min || dz < -min) continue;
        const dy = (B.pos.y - A.pos.y) * 0.8; if (dy > min || dy < -min) continue;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min * min) continue;
        // мальки одной кладки толкаются едва-едва, чтобы не разлетались клубком
        const soft = A.fry && B.fry ? 0.3 : 1;
        const d = Math.sqrt(d2) || 1e-3;
        const h = Math.hypot(dx, dz) || 1e-3;
        const nx = dx / h, nz = dz / h;
        const ov = (min - d) * soft;
        const kA = B.m / (A.m + B.m), kB = A.m / (A.m + B.m);
        A.pos.x -= nx * ov * kA; A.pos.z -= nz * ov * kA;
        B.pos.x += nx * ov * kB; B.pos.z += nz * ov * kB;
        // отскок: лёгкого откидывает
        const imp = Math.min(6, ov * 10);
        if (A.vel) { A.vel.x -= nx * imp * kA; A.vel.z -= nz * imp * kA; }
        if (B.vel) { B.vel.x += nx * imp * kB; B.vel.z += nz * imp * kB; }
        if (A.player || B.player) this.bump(A.player ? B : A, ov);
      }
    }
    // твёрдое: никого не пускает
    for (const b of list) {
      if (this.solid(b.pos, b.r, b.vel) && b.player) this.scrape();
      if (b.obj) b.obj.position.x = b.pos.x, b.obj.position.y = b.pos.y, b.obj.position.z = b.pos.z;
    }
    // косяки тоже не уходят в камни
    this.bumpT = Math.max(0, (this.bumpT || 0) - dt);
    this.scrapeT = Math.max(0, (this.scrapeT || 0) - dt);
  }

  // столкновение игрока с кем-то: лёгкий звук, колючка колется
  bump(o, ov) {
    const g = this.g;
    if (o.spiky && (this.spikeT || 0) <= g.world.time) { this.spikeT = g.world.time + 1; g.hurt(3, 'Колючка'); g.effects.burst(g.p.pos, '#ffe0a0', 8, 2, 0.3); }
    if (this.bumpT > 0 || ov < 0.08) return;
    this.bumpT = 0.35;
    g.audio.tone?.(160 + Math.random() * 40, 0.08, 'sine', 0.025, 0.6);
  }

  scrape() {
    if (this.scrapeT > 0) return;
    this.scrapeT = 0.5;
    this.g.audio.tone?.(90, 0.07, 'triangle', 0.02, 0.8);
  }
}
