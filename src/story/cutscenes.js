import * as THREE from 'three';
import { CellBody, PALETTES } from '../creatures/cellBody.js';
import { WORLD } from '../world/cradle.js';

// Кат-сцены на движке игры: К-01 «Шесть искр» и К-02b «Глаза во тьме».
// Каждая сцена — набор шагов по времени; пропуск переводит мир в конечное состояние.

const SPARK_COLORS = ['#ffd27a', '#ff6a4a', '#eef4ff', '#6fb0ff', '#6fe08a', '#b070ff'];

// искра: яркое ядро и мягкий ореол
function sparkMesh(color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.6) }));
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; void main(){ float r = length(vUv-0.5)*2.0; float a = exp(-r*4.0)*0.9 + exp(-r*1.5)*0.15; gl_FragColor = vec4(uColor*a, a); }',
  }));
  m.add(halo);
  return m;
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
  k01(lines) {
    const { scene, camera, player, cradle, effects, audio } = this;
    const cam = camera.cam;
    const src = new THREE.Vector3(0, WORLD.floorY + 0.5, 0);
    const sparks = SPARK_COLORS.map((c) => { const m = sparkMesh(c); m.position.copy(src); m.visible = false; scene.add(m); return { m, c }; });
    // куда улетают пятеро: к своим цветным мерцаниям вдали; лиловая — вниз, к Разлому
    const targets = [null, new THREE.Vector3(-70, 2, 40), new THREE.Vector3(-10, 4, 75), new THREE.Vector3(70, 3, 30), new THREE.Vector3(45, 2, -60), new THREE.Vector3(0, -14, -150)];
    const startPos = player.pos.clone();
    camera.free = true;
    player.body.object.visible = false;
    const look = new THREE.Vector3();
    const gold = sparks[0];
    const eye = cradle.treeEye;
    let phase = 'descend';
    const end = () => {
      sparks.forEach((s) => scene.remove(s.m));
      eye.material.opacity = 0;
      cradle.fogOverride = null;
      player.body.object.visible = true;
      camera.free = false;
      camera.snap(player.pos);
    };
    return this.run({
      length: 24,
      end,
      steps: [
        { t: 3.6, fn: () => { sparks.forEach((s) => (s.m.visible = true)); audio.bell(660, 0.06); effects.ring(src, '#ffd27a', 50, 8, 0.6); } },
        { t: 9.5, fn: () => { this.cine.say(lines.k01[0]); phase = 'gold'; } },
        { t: 14.5, fn: () => this.cine.say(lines.k01[1]) },
        { t: 17.5, fn: () => { phase = 'eye'; this.cine.say(null); audio.tone(55, 2, 'sawtooth', 0.04, 0.8); } },
        { t: 19.0, fn: () => { phase = 'enter'; } },
        { t: 21.2, fn: () => { player.body.object.visible = true; player.body.mu.uPulse.value = 1; effects.ring(player.pos, '#ffd88a', 46, 6, 0.55); effects.burst(player.pos, '#fff0c8', 30, 3, 0.4, 1.4); audio.mutate(); } },
      ],
      update: (t, dt) => {
        const k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
        const sm = (x) => x * x * (3 - 2 * x);
        if (phase === 'descend' || phase === 'gold') {
          // камера опускается с высоты к Источнику
          const d = sm(k(0, 6));
          cam.position.set(Math.sin(t * 0.05) * 6, 70 - d * 52, 50 - d * 30);
          look.set(0, WORLD.floorY + d * 4, 0);
          // искры поднимаются и разлетаются
          const rise = sm(k(3.6, 7));
          const fly = sm(k(7, 14));
          sparks.forEach((s, i) => {
            if (!s.m.visible) return;
            if (i === 0) {
              s.m.position.set(Math.sin(t * 1.7) * 0.8 * fly, src.y + rise * 6 + Math.sin(t * 2) * 0.3, Math.cos(t * 1.3) * 0.8 * fly);
            } else {
              const base = new THREE.Vector3((i - 3) * 0.7, src.y + rise * 6, 0);
              s.m.position.lerpVectors(base, targets[i], fly);
              if (fly > 0 && fly < 1 && Math.random() < 0.5) effects.burst(s.m.position, s.c, 1, 0.5, 0.35, 0.8);
            }
          });
          if (phase === 'gold') {
            // ближе к золотой искре, которая никуда не тянется
            const g = sm(k(9.5, 13));
            cam.position.lerp(new THREE.Vector3(gold.m.position.x + 3, gold.m.position.y + 5, gold.m.position.z + 7), g);
            look.lerp(gold.m.position, g);
          }
        } else if (phase === 'eye') {
          // короткий кадр на тёмную «скалу»: щель-глаз приоткрывается
          const tree = cradle.tree.position;
          cradle.fogOverride = 0.006;
          cam.position.set(tree.x - 46, 24, tree.z + 50);
          look.set(tree.x - 14, 20, tree.z + 14);
          const e = k(17.6, 18.0) * (1 - k(18.6, 19.0));
          eye.material.opacity = e;
          eye.scale.y = 0.2 + e * 2.2;
        } else if (phase === 'enter') {
          eye.material.opacity = 0;
          cradle.fogOverride = null;
          // искра опускается в крошечную клетку
          const e = sm(k(19, 21.2));
          gold.m.position.lerpVectors(new THREE.Vector3(startPos.x, 6, startPos.z - 2), startPos, e);
          gold.m.scale.setScalar(1 - e * 0.6);
          cam.position.set(startPos.x + 2, 4 + (1 - e) * 4, startPos.z + 6);
          look.copy(gold.m.position);
          if (t > 21.2) gold.m.visible = false;
          // переход к игровой камере
          const back = sm(k(21.5, 24));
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
    const { scene, camera, player, effects, audio } = this;
    const cam = camera.cam;
    camera.free = true;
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
    morg.setMutations(['spikes', 'jaw', 'dense']);
    morg.setScale(0.95);
    morg.object.position.set(-4, -1.5, -132);
    morg.object.rotation.y = 0.3;
    const eyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.2, 5.5), transparent: true, opacity: 0 }));
      e.position.set(sx * 0.28, 0.35, 0.85);
      eyes.add(e);
    }
    morg.object.add(eyes);
    scene.add(morg.object);
    let frozen = 0;
    const end = () => {
      scene.remove(victim.object); victim.dispose();
      scene.remove(morg.object); morg.dispose();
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
        // 1) камера поднимается над клеткой игрока
        const up = sm(k(0, 5));
        const over = new THREE.Vector3(p0.x, 34, p0.z + 14);
        cam.position.lerpVectors(from, over, up);
        look.copy(p0);
        // 2) плывёт на север, к Разлому
        const go = sm(k(5.5, 11));
        if (go > 0) {
          cam.position.lerp(new THREE.Vector3(1, 9, -106), go);
          look.lerp(new THREE.Vector3(1, -1, -122), go);
        }
        // 3) клетка застывает в тёмном кристалле
        victim.update(dt * (1 - Math.min(1, frozen)), new THREE.Vector3(Math.sin(t) * 0.6, 0, 0.3), frozen ? 0 : 0.3);
        if (frozen) {
          frozen = Math.min(1, frozen + dt * 0.5);
          victim.mu.uAge.value = frozen;
          victim.mu.uInner.value.lerp(new THREE.Color('#1a0828'), dt * 0.8);
          shards.children.forEach((c, i) => c.scale.setScalar(Math.max(0.001, Math.min(1, frozen * 1.6 - i * 0.04))));
        } else victim.object.position.x = 4 + Math.sin(t * 0.8) * 0.6;
        // 4) из тьмы проступает чёрная клетка и смотрит прямо в камеру
        const rise = sm(k(14, 19));
        morg.object.position.y = -1.5 + rise * 1.5;
        morg.object.position.z = -132 + rise * 6;
        morg.object.lookAt(cam.position.x, morg.object.position.y, cam.position.z);
        morg.update(dt, new THREE.Vector3(0, 0, 0.4), 0.15);
        eyes.children.forEach((e) => (e.material.opacity = sm(k(18, 20))));
        if (t > 14) { cam.position.lerp(new THREE.Vector3(-1.5, 4.5, -118), dt * 0.25); look.lerp(morg.object.position, dt * 0.6); }
        cam.lookAt(look);
      },
    });
  }
}
