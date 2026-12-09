import * as THREE from 'three';

// Над целью и над опасными врагами: имя, размер и полоска здоровья. Под целью — кольцо:
// зелёное — добыча, жёлтое — равный, красное — опасен (слишком крупный).

const NAMES = { shadow: 'Тень', fish: 'Серебрянка', jelly: 'Медуза', crab: 'Краб', puffer: 'Колючка', moray: 'Мурена', corpse: 'Тело', pack: 'Барракуда', boss: 'Седая Тень' };

export class TargetUi {
  constructor(game) {
    this.g = game;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: '#7dff9a', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    game.world.scene.add(this.ring);
    this.box = document.createElement('div');
    this.box.className = 'tbars';
    document.getElementById('hud')?.appendChild(this.box);
    this.pool = [];
    this.v = new THREE.Vector3();
  }

  name(kind, o) {
    if (kind === 'pack') return o.leader ? 'Вожак своры' : 'Барракуда';
    if (kind === 'house') return this.g.houses.name(o);
    if (kind === 'hnest') return 'Икра Дома ' + this.g.houses.lines.title[o.key];
    return NAMES[kind] || '';
  }

  // цвет по разнице размеров
  color(diff) { return diff >= 2 ? '#ff4a3a' : diff >= 1 ? '#ffd24a' : '#7dff9a'; }

  bar(i) {
    if (!this.pool[i]) {
      const el = document.createElement('div');
      el.className = 'tbar';
      el.innerHTML = '<b></b><i><s></s></i>';
      this.box.appendChild(el);
      this.pool[i] = el;
    }
    return this.pool[i];
  }

  update() {
    const g = this.g, p = g.p, cam = g.camera.cam;
    const show = [];
    if (g.atk && !p.dead) show.push(g.atk);
    for (const sh of g.shadows) if (sh.chasing && (!g.atk || g.atk.o !== sh)) show.push({ kind: 'shadow', o: sh });
    // кольцо под целью
    const a = g.atk;
    if (a && !p.dead && (a.kind === 'shadow' || a.o.alive !== false)) {
      const diff = g.sizeOf(a.kind, a.o) - p.size;
      this.ring.visible = true;
      this.ring.material.color.set(this.color(diff));
      const r = a.kind === 'shadow' ? 4 : a.kind === 'house' || a.kind === 'moray' ? 1.8 : 1.2;
      this.ring.scale.setScalar(r * (1 + Math.sin(g.world.time * 6) * 0.06));
      this.ring.position.set(a.o.pos.x, a.o.pos.y - (a.kind === 'shadow' ? 1.5 : 0.6), a.o.pos.z);
    } else this.ring.visible = false;
    // полоски
    let n = 0;
    for (const t of show) {
      const o = t.o;
      if (!o.hpMax || o.alive === false) continue;
      this.v.copy(o.pos); this.v.y += t.kind === 'shadow' ? 3.2 : 1.6;
      this.v.project(cam);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) continue;
      const el = this.bar(n++);
      const size = g.sizeOf(t.kind, o), diff = size - p.size;
      el.style.display = 'block';
      el.style.left = ((this.v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px';
      el.style.top = ((-this.v.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px';
      const txt = `${this.name(t.kind, o)} · размер ${size}` + (diff >= 2 ? ' · беги' : '');
      const b = el.querySelector('b');
      if (b.textContent !== txt) b.textContent = txt;
      b.style.color = this.color(diff);
      const fill = el.querySelector('s');
      fill.style.width = Math.max(0, (o.hp / o.hpMax) * 100).toFixed(0) + '%';
      fill.style.background = this.color(diff);
      el.classList.toggle('weak', t.kind === 'shadow' && g.predators.vulnerable(o));
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].style.display = 'none';
  }
}
