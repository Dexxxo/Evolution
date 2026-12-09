import * as THREE from 'three';

// События Колыбели: раз в 2–3 минуты что-то меняется, и «просто есть» перестаёт быть единственным делом.
// — Миграция искр: стаи искр плывут через Колыбель — много еды, но за ними идут хищники.
// — Ледяной фронт: из Разлома ползёт полоса Скверны — кто в ней, тот мёрзнет.
// — Шёпот Морга: Морг предлагает тёмную сделку (поручение-предательство).

const KINDS = ['migration', 'front', 'whisper'];

export class CradleEvents {
  constructor(d) {
    Object.assign(this, d); // scene, cradle, food, eco, hud, audio, effects, rng, quests, player(), blocked()
    this.ev = null;
    this.t = 100;
    this.last = null;
  }

  update(dt) {
    if (this.blocked()) return;
    if (!this.ev) {
      this.t -= dt;
      if (this.t <= 0) this.begin(this.rng.pick(KINDS.filter((k) => k !== this.last)));
      return;
    }
    const e = this.ev;
    e.t -= dt;
    if (e.kind === 'front') this.front(dt, e);
    if (e.kind === 'migration') this.migration(dt, e);
    if (e.t <= 0) this.end();
  }

  begin(kind) {
    const p = this.player();
    this.last = kind;
    if (kind === 'migration') {
      // три стаи искр собираются и плывут мимо игрока
      const a = this.rng.float(0, 6.28);
      const from = new THREE.Vector2(p.pos.x + Math.cos(a) * 45, p.pos.z + Math.sin(a) * 45);
      const to = new THREE.Vector2(p.pos.x - Math.cos(a) * 45, p.pos.z - Math.sin(a) * 45);
      const schools = this.food.schools.slice(0, 3);
      schools.forEach((s, i) => {
        s.x = from.x + i * 3; s.z = from.y + i * 3;
        for (const m of s.members) { m.alive = true; m.x = s.x + this.rng.float(-2, 2); m.z = s.z + this.rng.float(-2, 2); }
        s.target.copy(to);
      });
      this.ev = { kind, t: 50, schools, to, at: new THREE.Vector3(from.x, 0, from.y) };
      // хищники идут за искрами
      for (const c of this.eco.creatures) if (c.alive && !c.kin && c.def.behavior === 'hunter' && c.wander && c.pos.distanceTo(p.pos) < 70) c.wander.set(to.x, 0, to.y);
      this.hud.toast('Миграция искр', 3);
      setTimeout(() => this.hud.showHint('Стаи искр плывут через Колыбель — много еды! Но за ними идут хищники', 6), 900);
    }
    if (kind === 'front') {
      const x = this.rng.float(-30, 30);
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: '#6a2aa8', transparent: true, opacity: 0.38, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      const blob = { x, z: -100, r: 16 };
      this.cradle.blight.push(blob);
      this.ev = { kind, t: 55, blob, mesh };
      this.hud.toast('Ледяной фронт', 3);
      setTimeout(() => this.hud.showHint('Из Разлома ползёт Скверна. Кто в лиловом пятне — мёрзнет. Уходи с его пути', 6), 900);
    }
    if (kind === 'whisper') {
      const morg = this.eco.founders.morg;
      if (!morg?.alive || this.quests.st.active) { this.t = 30; return; }
      const def = this.quests.defs.morg?.[0];
      this.quests.start('morg', def, { pos: morg.pos, say: () => {} });
      this.ev = { kind, t: 1 };
      this.hud.toast('Шёпот Морга', 3);
      setTimeout(() => this.hud.showHint('«' + def.ask + '» — Морг. Выполнишь — получишь много ДНК, но Арданы обидятся. Можно и не делать', 7), 900);
    }
    this.audio.tone?.(196, 1.2, 'sine', 0.05, 0.6);
  }

  front(dt, e) {
    e.blob.z += dt * 2.4; // ползёт на юг, от Разлома
    e.blob.r = Math.min(24, e.blob.r + dt * 0.15);
    e.mesh.position.set(e.blob.x, 0.15, e.blob.z);
    e.mesh.scale.setScalar(e.blob.r);
    e.mesh.material.opacity = 0.38 * Math.min(1, e.t / 5);
  }

  migration(dt, e) {
    const s = e.schools[0];
    e.at.set(s.x, 0, s.z);
  }

  end() {
    const e = this.ev;
    this.ev = null;
    this.t = 120 + this.rng.float(0, 70);
    if (!e) return;
    if (e.kind === 'front') {
      this.scene.remove(e.mesh); e.mesh.geometry.dispose(); e.mesh.material.dispose();
      this.cradle.blight = this.cradle.blight.filter((b) => b !== e.blob);
      this.hud.toast('Фронт отступил', 2);
    }
  }

  marks() {
    const e = this.ev;
    if (!e) return [];
    if (e.kind === 'migration') return [{ type: 'star', x: e.at.x, z: e.at.z, c: '#ffe39a' }];
    if (e.kind === 'front') return [{ type: 'blob', x: e.blob.x, z: e.blob.z, r: e.blob.r, c: '#8a3ad0' }];
    return [];
  }
}
