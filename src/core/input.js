import * as THREE from 'three';

// Ввод: клавиатура, мышь (плыть к курсору, пока зажата кнопка), сенсорный джойстик и кнопки.
export class Input {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = new THREE.Vector2();   // направление движения в мире (x, z), длина 0..1
    this.mouseDown = false;
    this.mouseNdc = new THREE.Vector2();
    this.actions = { dash: false, divide: false, sucker: false, pause: false };
    this.touch = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 || matchMedia('(pointer: coarse)').matches;
    this.usedTouch = false;
    this.enabled = true;
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.ui = ui;
    this.listeners = {};

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.actions.dash = true; e.preventDefault(); }
      if (e.code === 'KeyE') this.actions.divide = true;
      if (e.code === 'KeyQ') this.actions.sucker = true;
      if (e.code === 'Escape') this.actions.pause = true;
      this.emit('key', e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });

    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) { this.mouseDown = true; this.setMouse(e); } });
    addEventListener('mouseup', () => { this.mouseDown = false; });
    addEventListener('mousemove', (e) => this.setMouse(e));
    canvas.addEventListener('wheel', (e) => this.emit('zoom', Math.sign(e.deltaY)), { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // джойстик появляется там, где коснулся пальцем (левая половина экрана)
    const base = ui.joyBase, knob = ui.joyKnob;
    canvas.addEventListener('touchstart', (e) => {
      this.usedTouch = true;
      for (const t of e.changedTouches) {
        if (this.joy.id === null && t.clientX < innerWidth * 0.6) {
          this.joy.id = t.identifier; this.joy.ox = t.clientX; this.joy.oy = t.clientY; this.joy.x = 0; this.joy.y = 0;
          base.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
          knob.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
          base.classList.add('on'); knob.classList.add('on');
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          const max = 56;
          let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
          const l = Math.hypot(dx, dy);
          if (l > max) { dx *= max / l; dy *= max / l; }
          this.joy.x = dx / max; this.joy.y = dy / max;
          knob.style.transform = `translate(${this.joy.ox + dx}px, ${this.joy.oy + dy}px)`;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
          base.classList.remove('on'); knob.classList.remove('on');
        }
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);

    // щипок — зум
    let pinch = null;
    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pinch) this.emit('zoom', (pinch - d) * 0.02);
        pinch = d;
      } else pinch = null;
    });
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, v) { for (const f of this.listeners[name] || []) f(v); }

  setMouse(e) {
    this.mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  }

  // направление движения с учётом поворота камеры (камера смотрит на север, -Z)
  update(camera, playerPos) {
    const m = this.move.set(0, 0);
    if (!this.enabled) return m;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) m.y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) m.y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) m.x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) m.x += 1;
    if (m.lengthSq() > 0) m.normalize();
    else if (this.joy.id !== null) {
      m.set(this.joy.x, this.joy.y);
      const l = m.length();
      if (l < 0.12) m.set(0, 0); else m.multiplyScalar(Math.min(1, (l - 0.12) / 0.75) / l);
    } else if (this.mouseDown) {
      this.ray.setFromCamera(this.mouseNdc, camera);
      const hit = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(this.plane, hit)) {
        m.set(hit.x - playerPos.x, hit.z - playerPos.z);
        const l = m.length();
        if (l < 0.4) m.set(0, 0); else m.multiplyScalar(Math.min(1, l / 4) / l);
      }
    }
    return m;
  }

  consume(name) { const v = this.actions[name]; this.actions[name] = false; return v; }
}
