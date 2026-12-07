import * as THREE from 'three';
import { BufferGeometryUtils } from 'three';
import { NOISE3, CAUSTICS } from '../render/glsl.js';
import { Rng, makeNoise2D, smooth, clamp } from '../core/random.js';

// Колыбель — первобытное мелководье над Источником.
// Плоскость, где плавают существа: y = 0. Дно — около y = -7.

const FOG_DARK = new THREE.Color('#040a12');
const DIM = { value: 1 }; // общая «яркость дня» для пола и водорослей
export const WORLD = {
  radius: 140,          // граница игровой области эпизода 1
  floorY: -7,
  rift: new THREE.Vector2(0, -158),   // Разлом — север
  tree: new THREE.Vector3(150, -10, -150), // затопленное Древо — северо-восток
  zones: { golden: 35, meadow: 90, edge: 140 },
};

export function zoneAt(x, z) {
  const r = Math.hypot(x, z);
  if (z < -105 && Math.abs(x) < 60) return 'rift';
  if (r < WORLD.zones.golden) return 'golden';
  if (r < WORLD.zones.meadow) return 'meadow';
  return 'edge';
}

const FOG = {
  golden: new THREE.Color('#1b5a63'),
  meadow: new THREE.Color('#0d4a4f'),
  edge:   new THREE.Color('#0b2442'),
  rift:   new THREE.Color('#1d1036'),
};

function withFog(uniforms) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]);
  if (uniforms.uDim) u.uDim = DIM; // общий, не копия
  return u;
}

export class Cradle {
  constructor(scene, quality, seed = 4) {
    this.scene = scene;
    this.q = quality;
    this.rng = new Rng(seed);
    this.noise = makeNoise2D(seed * 13 + 1);
    this.time = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.fogColor = FOG.golden.clone();
    scene.fog = new THREE.FogExp2(this.fogColor.clone(), 0.021);
    scene.background = this.fogColor.clone();
    this.uniformsToTick = [];

    this.buildLights();
    this.buildFloor();
    this.buildRocks();
    this.buildFronds();
    this.buildSponges();
    this.buildSource();
    this.buildRift();
    this.buildTree();
    this.buildBlight();
    this.buildParticles();
    if (quality.rays) this.buildRays();
  }

