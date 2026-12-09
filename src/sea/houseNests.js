import * as THREE from 'three';

// Гнёзда Домов моря: у каждого Дома своя архитектура, видная издалека, и она растёт
// с уровнем гнезда (1–3). Посреди гнезда — запас еды: светящиеся комки, их число — это еда Дома.
// Гнездо твёрдое: рыбы его оплывают.

const STOCK_N = 10;
const orbGeo = new THREE.IcosahedronGeometry(0.28, 1);

function mat(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...o }); }
function glow(color, k = 1.2) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }); }

// элемент принадлежит уровню: появляется, когда гнездо до него дорастает
const tag = (o, lv) => { o.userData.lv = lv; return o; };

function garr(rng) {
  // кольцо костяных шипов вокруг ямы, черепа добычи, алые ленты
  const g = new THREE.Group(), bone = mat('#d8ccb0', { roughness: 0.55 }), dark = mat('#4a1a14'), red = glow('#ff4a2a', 1.3);
  const pit = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 0.5, 24, 1, true), dark); pit.position.y = 0.1; g.add(pit);
  const spikes = (n, R, lv, h) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (lv - 1) * 0.3;
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.42, h * rng.float(0.8, 1.2), 6), bone);
      s.position.set(Math.cos(a) * R, h * 0.45, Math.sin(a) * R);
      s.rotation.z = -Math.cos(a) * 0.35; s.rotation.x = Math.sin(a) * 0.35; // наружу, как рёбра
      g.add(tag(s, lv));
    }
  };
  spikes(10, 4.3, 1, 4.2);
  spikes(12, 5.8, 2, 5.6);
  spikes(14, 7.3, 3, 7);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26, sk = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), bone);
    sk.scale.set(1, 0.8, 1.3); sk.position.set(Math.cos(a) * 2.2, 0.4, Math.sin(a) * 2.2); g.add(tag(sk, i < 2 ? 1 : i < 4 ? 2 : 3));
  }
  // знамя: красные ленты на высоких шипах
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.4, f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.8), red);
    f.material.side = THREE.DoubleSide; f.position.set(Math.cos(a) * 5.6, 3.6, Math.sin(a) * 5.6); f.rotation.y = -a;
    g.add(tag(f, i < 2 ? 2 : 3));
  }
  return { g, R: 4.4, solid: [[4.3, 8, 0.3], [5.6, 10, 0.3]] };
}

function silve(rng) {
  // коралловый купол-решётка, светящиеся стебли-фонари, вторая и третья раковина
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#e8f0ff', emissive: '#7aa4ff', emissiveIntensity: 0.35, roughness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const lamp = glow('#cfe0ff', 1.6), stem = mat('#a8c0e8');
  const dome = (r, x, z, lv) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), shell);
    d.position.set(x, 0, z); g.add(tag(d, lv));
    const rib = new THREE.Mesh(new THREE.SphereGeometry(r * 1.01, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#dfe8ff', wireframe: true, transparent: true, opacity: 0.5 }));
    rib.position.copy(d.position); g.add(tag(rib, lv));
  };
  dome(3.4, 0, 0, 1);
  dome(2.2, 5, 2.5, 2);
  dome(2.4, -4.6, 3.2, 3);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.2, R = 4 + (i % 3) * 1.6, h = rng.float(2, 3.6);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, h, 5), stem);
    s.position.set(Math.cos(a) * R, h / 2, Math.sin(a) * R);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lamp); l.position.set(s.position.x, h, s.position.z);
    const lv = i < 3 ? 1 : i < 6 ? 2 : 3;
    g.add(tag(s, lv), tag(l, lv));
  }
  return { g, R: 3.2, solid: [[3.2, 1, 0]], domeSolids: [[5, 2.5, 2, 2], [-4.6, 3.2, 2.2, 3]] };
}

