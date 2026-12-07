import * as THREE from 'three';

// Дракон из света: тысячи светящихся частиц по форме тела, шеи, головы, рогов, лап, хвоста и крыльев.
// Крылья взмахивают в шейдере, по телу бегут волны света. Вперёд — +X, вверх — +Y.

function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const SPINE = [
  [5.6, 3.3, 0], [4.7, 3.0, 0], [3.7, 2.0, 0], [2.4, 0.9, 0], [0.8, 0.25, 0], [-0.8, 0.0, 0], [-2.4, 0.15, 0],
  [-4.0, 0.55, 0], [-5.6, 0.45, 0], [-7.2, -0.1, 0], [-8.6, -0.7, 0], [-9.8, -0.5, 0],
];
// толщина вдоль хребта (0 — голова, 1 — кончик хвоста)
function radiusAt(u) {
  if (u < 0.06) return 0.42;
  if (u < 0.22) return 0.32 + (u - 0.06) * 1.6;
  if (u < 0.45) return 0.9 - Math.abs(u - 0.36) * 1.2;
  return Math.max(0.04, 0.72 * (1 - (u - 0.45) / 0.55) ** 1.3);
}

export class LightDragon {
  constructor(color, seed = 1, count = 16000) {
    const R = rnd(seed * 7919 + 13);
    const spine = new THREE.CatmullRomCurve3(SPINE.map((p) => new THREE.Vector3(...p)));
    const pos = [], info = [];   // info: часть (0 тело, 1 крыло лев., 2 крыло прав.), u вдоль, яркость, фаза
    const push = (v, part, u, bright) => { pos.push(v.x, v.y, v.z); info.push(part, u, bright, R() * 6.28); };

    // тело: точки ближе к поверхности
    const frames = spine.computeFrenetFrames(200, false);
    const nBody = Math.floor(count * 0.42);
    for (let i = 0; i < nBody; i++) {
      const u = Math.pow(R(), 0.85);
      const idx = Math.min(199, Math.floor(u * 199));
      const c = spine.getPointAt(u);
      const n = frames.normals[idx], b = frames.binormals[idx];
      const a = R() * Math.PI * 2;
      const rr = radiusAt(u) * (0.75 + R() * 0.3);
      const v = c.clone().addScaledVector(n, Math.cos(a) * rr).addScaledVector(b, Math.sin(a) * rr * 0.85);
      push(v, 0, u, 0.5 + (Math.cos(a) > 0.6 ? 0.5 : 0));
    }
    // голова, челюсть, рога
    const head = new THREE.Vector3(...SPINE[0]);
    for (let i = 0; i < count * 0.07; i++) {
      const a = R() * Math.PI * 2, e = R() * Math.PI;
      const v = new THREE.Vector3(Math.cos(e) * 0.85, Math.sin(e) * Math.cos(a) * 0.36, Math.sin(e) * Math.sin(a) * 0.36);
      v.applyAxisAngle(new THREE.Vector3(0, 0, 1), -0.35).add(head).add(new THREE.Vector3(0.55, -0.15, 0));
      push(v, 0, 0, 0.9);
    }
    for (const side of [-1, 1]) {
      const horn = new THREE.CatmullRomCurve3([
        head.clone().add(new THREE.Vector3(0.0, 0.3, side * 0.18)),
        head.clone().add(new THREE.Vector3(-0.7, 1.0, side * 0.42)),
        head.clone().add(new THREE.Vector3(-1.6, 1.3, side * 0.6)),
        head.clone().add(new THREE.Vector3(-2.2, 1.0, side * 0.7)),
      ]);
      for (let i = 0; i < count * 0.02; i++) { const t = R(); push(horn.getPointAt(t).add(new THREE.Vector3(0, (R() - 0.5) * 0.08 * (1 - t), (R() - 0.5) * 0.08)), 0, 0, 1.1); }
      // ветвь рога
      const tine = new THREE.CatmullRomCurve3([horn.getPointAt(0.45), horn.getPointAt(0.45).add(new THREE.Vector3(0.2, 0.7, side * 0.15))]);
      for (let i = 0; i < count * 0.006; i++) push(tine.getPointAt(R()), 0, 0, 1.1);
    }
    // лапы
    const legs = [[0.8, 0.0], [-2.3, 0.0]];
    for (const [x] of legs) for (const side of [-1, 1]) {
      const leg = new THREE.CatmullRomCurve3([new THREE.Vector3(x, -0.1, side * 0.5), new THREE.Vector3(x + 0.4, -1.0, side * 0.75), new THREE.Vector3(x + 0.1, -1.8, side * 0.8), new THREE.Vector3(x + 0.6, -2.0, side * 0.85)]);
      for (let i = 0; i < count * 0.012; i++) { const t = R(); push(leg.getPointAt(t).add(new THREE.Vector3((R() - 0.5) * 0.2, (R() - 0.5) * 0.2, (R() - 0.5) * 0.2).multiplyScalar(1 - t * 0.7)), 0, 0.3, 0.7); }
    }
    // крылья: кости и перепонка с вырезами по краю
    for (const side of [-1, 1]) {
      const part = side < 0 ? 1 : 2;
      const sh = new THREE.Vector3(1.4, 0.9, side * 0.55);
      const wrist = new THREE.Vector3(-0.2, 4.2, side * 3.2);
      const tips = [[3.4, 6.6, 5.6], [-0.8, 7.4, 8.4], [-4.4, 5.6, 9.4], [-6.6, 2.8, 8.0]].map(([x, y, z]) => new THREE.Vector3(x, y, side * z));
      const root = new THREE.Vector3(-2.6, 0.5, side * 0.5);
      const bone = (a, b, n, br) => { for (let i = 0; i < n; i++) { const t = R(); push(a.clone().lerp(b, t).add(new THREE.Vector3((R() - 0.5) * 0.12, (R() - 0.5) * 0.12, (R() - 0.5) * 0.12)), part, t, br); } };
      bone(sh, wrist, count * 0.012, 0.95);
      for (const tip of tips) bone(wrist, tip, count * 0.009, 0.8);
      // перепонка: треугольники между пальцами, край прогнут внутрь
      const fan = [sh, ...tips.map((t) => t), root];
      for (let k = 0; k < tips.length; k++) {
        const a = k === 0 ? sh : tips[k - 1], b = tips[k];
        const n = Math.floor(count * 0.085);
        for (let i = 0; i < n; i++) {
          let x = R(), y = R();
          if (x + y > 1) { x = 1 - x; y = 1 - y; }
          const v = wrist.clone().multiplyScalar(1 - x - y).addScaledVector(a, x).addScaledVector(b, y);
          // вырез между пальцами: точки у края «прогибаются» к запястью
          const edge = x + y;
          const notch = Math.sin(Math.PI * (y / Math.max(0.001, edge))) * 0.28;
          if (edge > 1 - notch) continue;
          // у кромки перепонка светится ярче
          push(v, part, edge, 0.22 + R() * 0.2 + (edge > 0.8 - notch ? 0.45 : 0));
        }
      }
      // нижняя часть перепонки до бедра
      for (let i = 0; i < count * 0.08; i++) {
        let x = R(), y = R();
        if (x + y > 1) { x = 1 - x; y = 1 - y; }
        const v = sh.clone().multiplyScalar(1 - x - y).addScaledVector(tips[3], x).addScaledVector(root, y);
        push(v, part, x, 0.22 + R() * 0.2);
      }
      void fan;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
    this.uniforms = {
      uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uFlap: { value: 0 }, uScale: { value: innerHeight * 0.5 },
      uAlpha: { value: 1 }, uSize: { value: 1 }, uDissolve: { value: 0 }, uSeed: { value: seed },
    };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aInfo;
        uniform float uTime, uFlap, uScale, uAlpha, uSize, uDissolve, uSeed;
        varying float vB; varying float vA;
        void main(){
          vec3 p = position;
          float part = aInfo.x, u = aInfo.y, br = aInfo.z, ph = aInfo.w;
          // хребет волнуется, хвост качается
          if (part < 0.5) {
            float k = smoothstep(0.35, 1.0, u);
            p.y += sin(u*9.0 - uTime*1.6 + uSeed) * 0.35 * k;
            p.z += sin(u*6.0 - uTime*1.1 + uSeed) * 0.6 * k;
          } else {
            // взмах крыла вокруг оси плеча
            float side = part < 1.5 ? -1.0 : 1.0;
            vec2 yz = vec2(p.y - 0.9, p.z - side*0.55);
            float ang = uFlap * side * (0.35 + 0.65*clamp(length(yz)/9.0, 0.0, 1.0));
            float c = cos(ang), s = sin(ang);
            yz = vec2(c*yz.x - s*yz.y, s*yz.x + c*yz.y);
            p.y = yz.x + 0.9; p.z = yz.y + side*0.55;
          }
          // лёгкое дрожание частиц и распад
          p += vec3(sin(uTime*1.7 + ph*3.0), cos(uTime*1.3 + ph*5.0), sin(uTime*1.1 + ph*7.0)) * (0.03 + uDissolve*2.5);
          p.y += uDissolve * uDissolve * ph * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // по телу бежит волна света от головы к хвосту
          float wave = 0.55 + 0.45 * sin(u*14.0 - uTime*3.0);
          vB = br * wave * (0.8 + 0.2*sin(uTime*4.0 + ph*9.0));
          vA = uAlpha * (1.0 - uDissolve);
          gl_PointSize = uSize * (0.8 + br*1.0) * uScale / -mv.z * 0.13;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vB; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          vec3 c = mix(uColor, vec3(1.0), smoothstep(0.9, 1.6, vB) * 0.6);
          gl_FragColor = vec4(c * a * (0.35 + vB) * 1.3 * vA, a * vA);
        }
      `,
    }));
    this.points.frustumCulled = false;
    this.object = new THREE.Group();
    this.object.add(this.points);
  }

  update(t, flap = null) {
    this.uniforms.uTime.value = t;
    this.uniforms.uFlap.value = flap ?? Math.sin(t * 1.4 + this.uniforms.uSeed.value) * 0.55;
  }

  resize() { this.uniforms.uScale.value = innerHeight * 0.5; }
}
