import * as THREE from 'three';

// Ввод как в Warcraft 3 и MOBA: на ПК — щелчок мышью «плыть сюда», Q W E — умения;
// на телефоне — джойстик внизу слева и кнопки умений справа, как в Mobile Legends.
export class Input {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = new THREE.Vector2();   // направление движения в мире (x, z), длина 0..1
    this.mouseDown = false;
    this.mouseNdc = new THREE.Vector2();
    this.actions = { dash: false, divide: false, sucker: false, pause: false, attack: false, gift: false };
    this.attackHeld = false;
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
      // как в MOBA: пробел или A — атака, Q W E — умения
      if (e.code === 'Space' || e.code === 'KeyA') { this.actions.attack = true; this.attackHeld = true; e.preventDefault(); }
      if (e.code === 'KeyQ') this.actions.dash = true;
      if (e.code === 'KeyW') this.actions.sucker = true;
      if (e.code === 'KeyE') this.actions.divide = true;
      if (e.code === 'KeyG') this.actions.gift = true;
      if (e.code === 'Escape') this.actions.pause = true;
      if (e.code.startsWith('Arrow')) this.target = null;
      this.emit('key', e.code);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space' || e.code === 'KeyA') this.attackHeld = false; });
    addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });

    // как в Warcraft: щелчок мышью по дну — плыть туда; зажать — плыть за курсором
    this.target = null;
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.mouseDown = true; this.setMouse(e); this.clickPending = true;
    });
    addEventListener('mouseup', () => { this.mouseDown = false; });
    addEventListener('mousemove', (e) => this.setMouse(e));
    canvas.addEventListener('wheel', (e) => this.emit('zoom', Math.sign(e.deltaY)), { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // джойстик как в Mobile Legends: всегда внизу слева; палец в левой половине экрана управляет им,
    // а если коснуться далеко от него — он переезжает под палец
    const base = ui.joyBase, knob = ui.joyKnob;
    const R = 60;
    canvas.addEventListener('touchstart', (e) => {
      this.usedTouch = true;
      for (const t of e.changedTouches) {
        if (this.joy.id === null && t.clientX < innerWidth * 0.5) {
          const r = base.getBoundingClientRect();
          let cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          if (Math.hypot(t.clientX - cx, t.clientY - cy) > R * 1.6) {
            base.style.left = (t.clientX - r.width / 2) + 'px';
            base.style.top = (t.clientY - r.height / 2) + 'px';
            base.style.bottom = 'auto';
            cx = t.clientX; cy = t.clientY;
          }
          this.joy.id = t.identifier; this.joy.ox = cx; this.joy.oy = cy;
          this.joyMove(t.clientX, t.clientY, knob, R);
          base.classList.add('on');
          this.target = null;
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === this.joy.id) this.joyMove(t.clientX, t.clientY, knob, R);
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
          base.classList.remove('on');
          knob.style.transform = '';
          base.style.left = ''; base.style.top = ''; base.style.bottom = '';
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

  joyMove(x, y, knob, R) {
    let dx = x - this.joy.ox, dy = y - this.joy.oy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    this.joy.x = dx / R; this.joy.y = dy / R;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  setMouse(e) {
    this.mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  }

  // направление движения с учётом поворота камеры (камера смотрит на север, -Z)
  update(camera, playerPos) {
    const m = this.move.set(0, 0);
    if (!this.enabled) return m;
    if (this.keys.has('ArrowUp')) m.y -= 1;
    if (this.keys.has('ArrowDown')) m.y += 1;
    if (this.keys.has('ArrowLeft')) m.x -= 1;
    if (this.keys.has('ArrowRight')) m.x += 1;
    if (m.lengthSq() > 0) { m.normalize(); this.target = null; return m; }
    if (this.joy.id !== null) {
      m.set(this.joy.x, this.joy.y);
      const l = m.length();
      if (l < 0.12) m.set(0, 0); else m.multiplyScalar(Math.min(1, (l - 0.12) / 0.75) / l);
      return m;
    }
    if (this.mouseDown) {
      this.ray.setFromCamera(this.mouseNdc, camera);
      const hit = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(this.plane, hit)) {
        this.target = hit;
        if (this.clickPending) { this.clickPending = false; this.emit('moveTo', hit.clone()); }
        this.lastHit = hit;
      }
    }
    if (this.target) {
      m.set(this.target.x - playerPos.x, this.target.z - playerPos.z);
      const l = m.length();
      if (l < 0.5) { m.set(0, 0); if (!this.mouseDown) this.target = null; }
      else m.multiplyScalar(Math.min(1, l / 2.5) / l);
    }
    return m;
  }

  consume(name) { const v = this.actions[name]; this.actions[name] = false; return v; }
}