  // Высота дна (в мировых координатах).
  heightAt(x, z) {
    const n = this.noise;
    let h = WORLD.floorY;
    h += n(x * 0.012, z * 0.012) * 2.2;            // большие дюны
    h += n(x * 0.05 + 7, z * 0.05 - 3) * 0.5;       // холмики
    // песчаная рябь
    h += Math.sin((x * 0.8 + z * 0.35) + n(x * 0.03, z * 0.03) * 4) * 0.06;
    // впадина Источника в центре
    const r = Math.hypot(x, z);
    h -= (1 - smooth(0, 16, r)) * 2.4;
    h += smooth(10, 18, r) * (1 - smooth(18, 30, r)) * 0.7; // валик вокруг
    // склон к Разлому
    const dr = Math.hypot(x - WORLD.rift.x, (z - WORLD.rift.y) * 0.6);
    h -= (1 - smooth(10, 70, dr)) * 9;
    // дальние края уходят в глубину
    h -= smooth(150, 230, r) * 14;
    return h;
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight('#9fe8ff', '#4a3a1a', 1.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#d8f6ff', 2.0);
    sun.position.set(20, 60, 25);
    this.scene.add(sun);
    this.hemi = hemi; this.sun = sun;
    this.sourceLight = new THREE.PointLight('#ffc76a', 260, 55, 1.6);
    this.sourceLight.position.set(0, WORLD.floorY + 1, 0);
    this.scene.add(this.sourceLight);
  }

  buildFloor() {
    const size = 480, seg = this.q.fronds < 0.5 ? 170 : 240;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, this.heightAt(x, z));
    }
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: withFog({
        uTime: { value: 0 }, uDim: DIM,
        uSand: { value: new THREE.Color('#c9a874') },
        uSandDark: { value: new THREE.Color('#6d5a40') },
        uMeadow: { value: new THREE.Color('#3f7a52') },
        uEdge: { value: new THREE.Color('#2b3f6a') },
        uGold: { value: new THREE.Color('#ffcf7a') },
        uRift: { value: new THREE.Color('#9b4dff') },
        uRiftPos: { value: WORLD.rift },
        uLightDir: { value: new THREE.Vector3(0.3, 1, 0.35).normalize() },
      }),
      vertexShader: /* glsl */ `
        varying vec3 vWorld; varying vec3 vNormal;
        #include <fog_pars_vertex>
        void main(){
          vec4 wp = modelMatrix * vec4(position,1.0);
          vWorld = wp.xyz; vNormal = normal;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime, uDim; uniform vec3 uSand, uSandDark, uMeadow, uEdge, uGold, uRift, uLightDir;
        uniform vec2 uRiftPos;
        varying vec3 vWorld; varying vec3 vNormal;
        #include <fog_pars_fragment>
        ${NOISE3}
        ${CAUSTICS}
        void main(){
          vec2 p = vWorld.xz;
          float r = length(p);
          float n1 = snoise(vec3(p*0.09, 1.0));
          float n2 = snoise(vec3(p*0.6, 3.0));
          vec3 sand = mix(uSandDark, uSand, 0.55 + 0.25*n1 + 0.12*n2);
          // зоны: золото центра, зелень лугов, синева кромки
          float meadow = smoothstep(28.0, 45.0, r) * (1.0 - smoothstep(85.0, 110.0, r));
          float edge = smoothstep(85.0, 125.0, r);
          sand = mix(sand, mix(sand, uMeadow, 0.55 + 0.2*n1), meadow);
          sand = mix(sand, uEdge, edge * 0.7);
          // мелкие камешки
          float peb = smoothstep(0.72, 0.8, snoise(vec3(p*2.2, 5.0)));
          sand *= 1.0 - peb*0.35;
          // свет
          vec3 N = normalize(vNormal);
          float diff = clamp(dot(N, uLightDir), 0.0, 1.0);
          vec3 col = sand * (0.35 + 0.75*diff);
          // каустика, ярче у центра и слабее в глубине
          float depthFade = clamp(1.0 - (-vWorld.y - 6.0) / 14.0, 0.0, 1.0);
          float c = caustics(p * 0.38, uTime * 0.8);
          col += vec3(0.7, 0.95, 1.0) * c * 0.24 * depthFade * (1.0 - edge*0.6);
          // сияние Источника
          float src = exp(-r*0.07);
          col += uGold * src * (0.32 + 0.06*sin(uTime*1.3));
          col += uGold * exp(-r*0.45) * 0.9;
          // трещины Разлома
          vec2 rp = p - uRiftPos;
          float rd = length(rp * vec2(1.0, 0.6));
          float crack = smoothstep(0.08, 0.0, abs(snoise(vec3(p*0.07, uTime*0.05)) ) - 0.02);
          float riftGlow = exp(-rd*0.03);
          col = mix(col, col*vec3(0.3,0.22,0.5), smoothstep(90.0, 30.0, rd));
          col += uRift * (crack * riftGlow * 0.85 + exp(-rd*0.06)*0.4);
          gl_FragColor = vec4(col * uDim, 1.0);
          #include <fog_fragment>
        }
      `,
    });
    this.uniformsToTick.push(mat.uniforms);
    const mesh = new THREE.Mesh(geo, mat);
    this.group.add(mesh);
    this.floor = mesh;
  }

  buildRocks() {
    const rng = this.rng;
    const baseGeo = BufferGeometryUtils.mergeVertices(new THREE.IcosahedronGeometry(1, 4));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 });
    const count = 46;
    for (let k = 0; k < count; k++) {
      const geo = baseGeo.clone();
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const seed = rng.float(0, 100);
      const tint = rng.float(0, 1);
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        const d = 1 + this.noise(v.x * 1.3 + seed, v.y * 1.3 + v.z) * 0.28 + this.noise(v.x * 3 + seed, v.z * 3) * 0.08;
        v.multiplyScalar(d);
        v.y *= 0.62;
        pos.setXYZ(i, v.x, v.y, v.z);
        const top = clamp(v.y + 0.5, 0, 1);
        const c = new THREE.Color().setHSL(0.08 + tint * 0.5, 0.18, 0.18 + top * 0.18);
        if (top > 0.75) c.lerp(new THREE.Color('#5b8f6a'), 0.35 * (tint > 0.5 ? 1 : 0.3)); // мох на верхушке
        colors.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const [x, z] = rng.ring(30, 175);
      const s = rng.float(1.2, 4.8) * (Math.hypot(x, z) > 100 ? 1.4 : 1);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, this.heightAt(x, z) + s * 0.15, z);
      m.scale.setScalar(s);
      m.rotation.set(rng.float(-0.3, 0.3), rng.float(0, 6.28), rng.float(-0.3, 0.3));
      this.group.add(m);
    }
  }

  // Водоросли: тонкие сужающиеся листья, изогнутые и собранные в кустики; качаются в течении.
  buildFronds() {
    const rng = this.rng;
    const count = Math.floor(5200 * this.q.fronds);
    // лист: узкий у основания, шире в середине, острый кончик, с изгибом
    const seg = this.q.fronds < 0.5 ? 9 : 14;
    const geo = new THREE.PlaneGeometry(1, 1, 2, seg);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) + 0.5;                 // 0..1 по высоте
      const w = Math.sin(Math.min(1, h * 1.08) * Math.PI) * 0.9 + 0.1 * (1 - h);
      p.setX(i, p.getX(i) * 0.16 * w);
      p.setY(i, h);
      p.setZ(i, Math.pow(h, 2) * 0.35 + Math.abs(p.getX(i)) * 0.6); // изгиб и желобок по центру
    }
    geo.computeVertexNormals();
    const info = new Float32Array(count * 4);
    const mesh = new THREE.InstancedMesh(geo, null, count);
    const dummy = new THREE.Object3D();
    let placed = 0;
    while (placed < count) {
      // кустик из нескольких листьев
      const [cx, cz] = rng.ring(18, 152);
      const r = Math.hypot(cx, cz);
      const inMeadow = r > 34 && r < 95;
      const patch = this.noise(cx * 0.035, cz * 0.035);
      if (!inMeadow && rng.chance(0.7)) continue;
      if (patch < -0.1 && rng.chance(0.85)) continue;
      const deep = r > 95 ? 1 : 0;
      const n = rng.int(4, 9);
      const hue = rng.float(0, 1);
      for (let k = 0; k < n && placed < count; k++) {
        const x = cx + rng.float(-0.5, 0.5), z = cz + rng.float(-0.5, 0.5);
        const tall = (deep ? rng.float(2.5, 5.5) : rng.float(1.0, 2.8)) * (0.7 + rng.next() * 0.5);
        dummy.position.set(x, this.heightAt(x, z) - 0.05, z);
        dummy.rotation.set(rng.float(-0.25, 0.25), rng.float(0, Math.PI * 2), rng.float(-0.25, 0.25));
        dummy.scale.set(rng.float(0.8, 1.5), tall, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        info.set([rng.float(0, 6.28), deep, hue + rng.float(-0.08, 0.08), tall], placed * 4);
        placed++;
      }
    }
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
    mesh.material = new THREE.ShaderMaterial({
      fog: true,
      side: THREE.DoubleSide,
      uniforms: withFog({ uTime: { value: 0 }, uDim: DIM, uLight: { value: new THREE.Vector3(0.3, 1, 0.35).normalize() } }),
      vertexShader: /* glsl */ `
        attribute vec4 aInfo; // фаза, глубоководная, оттенок, высота
        uniform float uTime;
        varying float vH; varying vec4 vInfo; varying vec3 vN; varying float vX;
        #include <fog_pars_vertex>
        void main(){
          float h = position.y;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0);
          float sway = sin(uTime*1.1 + aInfo.x + wp.x*0.08 + wp.z*0.05) * 0.6 + sin(uTime*2.3 + aInfo.x*2.0) * 0.15;
          wp.x += sway * h*h * aInfo.w * 0.35;
          wp.z += cos(uTime*0.9 + aInfo.x + wp.x*0.06) * 0.35 * h*h * aInfo.w * 0.3;
          vH = h; vInfo = aInfo; vX = position.x;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vH; varying vec4 vInfo; varying vec3 vN; varying float vX; uniform float uTime, uDim; uniform vec3 uLight;
        #include <fog_pars_fragment>
        void main(){
          vec3 base = mix(vec3(0.03,0.12,0.06), vec3(0.03,0.05,0.14), vInfo.y);
          vec3 mid  = mix(vec3(0.12,0.48,0.22), vec3(0.12,0.22,0.55), vInfo.y);
          vec3 tip  = mix(vec3(0.6,1.0,0.5), vec3(0.6,0.55,1.0), vInfo.y);
          mid = mix(mid, vec3(0.42,0.5,0.12), clamp(vInfo.z, 0.0, 1.0)*0.45*(1.0-vInfo.y));
          vec3 col = mix(base, mid, smoothstep(0.0, 0.55, vH));
          // прожилка по центру листа
          col *= 0.85 + 0.3*smoothstep(0.02, 0.0, abs(vX));
          float diff = abs(dot(normalize(vN), uLight));
          col *= 0.55 + 0.6*diff;
          // просвет: верхушки светятся, как будто солнце насквозь
          float glow = smoothstep(0.7, 1.0, vH) * (0.75 + 0.35*sin(uTime*2.0 + vInfo.x*3.0));
          col += tip * glow * 0.9;
          gl_FragColor = vec4(col * uDim, 1.0);
          #include <fog_fragment>
        }
      `,
    });
    this.uniformsToTick.push(mesh.material.uniforms);
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  // Светящиеся губки и шарики на камнях кромки.
  buildSponges() {
    const rng = this.rng;
    const count = 220;
    const geo = new THREE.SphereGeometry(1, 12, 8);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 1.0 });
    mat.emissive = new THREE.Color('#ffffff');
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const [x, z] = rng.ring(60, 170);
      const s = rng.float(0.12, 0.45);
      dummy.position.set(x, this.heightAt(x, z) + s * 0.6, z);
      dummy.scale.set(s, s * rng.float(0.8, 1.6), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const r = Math.hypot(x, z);
      c.setHSL(r > 100 ? rng.float(0.55, 0.78) : rng.float(0.42, 0.55), 0.9, 0.28);
      mesh.setColorAt(i, c);
    }
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * 1.6;');
    };
    this.group.add(mesh);
  }

  // Источник: светящаяся воронка на дне.
  buildSource() {
    const y = this.heightAt(0, 0);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 32, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.6) })
    );
    core.position.set(0, y + 0.6, 0);
    this.group.add(core);
    this.sourceCore = core;

    const glowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffbf5e') } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime; uniform vec3 uColor;
        void main(){
          vec2 d = vUv-0.5; float r = length(d)*2.0;
          float a = exp(-r*5.0)*0.55 + exp(-r*2.2)*0.12;
          float ang = atan(d.y,d.x);
          a *= 0.85 + 0.15*sin(ang*7.0 + uTime*0.8) * smoothstep(0.1,0.6,r);
          a *= 0.9 + 0.1*sin(uTime*1.3);
          gl_FragColor = vec4(uColor * a, a);
        }`,
    });
    this.uniformsToTick.push(glowMat.uniforms);
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), glowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(0, y + 1.2, 0);
    this.group.add(disc);

    // столб света вверх
    const pillarMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime;
        void main(){
          float edge = sin(vUv.x*3.14159);
          float a = pow(edge, 3.0) * pow(1.0 - vUv.y, 1.6) * 0.07;
          a *= 0.75 + 0.25*sin(vUv.y*14.0 - uTime*2.0);
          gl_FragColor = vec4(vec3(1.0,0.8,0.45)*a, a);
        }`,
    });
    this.uniformsToTick.push(pillarMat.uniforms);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(5, 9, 14, 32, 1, true), pillarMat);
    pillar.position.set(0, y + 7, 0);
    this.group.add(pillar);
  }

  buildRift() {
    this.riftLight = new THREE.PointLight('#a35cff', 500, 70, 1.5);
    this.riftLight.position.set(WORLD.rift.x, WORLD.floorY - 2, WORLD.rift.y + 20);
    this.scene.add(this.riftLight);
  }

  // Лужи Скверны в Разломе: чёрно-лиловая слизь с застывшими искрами внутри.
  buildBlight() {
    const rng = this.rng;
    this.blight = [];
    const spots = [[-30, -118, 7], [-8, -128, 9], [18, -114, 6], [36, -126, 8], [-46, -112, 5], [4, -110, 4.5], [-20, -133, 5], [48, -112, 4.5]];
    const u = { uTime: { value: 0 } };
    this.uniformsToTick.push(u);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: u,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE3}
        void main(){
          vec2 q = vUv - 0.5; float r = length(q) * 2.0;
          float edge = r + snoise(vec3(q * 5.0, uTime * 0.15)) * 0.18;
          float body = smoothstep(1.0, 0.75, edge);
          vec3 col = mix(vec3(0.02, 0.0, 0.05), vec3(0.16, 0.04, 0.28), smoothstep(0.9, 0.2, edge));
          // застывшие искры внутри
          vec2 g = q * 28.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
          float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
          float star = step(0.86, h) * smoothstep(0.22, 0.0, length(f)) * (0.5 + 0.5 * sin(uTime * 2.0 + h * 40.0));
          col += vec3(0.75, 0.55, 1.0) * star * 1.6 * body;
          float rim = smoothstep(0.7, 0.95, edge) * body;
          col += vec3(0.5, 0.2, 1.0) * rim * 0.9;
          gl_FragColor = vec4(col, body * 0.92);
        }`,
    });
    for (const [x, z, r] of spots) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rng.float(0, 6.28);
      m.position.set(x, this.heightAt(x, z) + 0.12, z);
      m.renderOrder = 2;
      this.group.add(m);
      this.blight.push({ x, z, r });
    }
  }

  // насколько клетка в Скверне: 0 — нет, 1 — в самой середине лужи
  blightAt(x, z) {
    let k = 0;
    for (const b of this.blight) {
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < b.r) k = Math.max(k, 1 - (d / b.r) * 0.5);
    }
    return k;
  }

  // Затопленное Древо: огромный тёмный ствол с корнями и тусклыми золотыми прожилками.
  buildTree() {
    const g = new THREE.Group();
    const barkMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: withFog({ uTime: { value: 0 }, uEye: { value: 0 } }),
      vertexShader: /* glsl */ `
        varying vec3 vWorld; varying vec3 vN;
        #include <fog_pars_vertex>
        ${NOISE3}
        void main(){
          vec3 p = position;
          float n = snoise(p*0.05)*3.0 + snoise(p*0.18)*0.8;
          p += normal * n;
          vec4 wp = modelMatrix * vec4(p,1.0);
          vWorld = wp.xyz; vN = normalize(mat3(modelMatrix)*normal);
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorld; varying vec3 vN; uniform float uTime; uniform float uEye;
        #include <fog_pars_fragment>
        ${NOISE3}
        void main(){
          float bark = snoise(vec3(vWorld.x*0.08, vWorld.y*0.02, vWorld.z*0.08));
          vec3 col = mix(vec3(0.03,0.035,0.04), vec3(0.09,0.08,0.07), bark*0.5+0.5);
          col *= 0.6 + 0.4*clamp(vN.y*0.5+0.5, 0.0, 1.0);
          float vein = smoothstep(0.03, 0.0, abs(snoise(vWorld*0.03 + vec3(0.0, uTime*0.02, 0.0))));
          col += vec3(1.0,0.7,0.3) * vein * (0.25 + 0.15*sin(uTime*0.7 + vWorld.y*0.1)) * (1.0 + uEye*5.0);
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }
      `,
    });
    this.uniformsToTick.push(barkMat.uniforms);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(22, 34, 150, 48, 30), barkMat);
    trunk.position.y = 40;
    g.add(trunk);
    const rng = this.rng;
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2 + rng.float(-0.2, 0.2);
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const rr = 26 + t * rng.float(45, 75);
        pts.push(new THREE.Vector3(Math.cos(ang + t * 0.3) * rr, -20 - t * 10 + Math.sin(t * 3) * 6, Math.sin(ang + t * 0.3) * rr));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const root = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, rng.float(5, 9), 12), barkMat);
      g.add(root);
    }
    // «глаз»: щель с янтарным светом на коре, обычно закрыта (кат-сцена К-01)
    const eye = new THREE.Group();
    const eyeU = { uOpen: { value: 0 }, uTime: { value: 0 } };
    this.uniformsToTick.push(eyeU);
    const eyeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: eyeU,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uOpen, uTime;
        void main(){
          vec2 q = (vUv - 0.5) * vec2(2.0, 2.0);
          float h = max(0.001, uOpen) * 0.55;
          // миндалевидная щель: верх/низ — дуги
          float lid = h * (1.0 - q.x*q.x);
          float inEye = smoothstep(lid + 0.02, lid - 0.02, abs(q.y));
          float r = length(q * vec2(1.0, 1.6));
          vec3 iris = mix(vec3(1.0, 0.85, 0.4), vec3(1.0, 0.35, 0.05), smoothstep(0.0, 0.55, r));
          iris *= 0.8 + 0.2 * sin(atan(q.y, q.x) * 30.0 + uTime);
          float pupil = smoothstep(0.05, 0.09, abs(q.x) * (1.2 - abs(q.y)));
          vec3 col = iris * mix(0.03, 1.0, pupil) * inEye * 1.25;
          float glow = exp(-r * 3.0) * 0.45 * uOpen;
          col += vec3(1.0, 0.5, 0.12) * glow * (1.0 - inEye);
          float a = clamp(max(inEye, glow), 0.0, 1.0) * step(0.001, uOpen);
          gl_FragColor = vec4(col, a);
        }`,
    });
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), eyeMat);
    eye.add(lens);
    eye.position.set(-23, 30, 23);
    eye.lookAt(-90, 30, 90);
    eye.translateZ(2.5);
    eye.userData.u = eyeU;
    eye.visible = false;
    g.add(eye);
    this.treeBark = barkMat.uniforms;
    this.treeEye = eye;
    g.position.copy(WORLD.tree);
    this.group.add(g);
    this.tree = g;
  }

  // Светящиеся частицы в толще воды. Живут в кубе вокруг камеры.
  buildParticles() {
    const count = Math.floor(2400 * this.q.particles);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const info = new Float32Array(count * 2);
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      pos.set([rng.float(0, 1), rng.float(0, 1), rng.float(0, 1)], i * 3);
      info.set([rng.float(0.5, 2.2), rng.float(0, 6.28)], i * 2);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(90, 16, 90) },
        uScale: { value: innerHeight * 0.5 }, uWarm: { value: 1 }, uRift: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aInfo; uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform float uScale;
        varying float vA; varying float vPh;
        void main(){
          vec3 p = position * uBox;
          p += vec3(sin(uTime*0.1 + aInfo.y)*3.0, uTime*0.25*aInfo.x, cos(uTime*0.08 + aInfo.y)*3.0);
          vec3 rel = mod(p - uCenter + uBox*0.5, uBox) - uBox*0.5;
          vec3 wp = uCenter + rel;
          wp.y = -8.0 + mod(p.y, uBox.y);
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          float edgeFade = 1.0 - smoothstep(0.35, 0.5, max(abs(rel.x)/uBox.x, abs(rel.z)/uBox.z));
          vA = edgeFade * (0.5 + 0.5*sin(uTime*1.5 + aInfo.y*5.0));
          vPh = aInfo.y;
          gl_PointSize = aInfo.x * uScale / -mv.z * 0.6;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vPh; uniform float uWarm; uniform float uRift;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(d)) * vA;
          vec3 cool = vec3(0.6, 0.95, 1.0);
          vec3 warm = vec3(1.0, 0.85, 0.5);
          vec3 vio  = vec3(0.75, 0.45, 1.0);
          vec3 c = mix(cool, warm, uWarm * step(0.5, fract(vPh*3.7)));
          c = mix(c, vio, uRift);
          gl_FragColor = vec4(c * a * 0.8, a);
        }
      `,
    });
    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    this.group.add(this.particles);
    this.uniformsToTick.push(mat.uniforms);
  }

  // Лучи света сверху, медленно колышутся.
  buildRays() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 1 } },
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;} `,
      fragmentShader: `
        varying vec2 vUv; varying vec3 vW; uniform float uTime; uniform float uStrength;
        void main(){
          float x = vUv.x;
          float bands = 0.5 + 0.5*sin(x*18.0 + uTime*0.35 + vW.x*0.05) * sin(x*7.0 - uTime*0.22);
          float a = pow(sin(x*3.14159), 2.0) * smoothstep(0.0, 0.5, vUv.y) * bands * 0.07 * uStrength;
          gl_FragColor = vec4(vec3(0.75,0.95,1.0)*a, a);
        }`,
    });
    this.rays = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 40, 1, 1), mat);
      m.position.set((i - 3) * 9 + this.rng.float(-3, 3), 6, this.rng.float(-14, 6));
      m.rotation.set(0.0, this.rng.float(-0.5, 0.5), 0.32);
      this.rays.add(m);
    }
    this.uniformsToTick.push(mat.uniforms);
    this.rayMat = mat;
    this.group.add(this.rays);
  }

  // глаз Древа: 0 — закрыт, 1 — открыт
  setEye(k) {
    this.treeEye.visible = k > 0.001;
    this.treeEye.userData.u.uOpen.value = k;
    this.treeBark.uEye.value = k;
  }

  update(dt, focus) {
    this.time += dt;
    const t = this.time;
    for (const u of this.uniformsToTick) if (u.uTime) u.uTime.value = t;
    this.sourceCore.scale.setScalar(1 + Math.sin(t * 1.3) * 0.06);
    // mood: 0 — обычный день, 1 — предрассветная тьма (кат-сцены)
    const mood = this.mood ?? 0;
    DIM.value = 1 - mood * 0.8;
    this.hemi.intensity = 1.1 * (1 - mood * 0.7); this.sun.intensity = 2.0 * (1 - mood * 0.8);
    this.sourceLight.intensity = (260 + Math.sin(t * 1.3) * 30) * (1 - mood * 0.85);

    // туман и фон меняются по зоне, где находится камера/игрок
    const r = Math.hypot(focus.x, focus.z);
    const target = new THREE.Color();
    const kGold = 1 - smooth(20, 45, r);
    const kEdge = smooth(80, 130, r);
    target.copy(FOG.meadow).lerp(FOG.golden, kGold).lerp(FOG.edge, kEdge);
    const riftK = smooth(-90, -135, focus.z) * (1 - smooth(40, 80, Math.abs(focus.x)));
    target.lerp(FOG.rift, riftK * 0.8);
    this.fogColor.lerp(target, 1 - Math.exp(-dt * 1.5));
    this.scene.fog.color.copy(this.fogColor).lerp(FOG_DARK, mood * 0.92);
    this.scene.background.copy(this.scene.fog.color);
    this.scene.fog.density = this.fogOverride ?? (0.019 + kEdge * 0.008 + riftK * 0.006);

    const pu = this.particles.material.uniforms;
    pu.uCenter.value.set(focus.x, 0, focus.z);
    pu.uWarm.value = 1 - smooth(25, 60, r);
    pu.uRift.value = riftK;

    if (this.rays) {
      this.rays.position.set(Math.round(focus.x / 9) * 9, 0, Math.round(focus.z / 9) * 9);
      this.rayMat.uniforms.uStrength.value = 1 - kEdge * 0.7 - riftK * 0.6;
    }
  }

  resize() {
    this.particles.material.uniforms.uScale.value = innerHeight * 0.5;
  }
}
