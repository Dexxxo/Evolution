import * as THREE from 'three';
import { CellBody, PALETTES } from '../creatures/cellBody.js';

// Выбор мутации: три карточки, в каждой — живая 3D-модель клетки с этой мутацией.
export class MutationCards {
  constructor() {
    // отдельный прозрачный холст поверх карточек: модели не тускнеют под затемнением
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cards-gl';
    document.body.appendChild(this.canvas);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.el = document.getElementById('cards');
    this.row = document.getElementById('cardsRow');
    this.active = false;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#bff6ff', '#203040', 1.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(2, 4, 3); this.scene.add(key);
    const rim = new THREE.PointLight('#ffd88a', 30, 10); rim.position.set(-2, 1, -2); this.scene.add(rim);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.cam.position.set(0, 3.4, 4.6);
    this.cam.lookAt(0, 0, 0);
    this.bodies = [];
    this.targets = [];  // элементы страницы, в которых рисуются модели
    this.time = 0;
  }

  clearBodies() {
    this.bodies.forEach((b) => { this.scene.remove(b.object); b.dispose(); });
    this.bodies = [];
  }

  // Показ живых моделей в любых элементах страницы (например, наследницы в Чертоге)
  // items: [{ el, mutations, golden }]
  showModels(items) {
    this.clearBodies();
    this.targets = items.map((it) => it.el);
    items.forEach((it, i) => {
      // своя модель (рыба-малёк) или клетка рода
      if (it.make) { const b = it.make(i); this.scene.add(b.object); this.bodies.push(b); return; }
      const body = new CellBody(PALETTES.player, 2.1 + i * 1.7);
      body.setMutations(it.mutations);
      if (it.golden) body.mu.uRim.value.set('#ffe3a0');
      this.scene.add(body.object);
      this.bodies.push(body);
    });
    this.active = true;
    this.canvas.style.display = 'block';
    this.canvas.style.zIndex = 12;
    this.gl.setSize(innerWidth, innerHeight, false);
  }

  hideModels() {
    this.active = false;
    this.canvas.style.display = 'none';
    this.canvas.style.zIndex = '';
    this.clearBodies();
  }

  open(options, owned, onPick, makeBody) {
    this.active = true;
    this.row.innerHTML = '';
    this.clearBodies();
    options.forEach((m, i) => {
      const card = document.createElement('button');
      card.className = 'card' + (m.fork ? ' fork' : '');
      card.innerHTML = `<div class="preview"></div><span class="tag ${m.fork ? 'forktag' : m.kind === 'fight' ? 'fight' : ''}">${m.fork ? 'Развилка' : m.kind === 'fight' ? 'Борьба' : 'Жизнь'}</span><h3></h3><p class="eff"></p><p class="look"></p><p class="forknote"></p>`;
      card.dataset.id = m.id;
      card.querySelector('h3').textContent = m.name;
      card.querySelector('.eff').textContent = m.effect;
      card.querySelector('.look').textContent = m.look;
      card.querySelector('.forknote').textContent = m.fork || '';
      card.addEventListener('click', () => { if (!this.active) return; this.close(); onPick(m, i); });
      this.row.appendChild(card);
      let body;
      if (makeBody) body = makeBody(m, i);
      else {
        body = new CellBody(PALETTES.player, 1.3 + i);
        body.setMutations([...owned, m.id]);
        body.sprout(m.id);
        for (const k in body.parts) if (k === m.id || (m.id === 'sharp_jaw' && k === 'sharp_jaw')) body.parts[k].grow = 0.001;
      }
      this.scene.add(body.object);
      this.bodies.push(body);
    });
    this.el.classList.remove('hidden');
    this.targets = [...this.row.querySelectorAll('.preview')];
    this.canvas.style.display = 'block';
    this.gl.setSize(innerWidth, innerHeight, false);
    // клавиши 1–3
    this.keyHandler = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= options.length) this.row.children[n - 1].click(); };
    addEventListener('keydown', this.keyHandler);
  }

  close() {
    this.active = false;
    this.el.classList.add('hidden');
    this.canvas.style.display = 'none';
    removeEventListener('keydown', this.keyHandler);
  }

  update(dt) {
    if (!this.active) return;
    this.draw(this.gl);
    this.time += dt;
    this.bodies.forEach((b, i) => {
      b.object.rotation.y = this.time * 0.5 + i * 1.3;
      const swim = 0.35 + Math.sin(this.time * 1.5 + i) * 0.25;
      const vel = new THREE.Vector3(Math.sin(b.object.rotation.y), 0, Math.cos(b.object.rotation.y)).multiplyScalar(swim * 3);
      b.update(dt, vel, swim);
    });
  }

  draw(gl) {
    if (!this.active) return;
    const previews = this.targets;
    const W = innerWidth, H = innerHeight;
    if (this.canvas.width !== Math.floor(W * gl.getPixelRatio())) gl.setSize(W, H, false);
    gl.autoClear = false;
    gl.setScissorTest(false);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
    gl.setScissorTest(true);
    previews.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2) return;
      const x = r.left, y = H - r.bottom, w = r.width, h = r.height;
      gl.setViewport(x, y, w, h);
      gl.setScissor(x, y, w, h);
      gl.clear(false, true, false);
      this.cam.aspect = r.width / r.height;
      this.cam.updateProjectionMatrix();
      this.scene.children.forEach((c) => { if (c.isGroup) c.visible = false; });
      this.bodies[i].object.visible = true;
      gl.render(this.scene, this.cam);
    });
    this.scene.children.forEach((c) => { if (c.isGroup) c.visible = true; });
    gl.setScissorTest(false);
    gl.setViewport(0, 0, W, H);
  }
}
