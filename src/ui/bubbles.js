import * as THREE from 'three';

// Реплики-облачка над существами: кто говорит — видно сразу.
export class Bubbles {
  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'bubbles';
    document.body.appendChild(this.root);
    this.items = [];
    this.v = new THREE.Vector3();
  }

  say(target, name, text, color = '#ffd88a', sec = 3.6) {
    // у одного говорящего — одно облачко
    this.items.filter((b) => b.target === target).forEach((b) => (b.t = Math.min(b.t, 0.3)));
    const el = document.createElement('div');
    el.className = 'bubble';
    el.style.setProperty('--c', color);
    const n = document.createElement('b'); n.textContent = name;
    const t = document.createElement('span'); t.textContent = text;
    el.append(n, t);
    this.root.appendChild(el);
    this.items.push({ el, target, t: sec, max: sec });
  }

  update(dt, camera) {
    for (const b of this.items) {
      b.t -= dt;
      const o = b.target.object || b.target;
      this.v.copy(o.position);
      this.v.z -= (b.target.radius || 1) + 0.35; // над существом на экране (север — вверх)
      this.v.y += 0.5;
      this.v.project(camera);
      const x = (this.v.x * 0.5 + 0.5) * innerWidth;
      const y = (-this.v.y * 0.5 + 0.5) * innerHeight;
      const vis = this.v.z < 1 && b.t > 0;
      b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      b.el.style.opacity = vis ? Math.min(1, b.t * 3, (b.max - b.t) * 5) : 0;
      if (b.t <= 0) b.el.remove();
    }
    this.items = this.items.filter((b) => b.t > 0);
  }

  clear() { this.items.forEach((b) => b.el.remove()); this.items = []; }
}
