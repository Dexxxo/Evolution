import * as THREE from 'three';

// «Сочность»: то, что делает каждое действие ощутимым. Общий слой для обеих эпох.
// — wave: ударная волна — кольцо, которое расходится и гаснет (укус, убийство, рост);
// — glow: вспышка света в мире — точечный свет на долю секунды (убийство, мутация);
// — punch: тело на миг сжимается и раздувается (укус, удар по тебе);
// — wake: след пузырьков за быстро плывущим;
// — chunks: тяжёлые осколки с гравитацией (смерть существа).

const RINGS = 12;

export class Juice {
  // cam — если задана, волны повёрнуты к камере (видны при любом ракурсе)
  constructor(scene, effects, cam) {
    this.scene = scene;
    this.cam = cam;
    this.effects = effects;
    this.rings = [];
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 56), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 5;
      scene.add(m);
      this.rings.push({ m, t: 0, T: 1, r: 1 });
    }
    this.next = 0;
    this.light = new THREE.PointLight('#ffffff', 0, 22, 1.6);
    scene.add(this.light);
    this.lightT = 0; this.lightT0 = 1; this.lightP = 0;
    this.punches = [];
    this.wakeT = 0;
  }

  wave(pos, color = '#ffffff', radius = 5, life = 0.45, thick = 0.18) {
    const R = this.rings[this.next]; this.next = (this.next + 1) % RINGS;
    R.m.visible = true; R.t = 0; R.T = life; R.r = radius;
    R.m.material.color.set(color).multiplyScalar(1.6); // ярче — под свечение
    R.m.geometry.dispose();
    R.m.geometry = new THREE.RingGeometry(1 - thick, 1, 56);
    R.m.position.set(pos.x, pos.y + 0.15, pos.z);
  }

  glow(pos, color = '#ffffff', power = 4, life = 0.3) {
    this.light.position.set(pos.x, pos.y + 1.5, pos.z);
    this.light.color.set(color);
    this.lightP = power; this.lightT = this.lightT0 = life;
  }

  // тело на миг сжимается/раздувается; object — THREE.Object3D
  punch(object, k = 0.25, life = 0.22) {
    if (!object) return;
    let p = this.punches.find((x) => x.o === object);
    if (!p) { p = { o: object, base: object.scale.clone(), t: 0 }; this.punches.push(p); }
    p.k = k; p.T = life; p.t = 0;
  }

  // осколки: крупные, падают и гаснут
  chunks(pos, color, n = 10, speed = 5) {
    this.effects.burst(pos, color, n, speed, 0.55, 0.9);
    this.effects.burst(pos, '#ffffff', Math.ceil(n / 2), speed * 1.4, 0.25, 0.35);
  }

  // след пузырьков за быстро плывущим (зовётся каждый кадр)
  wake(dt, pos, heading, speed, size = 1, color = '#d8f6ff') {
    if (speed < 2.5) return;
    this.wakeT -= dt * Math.min(3, speed / 3);
    if (this.wakeT > 0) return;
    this.wakeT = 0.05;
    const back = new THREE.Vector3(pos.x - Math.sin(heading) * size * 0.9, pos.y, pos.z - Math.cos(heading) * size * 0.9);
    this.effects.burst(back, color, 1, 0.5, 0.16 * Math.max(0.7, size), 0.9);
  }

  // удар: волна + искры + свет, сила 0..1
  hit(pos, color = '#ffffff', power = 0.5) {
    this.wave(pos, color, 2 + power * 4, 0.3 + power * 0.2, 0.25);
    this.effects.burst(pos, color, Math.round(8 + power * 16), 3 + power * 4, 0.3 + power * 0.2, 0.45);
    if (power > 0.6) this.glow(pos, color, 2 + power * 3, 0.2);
  }

  // смерть существа: две волны, осколки, вспышка
  kill(pos, color = '#ff9a8a', big = 1) {
    this.wave(pos, '#ffffff', 3 * big, 0.3, 0.3);
    this.wave(pos, color, 7 * big, 0.6, 0.12);
    this.chunks(pos, color, Math.round(14 * big), 5 * big);
    this.glow(pos, color, 4 * big, 0.35);
  }

  update(dt) {
    for (const R of this.rings) {
      if (!R.m.visible) continue;
      R.t += dt;
      const k = R.t / R.T;
      if (k >= 1) { R.m.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k);
      R.m.scale.setScalar(0.2 + e * R.r);
      if (this.cam) R.m.quaternion.copy(this.cam.quaternion);
      R.m.material.opacity = (1 - k) * 0.9;
    }
    if (this.lightT > 0) {
      this.lightT -= dt;
      this.light.intensity = Math.max(0, this.lightT / this.lightT0) * this.lightP * 8;
    } else if (this.light.intensity) this.light.intensity = 0;
    for (const p of [...this.punches]) {
      p.t += dt;
      const k = p.t / p.T;
      if (k >= 1) { p.o.scale.copy(p.base); this.punches.splice(this.punches.indexOf(p), 1); continue; }
      // сжатие → раздувание → покой
      const s = 1 + Math.sin(k * Math.PI * 2) * p.k * (1 - k);
      p.o.scale.set(p.base.x * s, p.base.y * (2 - s), p.base.z * s);
    }
  }
}