function ardan(rng) {
  // рынок в водорослях: шесты, плетёные кольца, подвешенные связки еды
  const g = new THREE.Group(), pole = mat('#3a6a3a'), weave = mat('#6a9a4a', { roughness: 0.9 }), blue = glow('#5ab4ff', 1.1);
  const poles = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, R = i % 3 === 0 ? 2.2 : 4.6, h = rng.float(4, 6.5);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, h, 6), pole);
    p.position.set(Math.cos(a) * R, h / 2, Math.sin(a) * R); p.rotation.z = rng.float(-0.08, 0.08);
    g.add(tag(p, i < 4 ? 1 : i < 7 ? 2 : 3)); poles.push(p);
  }
  for (let k = 0; k < 3; k++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.16, 5, 30), weave);
    r.rotation.x = Math.PI / 2; r.position.y = 1.4 + k * 1.5; g.add(tag(r, k + 1));
  }
  // флажки Арданов — синие ленты, знак торговли
  for (let i = 0; i < 6; i++) {
    const p = poles[i], f = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), blue);
    f.material.side = THREE.DoubleSide; f.position.set(p.position.x, p.position.y * 2 - 0.4, p.position.z); f.rotation.y = i;
    g.add(tag(f, p.userData.lv));
  }
  return { g, R: 2.2, solid: [] , poles: poles.map((p) => [p.position.x, p.position.z, p.userData.lv]) };
}

function tzarra(rng) {
  // у черепа: кольцо мшистых камней-тотемов и холодные зелёные огни
  const g = new THREE.Group(), stone = mat('#4a5a48', { roughness: 0.95, flatShading: true }), moss = glow('#4fe08a', 0.9);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, R = 5.2;
    const n = 2 + (i % 3);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 - k * 0.08, 0), stone);
      s.position.set(Math.cos(a) * R, 0.45 + k * 0.85, Math.sin(a) * R); s.rotation.set(rng.float(0, 3), rng.float(0, 3), 0);
      g.add(tag(s, i < 3 ? 1 : i < 6 ? 2 : 3));
    }
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), moss); l.position.set(Math.cos(a) * R, 0.45 + n * 0.85, Math.sin(a) * R);
    g.add(tag(l, i < 3 ? 1 : i < 6 ? 2 : 3));
  }
  return { g, R: 0, solid: [], ringR: 5.2 };
}

function morg(rng) {
  // чёрный разлом: кратер с фиолетовыми трещинами и тёмный дым над ним
  const g = new THREE.Group(), rock = mat('#140a1c', { roughness: 0.95, flatShading: true }), crack = glow('#b070ff', 1.6);
  const crater = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 1.6, 14, 1, true), rock); crater.position.y = 0.7; g.add(crater);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.45, 6, 14), rock); lip.rotation.x = Math.PI / 2; lip.position.y = 1.5; g.add(lip);
  const core = new THREE.Mesh(new THREE.CircleGeometry(2.4, 20), crack); core.rotation.x = -Math.PI / 2; core.position.y = 0.3; g.add(core);
  for (let i = 0; i < 10; i++) {
    const a = i * 0.63, c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, rng.float(1.5, 3.5)), crack);
    c.position.set(Math.cos(a) * 4.6, 0.06, Math.sin(a) * 4.6); c.rotation.y = -a + Math.PI / 2;
    g.add(tag(c, i < 4 ? 1 : i < 7 ? 2 : 3));
  }
  // острые чёрные шпили вокруг — растут с уровнем
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3, h = rng.float(2.5, 4.5);
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.4, h, 5), rock); s.position.set(Math.cos(a) * 6, h / 2, Math.sin(a) * 6);
    g.add(tag(s, i < 2 ? 1 : i < 5 ? 2 : 3));
  }
  const smoke = [];
  const sg = new THREE.SphereGeometry(0.8, 8, 6);
  for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#2a1040', transparent: true, opacity: 0.35, depthWrite: false })); s.userData.ph = i / 6; g.add(s); smoke.push(s); }
  return { g, R: 4, solid: [[4, 1.6, 0]], smoke };
}

const BUILD = { garr, silve, ardan, tzarra, morg };

