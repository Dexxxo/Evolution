import * as THREE from 'three';
import { NOISE3 } from '../render/glsl.js';
import { Rng } from '../core/random.js';

// Чертог Корней: зал внутри корней Древа. Сюда клетка попадает после каждой смерти.
// Здесь Странник зачитывает сводку жизни и предлагает выбрать наследницу.

function barkMaterial(base = '#2a1c12') {
  const mat = new THREE.MeshStandardMaterial({ color: base, roughness: 0.92, metalness: 0 });
  const u = { uTime: { value: 0 }, uVein: { value: 1 } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uTime; uniform float uVein;\n' + NOISE3)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float bark = snoise(vec3(vWp.x*2.5, vWp.y*0.6, vWp.z*2.5));
        diffuseColor.rgb *= 0.75 + 0.35*bark;
        float vein = smoothstep(0.016, 0.0, abs(snoise(vWp*0.7 + vec3(0.0, uTime*0.03, 0.0))));
        totalEmissiveRadiance += vec3(1.0, 0.58, 0.2) * vein * (0.22 + 0.12*sin(uTime*0.8 + vWp.y*0.7)) * uVein;`);
  };
  mat.userData.u = u;
  return mat;
}

export class Hall {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b0604');
    this.scene.fog = new THREE.FogExp2('#0b0604', 0.055);
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 100);
    this.rng = new Rng(77);
    this.time = 0;
    this.mats = [];
    this.build();
  }

  build() {
    const S = this.scene, rng = this.rng;
    S.add(new THREE.HemisphereLight('#5a3a20', '#0a0503', 0.5));
    this.bookLight = new THREE.PointLight('#ffb35c', 16, 12, 1.6);
    this.bookLight.position.set(0, 2.1, 0.4);
    S.add(this.bookLight);
    const back = new THREE.PointLight('#ff9a4a', 25, 16, 1.6); back.position.set(-3, 4, -4); S.add(back);
    const rim = new THREE.PointLight('#ffd7a0', 20, 12, 1.6); rim.position.set(3, 3.5, -3.5); S.add(rim);
    // холодный контровой свет за Странником — силуэт читается на тёплом фоне
    const cool = new THREE.PointLight('#9fb8ff', 30, 8, 1.4); cool.position.set(0, 4.2, -3.6); S.add(cool);
    const face = new THREE.SpotLight('#ffe2b0', 5, 9, 0.35, 0.6, 1.2); face.position.set(0, 1.8, 2.5); face.target.position.set(0, 3.2, -1.6); S.add(face, face.target);

    const bark = barkMaterial();
    this.mats.push(bark);

    // пол: тёмное дерево с кольцами
    const floorMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
      vertexShader: `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `varying vec3 vW; uniform float uTime;\n#include <fog_pars_fragment>\n${NOISE3}
        void main(){ float r = length(vW.xz); float n = snoise(vec3(vW.xz*0.8, 0.0));
          float rings = 0.5 + 0.5*sin(r*9.0 + n*2.5);
          vec3 c = mix(vec3(0.05,0.03,0.02), vec3(0.12,0.075,0.045), rings);
          float glowRing = smoothstep(0.06, 0.0, abs(r - 2.6 - sin(uTime*0.3)*0.05)) * 0.6 + smoothstep(0.04, 0.0, abs(r - 4.4)) * 0.35;
          c += vec3(1.0,0.6,0.25) * glowRing * (0.6 + 0.4*sin(uTime*0.7 + atan(vW.z, vW.x)*3.0));
          c += vec3(1.0,0.55,0.2) * exp(-r*0.9) * 0.35;
          gl_FragColor = vec4(c, 1.0);\n#include <fog_fragment>\n}`,
    });
    this.mats.push({ userData: { u: floorMat.uniforms } });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 96), floorMat);
    floor.rotation.x = -Math.PI / 2;
    S.add(floor);

    // корни по стенам: от пола к своду, с витками
    const R = 7.2;
    for (let i = 0; i < 46; i++) {
      const a0 = (i / 46) * Math.PI * 2 + rng.float(-0.06, 0.06);
      const pts = [];
      const twist = rng.float(-0.7, 0.7);
      const r0 = R + rng.float(-0.4, 0.8);
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const a = a0 + twist * t + Math.sin(t * 5 + i) * 0.05;
        const rr = r0 - Math.sin(t * Math.PI) * rng.float(0.2, 0.9) - t * t * 2.6;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, -0.3 + t * 11, Math.sin(a) * rr));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, rng.float(0.12, 0.42), 10);
      S.add(new THREE.Mesh(tube, bark));
    }
    // корни-полки и книги на них
    const books = [];
    for (let row = 0; row < 4; row++) {
      const y = 1.0 + row * 1.55;
      const pts = [];
      const start = rng.float(0, Math.PI * 2);
      for (let k = 0; k <= 24; k++) {
        const a = start + (k / 24) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * (R - 0.55), y + Math.sin(a * 3 + row) * 0.18, Math.sin(a) * (R - 0.55)));
      }
      S.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, 0.16, 8, true), bark));
      for (let k = 0; k < 64; k++) {
        const a = start + (k / 64) * Math.PI * 2 + rng.float(-0.02, 0.02);
        if (rng.chance(0.18)) continue;
        books.push({ a, y: y + 0.32 + Math.sin(a * 3 + row) * 0.18, h: rng.float(0.42, 0.7), w: rng.float(0.08, 0.16), bright: rng.chance(0.12) });
      }
    }
    const bookGeo = new THREE.BoxGeometry(1, 1, 1);
    const bookMat = new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1 });
    bookMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * 0.5;'); };
    const bm = new THREE.InstancedMesh(bookGeo, bookMat, books.length);
    const d = new THREE.Object3D(), c = new THREE.Color();
    books.forEach((b, i) => {
      d.position.set(Math.cos(b.a) * (R - 0.62), b.y, Math.sin(b.a) * (R - 0.62));
      d.rotation.set(0, -b.a, rng.float(-0.12, 0.12));
      d.scale.set(0.34, b.h, b.w);
      d.updateMatrix();
      bm.setMatrixAt(i, d.matrix);
      c.setHSL(rng.float(0.04, 0.11), rng.float(0.5, 0.8), b.bright ? 0.6 : rng.float(0.16, 0.32));
      bm.setColorAt(i, c);
    });
    S.add(bm);

    // стол из сплетённых корней
    const table = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const a0 = (i / 7) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const a = a0 + t * 1.4;
        const rr = 1.5 - Math.sin(t * Math.PI) * 1.0;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, t * 1.45, Math.sin(a) * rr));
      }
      table.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.17, 8), bark));
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.1, 0.16, 40), bark);
    top.position.y = 1.5;
    table.add(top);
    S.add(table);

    // раскрытая книга рода
    const book = new THREE.Group();
    const pageGeo = new THREE.PlaneGeometry(0.62, 0.86, 12, 1);
    const pp = pageGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i) + 0.31; pp.setZ(i, Math.sin((x / 0.62) * Math.PI) * 0.05 + x * 0.06); pp.setX(i, x); }
    pageGeo.computeVertexNormals();
    const pageMat = new THREE.MeshStandardMaterial({ color: '#f3dfb0', roughness: 0.8, emissive: new THREE.Color('#ffcf80'), emissiveIntensity: 0.12, side: THREE.DoubleSide });
    this.pageMat = pageMat;
    const left = new THREE.Mesh(pageGeo, pageMat); left.rotation.set(-Math.PI / 2, 0, Math.PI); left.position.y = 0.02;
    const right = new THREE.Mesh(pageGeo, pageMat); right.rotation.set(-Math.PI / 2, 0, 0); right.position.y = 0.02;
    const cover = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 0.94), new THREE.MeshStandardMaterial({ color: '#3b220f', roughness: 0.6 }));
    book.add(cover, left, right);
    book.position.set(0, 1.62, 0.15);
    book.rotation.y = 0;
    S.add(book);
    this.book = book;
    // свечение над книгой
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ float r = length(vUv-0.5)*2.0; float a = exp(-r*4.0)*0.16*(0.85+0.15*sin(uTime*1.7)); gl_FragColor = vec4(vec3(1.0,0.75,0.4)*a, a); }',
    }));
    glow.position.set(0, 1.85, 0.15);
    S.add(glow);
    this.mats.push({ userData: { u: glow.material.uniforms } });

    // Странник
    this.strannik = this.buildStrannik();
    this.strannik.position.set(0, 0, -1.9);
    S.add(this.strannik);

    // пыль в свете
    const n = 500;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([rng.float(-6, 6), rng.float(0, 8), rng.float(-6, 6)], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: innerHeight * 0.5 } },
      vertexShader: 'uniform float uTime; uniform float uScale; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y + uTime*0.12 + sin(p.x*3.0)*0.2, 8.0); p.x += sin(uTime*0.3 + p.z)*0.3; vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; vA = smoothstep(7.0,1.0,length(p.xz))*0.8; gl_PointSize = 0.06*uScale/-mv.z; }',
      fragmentShader: 'varying float vA; void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5))*vA; gl_FragColor = vec4(vec3(1.0,0.8,0.5)*a, a); }',
    }));
    this.mats.push({ userData: { u: this.dust.material.uniforms } });
    S.add(this.dust);

  }

  buildStrannik() {
    const g = new THREE.Group();
    // плащ: широкий книзу, складки — шумом
    const prof = [];
    const H = 3.3;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const r = 0.95 - t * 0.62 + Math.pow(1 - t, 3) * 0.35 + (t > 0.8 ? -(t - 0.8) * 0.8 : 0);
      prof.push(new THREE.Vector2(Math.max(0.02, r), t * H));
    }
    const robeGeo = new THREE.LatheGeometry(prof, 72);
    const rp = robeGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
      const a = Math.atan2(z, x);
      const fold = Math.sin(a * 9 + y * 0.4) * 0.05 * (1 - y / H) + Math.sin(a * 23) * 0.012;
      const k = 1 + fold / Math.max(0.2, Math.hypot(x, z));
      rp.setXYZ(i, x * k, y, z * k);
    }
    robeGeo.computeVertexNormals();
    const cloth = barkMaterial('#4a4640');
    cloth.roughness = 0.97;
    cloth.side = THREE.DoubleSide;
    cloth.userData.u.uVein.value = 0.25;
    this.mats.push(cloth);
    const robe = new THREE.Mesh(robeGeo, cloth);
    g.add(robe);
    // капюшон
    // капюшон открыт спереди, внутри — темнота и маска
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.44, 48, 28, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.72), cloth);
    hood.scale.set(1, 1.22, 1.08);
    hood.position.set(0, H - 0.05, 0);
    g.add(hood);
    // тьма под капюшоном и зеркальная маска
    const dark = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), new THREE.MeshBasicMaterial({ color: '#000000' }));
    dark.position.set(0, H - 0.1, -0.04);
    g.add(dark);
    this.mask = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 48, 32),
      new THREE.MeshPhysicalMaterial({ color: '#d9dee0', metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 })
    );
    this.mask.scale.set(0.82, 1.05, 0.42);
    this.mask.position.set(0, H - 0.12, 0.2);
    g.add(this.mask);
    // руки-ветви, сложенные над книгой
    for (const sx of [-1, 1]) {
      const pts = [new THREE.Vector3(sx * 0.42, H - 0.7, 0.05), new THREE.Vector3(sx * 0.55, H - 1.25, 0.55), new THREE.Vector3(sx * 0.32, H - 1.55, 1.05), new THREE.Vector3(sx * 0.18, H - 1.62, 1.3)];
      const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.09, 8), cloth);
      g.add(arm);
      for (let f = 0; f < 3; f++) {
        const fp = [pts[3].clone(), pts[3].clone().add(new THREE.Vector3(sx * (0.02 + f * 0.05), -0.06, 0.22 + f * 0.03))];
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fp), 4, 0.022, 5), new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: 0.9 })));
      }
    }
    return g;
  }

  // зеркальной маске нужно окружение — снимаем его с самого зала один раз
  prepareEnv(gl) {
    if (this.envReady) return;
    const pm = new THREE.PMREMGenerator(gl);
    this.mask.visible = false;
    const env = pm.fromScene(this.scene, 0.02, 0.1, 30).texture;
    this.mask.visible = true;
    this.mask.material.envMap = env;
    this.mask.material.needsUpdate = true;
    pm.dispose();
    this.envReady = true;
  }

  enter() {
    this.t = 0;
    this.resize();
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.dust.material.uniforms.uScale.value = innerHeight * 0.5;
  }

  // камера медленно приближается к книге и Страннику
  update(dt) {
    this.time += dt;
    this.t += dt;
    for (const m of this.mats) if (m.userData.u.uTime) m.userData.u.uTime.value = this.time;
    const k = 1 - Math.exp(-this.t * 0.45);
    const short = innerHeight < 520;
    const from = new THREE.Vector3(0, 5.2, 10.5);
    const to = new THREE.Vector3(-0.9, short ? 3.4 : 3.5, short ? 5.4 : 5.8);
    this.camera.position.lerpVectors(from, to, k);
    this.camera.position.x += Math.sin(this.time * 0.2) * 0.15;
    this.camera.lookAt(0.9, 2.45 + (1 - k) * 0.3, -1.2);
    // Странник едва заметно дышит и склоняет голову к книге
    this.strannik.rotation.z = Math.sin(this.time * 0.6) * 0.008;
    this.strannik.position.y = Math.sin(this.time * 0.9) * 0.015;
    this.mask.rotation.x = 0.15 + Math.sin(this.time * 0.4) * 0.04;
    this.bookLight.intensity = 15 + Math.sin(this.time * 1.7) * 2;
  }
}
