import * as THREE from 'three';
import { CellBody, PALETTES } from '../creatures/cellBody.js';
import { WORLD } from '../world/cradle.js';

// Кат-сцены на движке игры: К-01 «Шесть искр» и К-02b «Глаза во тьме».
// Каждая сцена — набор шагов по времени; пропуск переводит мир в конечное состояние.

const SPARK_COLORS = ['#ffd27a', '#ff6a4a', '#eef4ff', '#6fb0ff', '#6fe08a', '#b070ff'];

// искра: яркое ядро и мягкий ореол
function sparkMesh(color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3.2) }));
  const u = { uColor: { value: new THREE.Color(color) }, uPulse: { value: 1 } };
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uPulse; void main(){ vec2 d = vUv-0.5; float r = length(d)*2.0; float ang = atan(d.y,d.x); float rays = pow(abs(cos(ang*2.0)), 40.0)*exp(-r*2.5)*0.6; float a = (exp(-r*5.0)*1.1 + exp(-r*1.6)*0.18 + rays) * uPulse; gl_FragColor = vec4(mix(uColor, vec3(1.0), exp(-r*9.0))*a, a); }',
  }));
  m.add(halo);
  m.userData.u = u;
  return m;
}

// светящийся след за искрой
class Trail {
  constructor(color, n = 56) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    const age = new Float32Array(n);
    for (let i = 0; i < n; i++) age[i] = i / (n - 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(age, 1));
    this.u = { uColor: { value: new THREE.Color(color) }, uScale: { value: innerHeight * 0.5 }, uA: { value: 1 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute float aAge; uniform float uScale; varying float vAge; void main(){ vAge = aAge; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = (1.0-aAge) * 0.55 * uScale / -mv.z; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uA; varying float vAge; void main(){ float r = length(gl_PointCoord-0.5)*2.0; float a = exp(-r*r*3.0) * pow(1.0-vAge, 1.6) * uA; gl_FragColor = vec4(mix(uColor, vec3(1.0), (1.0-vAge)*0.4)*a, a); }',
    }));
    this.points.frustumCulled = false;
    this.inited = false;
  }
  push(p) {
    const a = this.pos;
    if (!this.inited) { for (let i = 0; i < this.n; i++) a.set([p.x, p.y, p.z], i * 3); this.inited = true; }
    a.copyWithin(3, 0, (this.n - 1) * 3);
    a[0] = p.x; a[1] = p.y; a[2] = p.z;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

export class Cutscenes {
  constructor(deps) { Object.assign(this, deps); this.active = null; }

  // общий проигрыватель: steps = [{ t, fn }], update(t, dt) — покадровая анимация
  run(scene) {
    return new Promise((resolve) => {
      this.active = { ...scene, t: 0, done: false, resolve, next: 0 };
      this.cine.begin(() => this.finish(true));
    });
  }

  finish(skipped = false) {
    const a = this.active;
    if (!a || a.done) return;
    a.done = true;
    a.end?.(skipped);
    this.cine.end();
    this.active = null;
    a.resolve(skipped);
  }

  update(dt) {
    const a = this.active;
    if (!a) return;
    a.t += dt;
    while (a.next < a.steps.length && a.steps[a.next].t <= a.t) { a.steps[a.next].fn(); a.next++; }
    a.update?.(a.t, dt);
    if (a.t >= a.length) this.finish(false);
  }

  // ---------------- К-01 «Шесть искр» ----------------
  // Предрассветная Колыбель. Из Источника поднимаются шесть искр, пятеро улетают к своим
  // мерцаниям, золотая остаётся. Короткий кадр: на коре Древа приоткрывается глаз.
  // Искра опускается в крошечную клетку — и начинается жизнь.
  k01(lines) {
    const { scene, camera, player, cradle, effects, audio, renderer } = this;
    const cam = camera.cam;
    const src = new THREE.Vector3(0, WORLD.floorY + 0.5, 0);
    const sparks = SPARK_COLORS.map((c) => {
      const m = sparkMesh(c); m.position.copy(src); m.visible = false; scene.add(m);
      const tr = new Trail(c); tr.points.visible = false; scene.add(tr.points);
      return { m, c, tr };
    });
    const targets = [null, new THREE.Vector3(-70, 2, 40), new THREE.Vector3(-10, 4, 75), new THREE.Vector3(70, 3, 30), new THREE.Vector3(45, 2, -60), new THREE.Vector3(0, -14, -150)];
    // каждая искра летит по своей дуге: сначала вверх по спирали, потом к цели
    const arcs = targets.map((tg, i) => {
      if (!tg) return null;
      const a0 = (i / 5) * Math.PI * 2;
      const mid1 = new THREE.Vector3(Math.cos(a0) * 3, src.y + 8, Math.sin(a0) * 3);
      const mid2 = new THREE.Vector3(Math.cos(a0 + 1.2) * 9 + tg.x * 0.25, src.y + 13, Math.sin(a0 + 1.2) * 9 + tg.z * 0.25);
      return new THREE.CatmullRomCurve3([src.clone().add(new THREE.Vector3((i - 3) * 0.5, 4, 0)), mid1, mid2, tg]);
    });
    const startPos = player.pos.clone();
    camera.free = true;
    player.body.object.visible = false;
    const look = new THREE.Vector3();
    const gold = sparks[0];
    const eyeW = new THREE.Vector3();
    cradle.treeEye.getWorldPosition(eyeW);
    const eyeCam = eyeW.clone().add(new THREE.Vector3(-1, 0.12, 1).normalize().multiplyScalar(52));
    let phase = 'descend';
    const exposure = renderer.gl.toneMappingExposure;
    cradle.mood = 1;
    const setMood = (m) => { cradle.mood = m; renderer.gl.toneMappingExposure = exposure * (1 - m * 0.45); };
    setMood(1);
    const end = () => {
      sparks.forEach((s) => { scene.remove(s.m); scene.remove(s.tr.points); });
      cradle.setEye(0);
      cradle.fogOverride = null;
      setMood(0); cradle.mood = null;
      player.body.object.visible = true;
      camera.free = false;
      camera.snap(player.pos);
    };
    return this.run({
      length: 25,
      end,
      steps: [
        { t: 3.4, fn: () => { sparks.forEach((s) => { s.m.visible = true; s.tr.points.visible = true; }); audio.bell(660, 0.06); effects.ring(src, '#ffd27a', 50, 8, 0.6); effects.burst(src, '#fff0c8', 40, 4, 0.5, 1.6); } },
        { t: 5.0, fn: () => [523, 659, 784, 880, 1046].forEach((f, i) => setTimeout(() => audio.bell(f, 0.03), i * 380)) },
        { t: 10.0, fn: () => { this.cine.say(lines.k01[0]); phase = 'gold'; } },
        { t: 14.5, fn: () => this.cine.say(lines.k01[1]) },
        { t: 17.5, fn: () => { phase = 'eye'; this.cine.say(null); audio.tone(55, 2.5, 'sawtooth', 0.045, 0.8); } },
        { t: 20.0, fn: () => { phase = 'enter'; } },
        { t: 22.2, fn: () => { player.body.object.visible = true; player.body.mu.uPulse.value = 1; effects.ring(player.pos, '#ffd88a', 46, 6, 0.55); effects.burst(player.pos, '#fff0c8', 30, 3, 0.4, 1.4); audio.mutate(); } },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        sparks.forEach((s, i) => { s.m.userData.u.uPulse.value = 0.85 + Math.sin(t * 5 + i * 1.3) * 0.15; });
        if (phase === 'descend' || phase === 'gold') {
          // рассвет: чем выше поднимаются искры, тем светлее Колыбель
          setMood(1 - sm(k(3.4, 14)) * 0.55);
          // камера опускается из тёмной толщи к Источнику
          const d = sm(k(0, 7));
          cam.position.set(Math.sin(t * 0.06) * 5, 20 - d * 16, 30 - d * 16);
          look.set(0, WORLD.floorY + 1 + d * 4, 0);
          const rise = sm(k(3.4, 6.5));
          const fly = sm(k(6, 15));
          sparks.forEach((s, i) => {
            if (!s.m.visible) return;
            if (i === 0) {
              s.m.position.set(Math.sin(t * 1.7) * 0.9 * fly, src.y + rise * 5 + Math.sin(t * 2) * 0.35, Math.cos(t * 1.3) * 0.9 * fly);
            } else if (fly <= 0) {
              s.m.position.set((i - 3) * 0.5 * rise, src.y + rise * 4, Math.sin(t * 3 + i) * 0.3 * rise);
            } else {
              arcs[i].getPoint(fly, s.m.position);
            }
            s.tr.push(s.m.position);
            if (i > 0 && fly > 0.05 && fly < 0.98 && Math.random() < 0.35) effects.burst(s.m.position, s.c, 1, 0.5, 0.35, 0.8);
          });
          if (phase === 'gold') {
            // золотая искра никуда не тянется — камера подходит к ней
            const g = sm(k(10, 13.5));
            const gp = gold.m.position;
            cam.position.lerp(new THREE.Vector3(gp.x + 2.2 + Math.sin(t * 0.3), gp.y + 1.4, gp.z + 5.5), g);
            look.lerp(gp, g);
          }
        } else if (phase === 'eye') {
          // короткий кадр: на коре затопленного Древа приоткрывается янтарный глаз
          cradle.fogOverride = 0.0045;
          setMood(0.7);
          const push = sm(k(17.5, 20));
          cam.position.lerpVectors(eyeCam, eyeW.clone().lerp(eyeCam, 0.72), push);
          look.copy(eyeW);
          const open = sm(k(17.9, 18.6)) * (1 - sm(k(19.2, 19.8)));
          cradle.setEye(open);
          camera.shake = open * 0.3;
        } else if (phase === 'enter') {
          cradle.setEye(0);
          cradle.fogOverride = null;
          camera.shake = 0;
          setMood(0.45 * (1 - sm(k(20, 24.5))));
          // искра опускается в крошечную клетку
          const e = sm(k(20, 22.2));
          gold.m.position.lerpVectors(new THREE.Vector3(startPos.x, 6, startPos.z - 2), startPos, e);
          gold.m.scale.setScalar(1 - e * 0.6);
          gold.tr.push(gold.m.position);
          cam.position.set(startPos.x + 2, 3.5 + (1 - e) * 4, startPos.z + 6);
          look.copy(gold.m.position);
          if (t > 22.2) { gold.m.visible = false; gold.tr.points.visible = false; }
          const back = sm(k(22.5, 25));
          if (back > 0) {
            const off = new THREE.Vector3(0, Math.sin(camera.pitch), Math.cos(camera.pitch)).multiplyScalar(camera.baseDist * camera.zoom);
            cam.position.lerp(startPos.clone().add(off), back);
            look.lerp(startPos, back);
          }
        }
        cam.lookAt(look);
      },
    });
  }

  // ---------------- К-02b «Глаза во тьме» ----------------
  k02b(lines) {
    const { scene, camera, player, effects, audio, cradle, renderer } = this;
    const cam = camera.cam;
    camera.free = true;
    const exposure = renderer.gl.toneMappingExposure;
    const setMood = (m) => { cradle.mood = m; renderer.gl.toneMappingExposure = exposure * (1 - m * 0.4); };
    const from = cam.position.clone();
    const p0 = player.pos.clone();
    const look = new THREE.Vector3().copy(p0);
    // маленькая зелёная клетка у края Разлома
    const victim = new CellBody(PALETTES.tzarra, 4, { detail: 4 });
    victim.setMutations(['cilia']);
    victim.setScale(0.6);
    victim.object.position.set(4, 0, -117);
    scene.add(victim.object);
    // тёмные кристаллы, которые прорастают на ней
    const shards = new THREE.Group();
    const shardMat = new THREE.MeshPhysicalMaterial({ color: '#2a0f40', emissive: new THREE.Color('#6a2aff'), emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.2, clearcoat: 1 });
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.6, 5), shardMat);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize();
      c.position.copy(dir).multiplyScalar(0.55);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      c.scale.setScalar(0.001);
      shards.add(c);
    }
    victim.object.add(shards);
    // Морг
    const morg = new CellBody(PALETTES.morg, 9, { detail: 4 });
    morg.setMutations(['spikes', 'dense']);
    morg.mu.uRim.value.set('#5a2a8a');
    morg.mu.uInner.value.set('#0c0614');
    morg.setScale(0.95);
    morg.object.position.set(-4, -1.5, -132);
    morg.object.rotation.y = 0.3;
    const eyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const e = sparkMesh('#b070ff');
      e.scale.setScalar(0.32);
      e.position.set(sx * 0.3, 0.3, 0.9);
      e.rotation.z = sx * -0.35;
      e.userData.u.uPulse.value = 0;
      e.material.transparent = true; e.material.opacity = 0;
      eyes.add(e);
    }
    // тёмные кристаллы — лиловый отсвет
    const glow = sparkMesh('#7a3aff');
    glow.material.visible = false;
    glow.scale.setScalar(1.6);
    glow.userData.u.uPulse.value = 0;
    victim.object.add(glow);
    morg.object.add(eyes);
    scene.add(morg.object);
    let frozen = 0;
    const end = () => {
      scene.remove(victim.object); victim.dispose();
      scene.remove(morg.object); morg.dispose();
      setMood(0); cradle.mood = null;
      camera.free = false;
      camera.snap(player.pos);
    };
    return this.run({
      length: 26,
      end,
      steps: [
        { t: 0.5, fn: () => this.cine.say(lines.k02b[0]) },
        { t: 6, fn: () => this.cine.say(lines.k02b[1]) },
        { t: 11, fn: () => { this.cine.say(null); audio.whisper(4); } },
        { t: 12.5, fn: () => { frozen = 0.001; effects.burst(victim.object.position, '#7a3aff', 24, 1.5, 0.35, 1.5); } },
        { t: 16, fn: () => audio.whisper(5) },
        { t: 21, fn: () => audio.tone(48, 3, 'sawtooth', 0.05, 0.7) },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        // ночь сгущается, пока камера летит к Разлому
        setMood(sm(k(3, 11)) * 0.75);
        // камера: над игроком → к Разлому → к застывающей клетке → к Моргу → к его глазам
        const up = sm(k(0, 5));
        cam.position.lerpVectors(from, new THREE.Vector3(p0.x, 34, p0.z + 14), up);
        look.copy(p0);
        const go = sm(k(5.5, 11));
        if (go > 0) {
          cam.position.lerp(new THREE.Vector3(2, 8, -105), go);
          look.lerp(new THREE.Vector3(3, -1, -118), go);
        }
        const near = sm(k(11.5, 14));
        if (near > 0) {
          cam.position.lerp(new THREE.Vector3(8.5, 3.2, -110.5), near);
          look.lerp(victim.object.position, near);
        }
        // клетка застывает в тёмном кристалле
        victim.update(dt * (1 - Math.min(1, frozen)), new THREE.Vector3(Math.sin(t) * 0.6, 0, 0.3), frozen ? 0 : 0.3);
        if (frozen) {
          frozen = Math.min(1, frozen + dt * 0.5);
          victim.mu.uAge.value = frozen;
          victim.mu.uInner.value.lerp(new THREE.Color('#1a0828'), dt * 0.8);
          shards.children.forEach((c, i) => c.scale.setScalar(Math.max(0.001, Math.min(1, frozen * 1.6 - i * 0.04))));
          glow.userData.u.uPulse.value = Math.sin(frozen * Math.PI) * 0.9 + frozen * 0.25;
        } else victim.object.position.x = 4 + Math.sin(t * 0.8) * 0.6;
        // из тьмы проступает чёрная клетка и смотрит прямо в камеру
        const rise = sm(k(14, 19));
        morg.object.position.set(-4, -1.5 + rise * 1.5, -132 + rise * 8);
        const mp = morg.object.position;
        const toMorg = sm(k(15, 19.5));
        if (toMorg > 0) {
          cam.position.lerp(new THREE.Vector3(mp.x + 1.2, mp.y + 1.3, mp.z + 7), toMorg);
          look.lerp(mp, toMorg);
        }
        const push = sm(k(19.5, 25.5));
        if (push > 0) cam.position.lerp(new THREE.Vector3(mp.x + 0.25, mp.y + 0.55, mp.z + 3.3), push);
        morg.object.lookAt(cam.position.x, mp.y, cam.position.z);
        morg.update(dt, new THREE.Vector3(0, 0, 0.4), 0.15);
        const eo = sm(k(18, 19.5));
        eyes.children.forEach((e) => { e.material.opacity = eo; e.userData.u.uPulse.value = eo * (0.9 + Math.sin(t * 2.5) * 0.1); e.scale.set(0.34, 0.32 * (0.12 + 0.28 * eo), 0.32); });
        cam.lookAt(look);
      },
    });
  }

  // ---------------- К-03 «Чёрная клетка» ----------------
  // Край Разлома. Изумрудная клетка пасётся у трещины, из тьмы поднимается глава Дома Морга,
  // касается её — та застывает. Морг говорит с игроком. Из глубины поднимается огромная тень.
  k03(L, morgName = 'Морг') {
    const { scene, camera, player, effects, audio, cradle, renderer } = this;
    const cam = camera.cam;
    camera.free = true;
    const exposure = renderer.gl.toneMappingExposure;
    const setMood = (m) => { cradle.mood = m; renderer.gl.toneMappingExposure = exposure * (1 - m * 0.4); };
    const p0 = player.pos.clone();
    const from = cam.position.clone();
    const fwd = new THREE.Vector3(0, 0, -1);
    const side = new THREE.Vector3(1, 0, 0);
    const at = (f, s, y = 0) => p0.clone().addScaledVector(fwd, f).addScaledVector(side, s).setY(y);
    // жертва
    const victim = new CellBody(PALETTES.tzarra, 7, { detail: 4 });
    victim.setMutations(['cilia', 'chloroplasts']);
    victim.setScale(0.62);
    const vPos = at(7, 2.5);
    victim.object.position.copy(vPos);
    scene.add(victim.object);
    const shards = new THREE.Group();
    const shardMat = new THREE.MeshPhysicalMaterial({ color: '#2a0f40', emissive: new THREE.Color('#6a2aff'), emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.2, clearcoat: 1 });
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.62, 5), shardMat);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7 - 0.1, Math.random() - 0.5).normalize();
      c.position.copy(dir).multiplyScalar(0.58);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      c.scale.setScalar(0.001);
      shards.add(c);
    }
    victim.object.add(shards);
    // Морг
    const morg = new CellBody(PALETTES.morg, 11, { detail: 4 });
    morg.setMutations(['spikes', 'dense', 'dense']);
    morg.setScale(1.1);
    morg.mu.uRim.value.set('#5a2a8a');
    morg.mu.uInner.value.set('#0c0614');
    const eyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const e = sparkMesh('#b070ff');
      e.position.set(sx * 0.3, 0.3, 0.9);
      e.rotation.z = sx * -0.35;
      e.scale.set(0.34, 0.12, 0.32);
      e.userData.u.uPulse.value = 0.9;
      eyes.add(e);
    }
    morg.object.add(eyes);
    const mStart = at(17, -3, -3.5);
    morg.object.position.copy(mStart);
    scene.add(morg.object);
    // тень из глубины: огромная тёмная клетка с двумя тусклыми глазами
    const giant = new CellBody(PALETTES.morg, 21, { detail: 5 });
    giant.setMutations(['dense', 'dense', 'dense', 'jaw']);
    giant.setScale(15);
    giant.mu.uRim.value.set('#8a4ad0');
    giant.mu.uInner.value.set('#050208');
    const gEyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const e = sparkMesh('#ff6a3a');
      e.position.set(sx * 0.32, 0.25, 0.92);
      e.scale.set(0.45, 0.16, 0.4);
      e.userData.u.uPulse.value = 0;
      gEyes.add(e);
    }
    giant.object.add(gEyes);
    const gPos = at(36, -6, -50);
    giant.object.position.copy(gPos);
    giant.object.lookAt(p0.x, -10, p0.z);
    scene.add(giant.object);
    let frozen = 0;
    const end = () => {
      for (const b of [victim, morg, giant]) { scene.remove(b.object); b.dispose(); }
      setMood(0); cradle.mood = null; cradle.fogOverride = null;
      camera.free = false;
      camera.snap(player.pos);
    };
    const look = new THREE.Vector3();
    return this.run({
      length: 30,
      end,
      steps: [
        { t: 4.5, fn: () => audio.whisper(3) },
        { t: 7.5, fn: () => { frozen = 0.001; audio.tone(70, 1.5, 'sawtooth', 0.04, 0.7); effects.burst(vPos, '#7a3aff', 30, 1.8, 0.4, 1.6); } },
        { t: 11, fn: () => this.cine.say(L.morg1, morgName) },
        { t: 15.5, fn: () => this.cine.say(L.morg2, morgName) },
        { t: 19.5, fn: () => { this.cine.say(null); audio.tone(38, 6, 'sawtooth', 0.07, 0.6); } },
        { t: 25.5, fn: () => this.cine.say(L.voice, 'Голос') },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        setMood(0.55 + sm(k(18, 24)) * 0.3);
        // клетка пасётся, пока не застынет
        victim.update(dt * (1 - Math.min(1, frozen)), new THREE.Vector3(0.2, 0, 0.3), frozen ? 0 : 0.3);
        if (frozen) {
          frozen = Math.min(1, frozen + dt * 0.45);
          victim.mu.uAge.value = frozen * 0.6;
          victim.mu.uInner.value.lerp(new THREE.Color('#1a0828'), dt * 0.8);
          shards.children.forEach((c, i) => c.scale.setScalar(Math.max(0.001, Math.min(1, frozen * 1.6 - i * 0.04))));
        } else victim.object.position.x = vPos.x + Math.sin(t * 0.7) * 0.4;
        // Морг поднимается и подплывает
        const up = sm(k(1.5, 7.2));
        morg.object.position.lerpVectors(mStart, vPos.clone().add(new THREE.Vector3(-1.4, 0, -0.8)), up);
        const toward = t < 9 ? victim.object.position : player.pos;
        morg.object.lookAt(toward.x, morg.object.position.y, toward.z);
        morg.update(dt, new THREE.Vector3(0, 0, 0.4 * (1 - up)), 0.15);
        // гигант
        const rise = sm(k(19, 24)) * (1 - sm(k(26, 30)));
        giant.object.position.set(gPos.x, -55 + rise * 45, gPos.z);
        cradle.fogOverride = t > 18.5 && t < 29 ? 0.009 : null;
        giant.update(dt * 0.3, new THREE.Vector3(), 0.05);
        gEyes.children.forEach((e) => (e.userData.u.uPulse.value = sm(k(21.5, 23)) * (1 - sm(k(26.5, 28.5))) * 1.6));
        camera.shake = 0;
        // камера
        const a = sm(k(0, 3));
        cam.position.lerpVectors(from, at(-2.5, 4.5, 4.5), a);
        look.copy(vPos);
        const c2 = sm(k(9, 12));
        if (c2 > 0) { cam.position.lerp(at(5, 1.8, 1.6), c2); look.lerp(morg.object.position.clone().add(new THREE.Vector3(0, 0.3, 0)), c2); }
        const c3 = sm(k(18.5, 22));
        if (c3 > 0) {
          const shake = (Math.sin(t * 37) + Math.sin(t * 23)) * 0.06 * (1 - sm(k(25, 28)));
          cam.position.lerp(at(-6, 0, 7 + shake * 10), c3);
          look.lerp(gPos.clone().setY(-22 + rise * 22), c3);
        }
        cam.lookAt(look);
      },
    });
  }

  // ---------------- К-04 «Пожиратель» ----------------
  k04(L, dev, morgName = 'Морг') {
    const { scene, camera, player, audio, cradle, renderer, effects } = this;
    const cam = camera.cam;
    camera.free = true;
    const exposure = renderer.gl.toneMappingExposure;
    const setMood = (m) => { cradle.mood = m; renderer.gl.toneMappingExposure = exposure * (1 - m * 0.4); };
    const from = cam.position.clone();
    const base = new THREE.Vector3(0, 0, -118);
    dev.pos.set(base.x, -32, base.z);
    dev.heading = 0;
    dev.show(true);
    const morg = new CellBody(PALETTES.morg, 11, { detail: 4 });
    morg.setMutations(['spikes', 'dense', 'dense']);
    morg.setScale(1.1);
    morg.mu.uRim.value.set('#5a2a8a');
    morg.mu.uInner.value.set('#0c0614');
    for (const sx of [-1, 1]) {
      const e = sparkMesh('#b070ff');
      e.position.set(sx * 0.3, 0.3, 0.9); e.rotation.z = sx * -0.35; e.scale.set(0.34, 0.12, 0.32);
      morg.object.add(e);
    }
    const mPos = new THREE.Vector3(11, 0, -101);
    morg.object.position.copy(mPos);
    scene.add(morg.object);
    const look = new THREE.Vector3();
    const end = () => {
      scene.remove(morg.object); morg.dispose();
      dev.show(false); dev.pos.y = -32;
      setMood(0); cradle.mood = null; cradle.fogOverride = null;
      camera.free = false;
      camera.snap(player.pos);
    };
    return this.run({
      length: 24,
      end,
      steps: [
        { t: 0.5, fn: () => this.cine.say(L.voice, '') },
        { t: 3, fn: () => { this.cine.say(null); audio.tone(34, 7, 'sawtooth', 0.08, 0.6); } },
        { t: 13, fn: () => this.cine.say(L.morg, morgName) },
        { t: 20, fn: () => this.cine.say(null) },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        setMood(0.6);
        cradle.fogOverride = 0.006;
        const rise = sm(k(3, 11));
        dev.pos.y = -32 + rise * 32;
        dev.update(dt);
        if (t > 3 && t < 11) camera.shake = 0.4; else camera.shake = 0;
        if (t > 4 && t < 11 && Math.random() < 0.2) effects.burst(dev.pos.clone().add(new THREE.Vector3(this.rand(-8, 8), -2, this.rand(-3, 6))), '#a35cff', 6, 3, 0.4, 1.2);
        morg.object.lookAt(cam.position.x, 0, cam.position.z);
        morg.update(dt, new THREE.Vector3(), 0.1);
        // камера: от игрока к краю Разлома, потом вверх на гиганта, потом к Моргу
        const a = sm(k(0, 4));
        cam.position.lerpVectors(from, new THREE.Vector3(4, 6, -78), a);
        look.copy(base).setY(-6);
        const b = sm(k(5, 11));
        if (b > 0) { cam.position.lerp(new THREE.Vector3(10, 4, -88), b); look.lerp(dev.pos.clone().setY(dev.pos.y + 3), b); }
        const c = sm(k(12, 14.5));
        if (c > 0) { cam.position.lerp(mPos.clone().add(new THREE.Vector3(3, 1.6, 6)), c); look.lerp(mPos.clone().lerp(dev.pos, 0.25).setY(1.2), c); }
        const d = sm(k(19, 24));
        if (d > 0) cam.position.lerp(new THREE.Vector3(14, 9, -70), d);
        cam.lookAt(look);
      },
    });
  }

  rand(a, b) { return a + Math.random() * (b - a); }

  // ---------------- К-05 «Порог» ----------------
  // Клетки рода собираются вместе и становятся одним существом.
  k05(L, mutations) {
    const { scene, camera, player, audio, effects } = this;
    const cam = camera.cam;
    camera.free = true;
    const c0 = player.pos.clone();
    player.body.object.visible = false;
    const cells = [];
    const targets = [];
    for (let ring = 0; ring < 6; ring++) {
      const z = -2.4 + ring * 1.0;
      const rr = Math.sin(((ring + 0.6) / 6.2) * Math.PI) * 1.05;
      const n = ring === 0 || ring === 5 ? 1 : 3;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2 + ring;
        targets.push(new THREE.Vector3(Math.cos(a) * rr * (n > 1 ? 1 : 0), Math.sin(a) * rr * 0.8 * (n > 1 ? 1 : 0) + 1.2, z));
      }
    }
    targets.forEach((tg, i) => {
      const b = new CellBody(PALETTES.player, 30 + i, { detail: 3 });
      b.setMutations(i === 0 ? mutations : mutations.filter((m) => m !== 'flagellum' && m !== 'tentacles').slice(0, 3));
      b.setScale(0.62);
      const a = (i / targets.length) * Math.PI * 2;
      const start = new THREE.Vector3(Math.cos(a) * 14, 0.5, Math.sin(a) * 14);
      b.object.position.copy(c0).add(start);
      scene.add(b.object);
      cells.push({ b, start, tg, a });
    });
    const look = new THREE.Vector3();
    const end = () => {
      for (const c of cells) { scene.remove(c.b.object); c.b.dispose(); }
      player.body.object.visible = true;
      camera.free = false;
      camera.snap(player.pos);
    };
    return this.run({
      length: 22,
      end,
      steps: [
        { t: 1, fn: () => audio.bell(392, 0.05) },
        { t: 7.5, fn: () => { effects.ring(c0.clone().setY(1), '#ffe6b0', 60, 7, 0.6); effects.burst(c0.clone().setY(1.2), '#fff0c8', 50, 4, 0.5, 1.8); [523, 659, 784].forEach((f, i) => setTimeout(() => audio.bell(f, 0.04), i * 260)); } },
        { t: 9, fn: () => this.cine.say(L.voice1, 'Голос') },
        { t: 13, fn: () => this.cine.say(L.voice2, 'Голос') },
        { t: 19, fn: () => this.cine.say(null) },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        const g = sm(k(1, 7.5));
        const spin = t * 0.25;
        cells.forEach((c, i) => {
          const sp = new THREE.Vector3(Math.cos(c.a + t * 0.6) * 14 * (1 - g * 0.5), 0.5 + g, Math.sin(c.a + t * 0.6) * 14 * (1 - g * 0.5));
          const tg = c.tg.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spin);
          const p = sp.lerp(tg, g);
          c.b.object.position.copy(c0).add(p);
          c.b.object.lookAt(c0.x + Math.sin(spin) * 10, c.b.object.position.y, c0.z + Math.cos(spin) * 10);
          c.b.mu.uPulse.value = t > 7.5 && t < 9 ? 1 : c.b.mu.uPulse.value;
          c.b.update(dt, new THREE.Vector3(Math.sin(spin), 0, Math.cos(spin)), 0.3 + (1 - g) * 0.5);
        });
        const r = 12 - sm(k(0, 10)) * 4;
        cam.position.set(c0.x + Math.sin(t * 0.18) * r, 4 + sm(k(0, 10)) * 1.5, c0.z + Math.cos(t * 0.18) * r);
        look.copy(c0).setY(1);
        cam.lookAt(look);
      },
    });
  }
}