// склеить детали одного материала и уровня в один меш: меньше вызовов отрисовки на телефоне
function bake(g) {
  const groups = new Map(), keep = [];
  g.updateMatrixWorld(true);
  for (const o of [...g.children]) {
    if (!o.isMesh || o.isInstancedMesh || o.userData.ph !== undefined) { keep.push(o); continue; }
    const k = o.material.uuid + '|' + (o.userData.lv || 0);
    if (!groups.has(k)) groups.set(k, { mat: o.material, lv: o.userData.lv, parts: [] });
    o.updateMatrix();
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
    groups.get(k).parts.push(geo);
    g.remove(o);
  }
  for (const { mat, lv, parts } of groups.values()) {
    const out = new THREE.BufferGeometry();
    for (const n of ['position', 'normal']) {
      const arr = new Float32Array(parts.reduce((a, q) => a + q.attributes[n].array.length, 0));
      let off = 0;
      for (const q of parts) { arr.set(q.attributes[n].array, off); off += q.attributes[n].array.length; }
      out.setAttribute(n, new THREE.BufferAttribute(arr, 3));
    }
    out.computeBoundingSphere();
    const m = new THREE.Mesh(out, mat);
    if (lv) m.userData.lv = lv;
    g.add(m);
  }
  for (const o of keep) if (!o.parent) g.add(o);
}

export class HouseNests {
  constructor(world, rng, homes, colors) {
    this.world = world;
    this.list = {};
    for (const key of Object.keys(BUILD)) {
      const at = homes[key];
      const b = BUILD[key](rng);
      bake(b.g);
      const y = world.heightAt(at.x, at.z);
      b.g.position.set(at.x, y, at.z);
      world.scene.add(b.g);
      // запас еды — светящиеся комки в центре
      const stock = new THREE.InstancedMesh(orbGeo, glow(colors[key], 1.4), STOCK_N);
      stock.frustumCulled = false;
      b.g.add(stock);
      const N = { key, ...b, stock, y, at: new THREE.Vector3(at.x, y, at.z), lv: 0, shown: -1 };
      // твёрдые части гнезда
      const S = world.solids;
      for (const [r, h, w] of b.solid || []) {
        if (w) { // кольцо шипов: несколько твёрдых точек по кругу, проход между ними
          const n = Math.round(r * 1.5);
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; S.push({ x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r, r: 0.5, y0: y, y1: y + h * 0.4 }); }
        } else S.push({ x: at.x, z: at.z, r, y0: y, y1: y + h });
      }
      for (const [x, z, r] of b.domeSolids || []) S.push({ x: at.x + x, z: at.z + z, r, y0: y, y1: y + r * 0.6 });
      for (const [x, z] of b.poles || []) S.push({ x: at.x + x, z: at.z + z, r: 0.3, y0: y, y1: y + 6 });
      this.list[key] = N;
    }
  }

  // уровень гнезда: части появляются; еда — число комков
  set(key, lv, food, t) {
    const N = this.list[key];
    if (N.lv !== lv) {
      N.lv = lv;
      N.g.traverse((o) => { if (o.userData.lv) o.visible = o.userData.lv <= lv; });
    }
    const n = Math.min(STOCK_N, Math.round(food / 10));
    const d = new THREE.Object3D();
    for (let i = 0; i < STOCK_N; i++) {
      const a = i * 2.4, r = 0.35 + (i % 4) * 0.3;
      d.position.set(Math.cos(a) * r, 0.3 + Math.floor(i / 4) * 0.35 + Math.sin(t * 1.5 + i) * 0.05, Math.sin(a) * r);
      d.scale.setScalar(i < n ? 1 + Math.sin(t * 2 + i) * 0.08 : 0.0001);
      d.updateMatrix(); N.stock.setMatrixAt(i, d.matrix);
    }
    N.stock.instanceMatrix.needsUpdate = true;
    if (N.smoke) for (const s of N.smoke) {
      const k = (t * 0.12 + s.userData.ph) % 1;
      s.position.set(Math.sin(k * 9 + s.userData.ph * 6) * 1.2, 1.5 + k * 9, Math.cos(k * 7) * 1.2);
      s.scale.setScalar(0.6 + k * 2.2);
      s.visible = true;
      s.material.opacity = 0.35 * (1 - k);
    }
  }

  pos(key) { return this.list[key].at; }
}
