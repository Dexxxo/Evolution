import * as THREE from 'three';
import { NOISE3 } from '../render/glsl.js';

// Риф Костей: скелет Тхаракса — древнего ящера, Отголоска Дома Тзарры.
// Позвонки с остистыми отростками, сужающиеся рёбра (часть сломана), рогатый череп с глазницами,
// в которых тлеет изумрудный свет, отвалившаяся нижняя челюсть с зубами. Кость пористая,
// сверху поросла водорослями и пятнами коралла; на рёбрах — колонии полипов.
// Локальная система: голова в сторону −X, хребет вдоль +X.

const UP = new THREE.Vector3(0, 1, 0);

// трубка, которая сужается от r0 к r1
function taperTube(points, r0, r1, seg = 28, rad = 10) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, seg, 1, rad, false);
  const p = g.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, c);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  // закрыть кончик маленькой сферой
  const tip = new THREE.SphereGeometry(r1, 8, 6);
  tip.translate(...curve.getPointAt(1).toArray());
  g.computeVertexNormals();
  return [g, tip];
}

// поставить геометрию по базису: ось X — касательная, Y — «вверх»
function orient(geo, pos, T) {
  const x = T.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, UP).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(pos);
  geo.applyMatrix4(m);
  return geo;
}

function merge(list) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function boneMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 });
  const u = {
    cIvory: { value: new THREE.Color('#e4d8bc') },
    cDark: { value: new THREE.Color('#8a7a60') },
    cAlgae: { value: new THREE.Color('#3c6a3c') },
    cCoral: { value: new THREE.Color('#c85a78') },
    cRust: { value: new THREE.Color('#b07848') },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOP; varying vec3 vON;\nuniform vec3 cIvory, cDark, cAlgae, cCoral, cRust;\n${NOISE3}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float big = snoise(vOP * 0.22) * 0.5 + 0.5;
        float pore = snoise(vOP * 2.6) * 0.5 + 0.5;
        float crack = 1.0 - smoothstep(0.0, 0.06, abs(snoise(vOP * vec3(0.9, 0.5, 0.9))));
        vec3 c = mix(cIvory, cDark, smoothstep(0.35, 0.9, big) * 0.55);
        c = mix(c, cRust, smoothstep(0.6, 0.85, snoise(vOP * 0.4 + 3.0) * 0.5 + 0.5) * 0.35);
        c *= 1.0 - smoothstep(0.62, 0.8, pore) * 0.3;
        c *= 1.0 - crack * 0.45;
        // водоросли на верхних гранях, пятна коралла
        float up = smoothstep(0.25, 0.85, normalize(vON).y);
        c = mix(c, cAlgae, up * smoothstep(0.38, 0.7, snoise(vOP * 0.3 + 11.0) * 0.5 + 0.5) * 0.85);
        c = mix(c, cCoral, smoothstep(0.8, 0.9, snoise(vOP * 0.22 + 7.0) * 0.5 + 0.5) * 0.6);
        diffuseColor.rgb = c;`);
  };
  return mat;
}

export function buildTharax(rng) {
  const root = new THREE.Group();
  const parts = [];
  const add = (x) => (Array.isArray(x) ? parts.push(...x) : parts.push(x));
  // твёрдые шары по костям: по ним рыбы не проплывают насквозь
  const solids = [];
  const solidCurve = (pts, r0, r1) => { const c = new THREE.CatmullRomCurve3(pts), n = Math.max(2, Math.ceil(c.getLength() / 1.6)); for (let i = 0; i <= n; i++) { const q = c.getPointAt(i / n), r = r0 + (r1 - r0) * (i / n); solids.push({ x: q.x, y: q.y, z: q.z, r: Math.max(0.5, r + 0.25) }); } };

  // хребет: от затылка к хвосту
  const spine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-31, 2.2, 8.5), new THREE.Vector3(-18, 5.5, 5), new THREE.Vector3(-3, 6.5, 1),
    new THREE.Vector3(12, 5.5, -3), new THREE.Vector3(27, 3, -7), new THREE.Vector3(40, 1.2, -9), new THREE.Vector3(54, 0.6, -6), new THREE.Vector3(64, 0.4, 1),
  ]);
  const NV = 44;
  const gap = spine.getLength() / NV;
  for (let i = 0; i < NV; i++) {
    const t = i / (NV - 1);
    const p = spine.getPointAt(t), T = spine.getTangentAt(t);
    const s = 1 - t * 0.78;
    // тело позвонка: бочонок с перехватом
    const len = gap * 0.86;
    const body = new THREE.CylinderGeometry(1.25 * s, 1.25 * s, len, 12, 4);
    const bp = body.attributes.position;
    for (let k = 0; k < bp.count; k++) { const y = bp.getY(k) / (len / 2); const f = 1 - 0.18 * (1 - y * y); bp.setX(k, bp.getX(k) * f); bp.setZ(k, bp.getZ(k) * f); }
    body.rotateZ(Math.PI / 2);
    body.computeVertexNormals();
    add(orient(body, p, T));
    if (i % 2 === 0) solids.push({ x: p.x, y: p.y, z: p.z, r: 1.35 * s + 0.3 });
    // остистый отросток (наклонён к хвосту) и поперечные
    const spH = (t < 0.65 ? 4.2 - Math.abs(t - 0.3) * 4 : 1.2) * s + 0.4;
    const sp = new THREE.ConeGeometry(0.42 * s, spH, 6);
    sp.translate(0, spH / 2, 0); sp.rotateZ(0.45);
    add(orient(sp, p.clone().add(new THREE.Vector3(0, 0.8 * s, 0)), T));
    if (t < 0.85) for (const side of [-1, 1]) {
      const tp = new THREE.ConeGeometry(0.3 * s, 2.2 * s, 5);
      tp.translate(0, 1.1 * s, 0); tp.rotateX(side * Math.PI / 2 * 0.85);
      add(orient(tp, p, T));
    }
  }

  // рёбра: часть сломана, пара упала на дно
  const NR = 12;
  for (let i = 0; i < NR; i++) {
    const t = 0.1 + i * 0.04;
    const p = spine.getPointAt(t), T = spine.getTangentAt(t);
    const side0 = new THREE.Vector3().crossVectors(T, UP).normalize();
    const h = 15 - Math.abs(i - 4.5) * 1.3;
    for (const s of [-1, 1]) {
      const side = side0.clone().multiplyScalar(s);
      const back = T.clone().multiplyScalar(1.2);
      const broken = rng.chance(0.22);
      const pts = [
        p.clone(),
        p.clone().add(side.clone().multiplyScalar(3)).addScaledVector(UP, h * 0.35).add(back),
        p.clone().add(side.clone().multiplyScalar(9)).addScaledVector(UP, h * 0.85).addScaledVector(back, 1.6),
        p.clone().add(side.clone().multiplyScalar(14.5)).addScaledVector(UP, h * 0.7).addScaledVector(back, 2),
        p.clone().add(side.clone().multiplyScalar(17.5)).addScaledVector(UP, h * 0.15 - 1).addScaledVector(back, 2.2),
      ];
      const used = broken ? pts.slice(0, 3 + (rng.chance(0.5) ? 1 : 0)) : pts;
      add(taperTube(used, 0.78 - i * 0.02, broken ? 0.38 : 0.2, 30, 9));
      solidCurve(used, 0.78 - i * 0.02, broken ? 0.38 : 0.2);
    }
  }
  // упавшие рёбра у хвоста
  for (let i = 0; i < 3; i++) {
    const x = 20 + i * 9, z = 8 + i * 4;
    const fp = [new THREE.Vector3(x, 0.2, z), new THREE.Vector3(x + 4, 1.4, z + 4), new THREE.Vector3(x + 9, 0.8, z + 6), new THREE.Vector3(x + 12, 0.1, z + 5)];
    add(taperTube(fp, 0.6, 0.22, 20, 8));
    solidCurve(fp, 0.6, 0.22);
  }

  // ---------- череп ----------
  const H = new THREE.Vector3(-40, 4.6, 10.5); // центр черепной коробки
  const cran = new THREE.SphereGeometry(1, 30, 20);
  {
    const p = cran.attributes.position;
    for (let k = 0; k < p.count; k++) {
      let x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      // затылочный гребень и сплющенное дно
      if (y < 0) y *= 0.55;
      if (x > 0) { y += x * x * 0.25 * Math.max(0, y); }
      p.setXYZ(k, x * 6.8, y * 4.4, z * 5.2);
    }
    cran.computeVertexNormals();
    cran.translate(H.x, H.y, H.z);
  }
  add(cran);
  // череп и морда
  for (const [dx, r] of [[0, 4.6], [3.2, 4], [-3.2, 4.2]]) solids.push({ x: H.x + dx, y: H.y, z: H.z, r });
  for (const [dx, r] of [[-8, 3], [-11.5, 2.4], [-15, 1.8]]) solids.push({ x: H.x + dx, y: H.y - 1.2, z: H.z, r });
  // морда: сужается вперёд, сплюснута
  const snout = new THREE.CylinderGeometry(1.5, 3.6, 13, 18, 6);
  {
    const p = snout.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setX(k, p.getX(k) * 1.0); p.setZ(k, p.getZ(k) * 1.0); p.setY(k, y); }
    snout.rotateZ(Math.PI / 2); // ось Y → −X (узкий конец вперёд)
    snout.scale(1, 0.62, 1);
    snout.computeVertexNormals();
    snout.translate(H.x - 10.5, H.y - 1.6, H.z);
  }
  add(snout);
  // скруглённый кончик морды
  const nose = new THREE.SphereGeometry(1.5, 16, 10); nose.scale(1.1, 0.62, 1); nose.translate(H.x - 17, H.y - 1.6, H.z); add(nose);
  // ноздри-бугры и надбровья
  for (const s of [-1, 1]) {
    const nb = new THREE.SphereGeometry(0.9, 10, 8); nb.scale(1.4, 0.7, 1); nb.translate(H.x - 16.2, H.y - 0.6, H.z + s * 1.1); add(nb);
    add(taperTube([new THREE.Vector3(H.x - 6.5, H.y + 2.4, H.z + s * 1.6), new THREE.Vector3(H.x - 3.5, H.y + 3.4, H.z + s * 3.8), new THREE.Vector3(H.x - 0.5, H.y + 3.2, H.z + s * 5)], 0.9, 0.5, 12, 8));
    // рога назад и вверх
    add(taperTube([new THREE.Vector3(H.x + 1, H.y + 3, H.z + s * 3.6), new THREE.Vector3(H.x + 6, H.y + 7, H.z + s * 6.5), new THREE.Vector3(H.x + 12, H.y + 8.5, H.z + s * 8), new THREE.Vector3(H.x + 16, H.y + 6.5, H.z + s * 7.5)], 1.25, 0.12, 30, 10));
    // скуловая дуга
    add(taperTube([new THREE.Vector3(H.x - 9, H.y - 1.8, H.z + s * 3.2), new THREE.Vector3(H.x - 4, H.y - 1.2, H.z + s * 5.4), new THREE.Vector3(H.x + 2, H.y - 0.8, H.z + s * 5.4)], 0.8, 0.6, 14, 8));
  }
  // зубы верхней челюсти
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const x = H.x - 16 + i * 1.25;
    const w = 1.5 + (i / 8) * 2;
    const tooth = new THREE.ConeGeometry(0.28 + i * 0.015, 1.3 + (i % 3) * 0.25, 6);
    tooth.rotateX(Math.PI); tooth.translate(x, H.y - 3.1 - (i / 8) * 0.4, H.z + s * w * 0.85);
    add(tooth);
  }
  // нижняя челюсть: отвалилась и лежит на песке, чуть повёрнута
  const jaw = [];
  for (const s of [-1, 1]) {
    jaw.push(...taperTube([new THREE.Vector3(-6, 0, s * 4.2), new THREE.Vector3(-1, 0.3, s * 3.4), new THREE.Vector3(6, 0.2, s * 2.2), new THREE.Vector3(11, 0, s * 0.6)], 1.1, 0.7, 20, 9));
    for (let i = 0; i < 8; i++) {
      const tth = new THREE.ConeGeometry(0.26, 1.1 + (i % 2) * 0.3, 6);
      const x = 9.5 - i * 1.3, z = s * (0.9 + i * 0.4);
      tth.translate(x, 1.1, z); jaw.push(tth);
    }
  }
  const jawG = merge(jaw);
  jawG.rotateY(Math.PI + 0.35); // подбородок к −X
  jawG.translate(H.x - 6, 0.6, H.z + 7.5);
  add(jawG);

  const bones = new THREE.Mesh(merge(parts), boneMaterial());
  root.add(bones);

  // глазницы: тёмные впадины и тлеющий изумрудный свет
  const dark = new THREE.MeshBasicMaterial({ color: '#0a0806' });
  const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4fe08a').multiplyScalar(2.2) });
  for (const s of [-1, 1]) {
    // впадина чуть утоплена в кость, свет — у самого края глазницы
    const sock = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), dark);
    sock.scale.set(1.15, 0.8, 0.55);
    sock.position.set(H.x - 4.6, H.y + 1.4, H.z + s * 4.0);
    root.add(sock);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), glowM);
    ember.position.set(H.x - 4.9, H.y + 1.3, H.z + s * 4.55);
    root.add(ember);
  }
  root.userData.eyes = glowM;
  root.userData.solids = solids;

  // колонии полипов и трубчатых червей на верхних гранях костей
  const polypGeo = new THREE.IcosahedronGeometry(0.32, 1); polypGeo.scale(1, 0.6, 1);
  const polyps = new THREE.InstancedMesh(polypGeo, new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#301020', emissiveIntensity: 0.3 }), 220);
  const wormGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.8, 6); wormGeo.translate(0, 0.4, 0);
  const worms = new THREE.InstancedMesh(wormGeo, new THREE.MeshStandardMaterial({ color: '#f0e0c8', roughness: 0.5 }), 160);
  const tips = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a7a').multiplyScalar(1.6) }), 160);
  const palette = ['#e0607e', '#f09a4a', '#9a5ad8', '#e8d050', '#5ad0c8'].map((c) => new THREE.Color(c));
  const pos = bones.geometry.attributes.position, nor = bones.geometry.attributes.normal;
  const d = new THREE.Object3D();
  let np = 0, nw = 0;
  for (let tries = 0; tries < 6000 && (np < 220 || nw < 160); tries++) {
    const k = Math.floor(rng.float(0, pos.count - 1));
    if (nor.getY(k) < 0.75 || pos.getY(k) < 1) continue;
    d.position.set(pos.getX(k), pos.getY(k), pos.getZ(k));
    d.rotation.set(rng.float(-0.3, 0.3), rng.float(0, 6.28), rng.float(-0.3, 0.3));
    if (np < 220 && rng.chance(0.6)) {
      d.scale.setScalar(rng.float(0.5, 1.1)); d.updateMatrix();
      polyps.setMatrixAt(np, d.matrix); polyps.setColorAt(np, palette[Math.floor(rng.float(0, 4.99))]); np++;
    } else if (nw < 160) {
      d.scale.set(1, rng.float(0.6, 1.5), 1); d.updateMatrix();
      worms.setMatrixAt(nw, d.matrix);
      d.position.y += 0.8 * d.scale.y; d.scale.setScalar(1); d.updateMatrix(); tips.setMatrixAt(nw, d.matrix);
      nw++;
    }
  }
  polyps.count = np; worms.count = nw; tips.count = nw;
  root.add(polyps, worms, tips);
  return root;
}
