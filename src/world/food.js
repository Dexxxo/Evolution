import * as THREE from 'three';
import { BufferGeometryUtils } from 'three';
import { Rng } from '../core/random.js';
import { zoneAt } from './cradle.js';

// Еда эпизода 1: водоросли (неподвижные светящиеся колонии) и искорки (стайки крошечных клеток).

const ALGAE = { satiety: 9, dna: 3, growth: 3, radius: 0.35, respawn: 20 };
const SPARK = { satiety: 7, dna: 5, growth: 4, radius: 0.22, respawn: 25 };
const MEAT = { satiety: 12, dna: 6, growth: 6, radius: 0.3, life: 30 };

function algaeGeometry() {
  // колония из нескольких округлых клеточек
  const parts = [];
  const offs = [[0, 0, 0, 0.2], [0.17, 0.05, 0.08, 0.13], [-0.14, -0.03, 0.1, 0.12], [0.03, 0.08, -0.17, 0.11], [-0.06, -0.08, -0.1, 0.09]];
  for (const [x, y, z, r] of offs) parts.push(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
  return BufferGeometryUtils.mergeGeometries(parts);
}

function sparkGeometry() {
  const body = new THREE.SphereGeometry(0.1, 12, 8).scale(0.8, 0.7, 1.4);
  const tail = new THREE.ConeGeometry(0.05, 0.22, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.2);
  return BufferGeometryUtils.mergeGeometries([body.toNonIndexed(), tail.toNonIndexed()]);
}

export class Food {
  constructor(scene, cradle, seed = 9) {
    this.scene = scene;
    this.cradle = cradle;
    this.rng = new Rng(seed);
    this.t = 0;
    this.dummy = new THREE.Object3D();

    // --- водоросли ---
    this.algaeCount = 280;
    const aMat = new THREE.MeshStandardMaterial({ roughness: 0.35, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1 });
    aMat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * 0.9;');
    };
    this.algae = new THREE.InstancedMesh(algaeGeometry(), aMat, this.algaeCount);
    this.algae.frustumCulled = false;
    this.aItems = [];
    const c = new THREE.Color();
    for (let i = 0; i < this.algaeCount; i++) {
      const it = { alive: true, x: 0, z: 0, y: 0, ph: this.rng.float(0, 6.28), timer: 0, scale: 1, spin: this.rng.float(-0.5, 0.5) };
      this.placeAlgae(it, this.pickAlgaeZone());
      this.aItems.push(it);
      c.setHSL(this.rng.float(0.27, 0.4), 0.85, this.rng.float(0.42, 0.55));
      this.algae.setColorAt(i, c);
    }
    scene.add(this.algae);

    // --- искорки ---
    this.schools = [];
    this.sparkCount = 0;
    const schoolCount = 9, perSchool = 11;
    const sMat = new THREE.MeshStandardMaterial({ color: '#fff4d6', roughness: 0.3, emissive: new THREE.Color('#ffcf6b'), emissiveIntensity: 1.3 });
    this.sparks = new THREE.InstancedMesh(sparkGeometry(), sMat, schoolCount * perSchool);
    this.sparks.frustumCulled = false;
    this.sItems = [];
    for (let s = 0; s < schoolCount; s++) {
      const school = { x: 0, z: 0, vx: 0, vz: 0, target: new THREE.Vector2(), members: [], timer: 0 };
      this.placeSchool(school);
      for (let k = 0; k < perSchool; k++) {
        const it = { alive: true, school, x: school.x + this.rng.float(-2, 2), z: school.z + this.rng.float(-2, 2), vx: 0, vz: 0, ph: this.rng.float(0, 6.28) };
        school.members.push(it);
        this.sItems.push(it);
      }
      this.schools.push(school);
    }
    scene.add(this.sparks);

    // --- мясо: останки погибших клеток, медленно тонут ---
    this.meatMax = 80;
    const mGeo = BufferGeometryUtils.mergeVertices(new THREE.IcosahedronGeometry(0.2, 2));
    const mp = mGeo.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(mp, i);
      v.multiplyScalar(1 + Math.sin(v.x * 23) * Math.cos(v.z * 19) * 0.25 + Math.sin(v.y * 31) * 0.1);
      mp.setXYZ(i, v.x, v.y * 0.75, v.z);
    }
    mGeo.computeVertexNormals();
    const mMat = new THREE.MeshPhysicalMaterial({ color: '#e0707a', roughness: 0.35, clearcoat: 0.8, emissive: new THREE.Color('#5a1018'), emissiveIntensity: 0.9 });
    this.meat = new THREE.InstancedMesh(mGeo, mMat, this.meatMax);
    this.meat.frustumCulled = false;
    this.mItems = [];
    for (let i = 0; i < this.meatMax; i++) this.mItems.push({ alive: false });
    scene.add(this.meat);
  }

  addMeat(x, z) {
    let it = this.mItems.find((m) => !m.alive);
    if (!it) it = this.mItems.reduce((a, b) => (a.age > b.age ? a : b));
    Object.assign(it, { alive: true, x, z, y: 0, age: 0, life: MEAT.life, ph: this.rng.float(0, 6.28), vx: this.rng.float(-1, 1), vz: this.rng.float(-1, 1) });
  }

  // скопление водорослей неподалёку (для Ардана)
  nearestCluster(x, z, rMin, rMax) {
    let best = null, bs = 0;
    for (const it of this.aItems) {
      if (!it.alive) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < rMin || d > rMax) continue;
      let n = 0;
      for (const o of this.aItems) if (o.alive && Math.abs(o.x - it.x) < 4 && Math.abs(o.z - it.z) < 4) n++;
      if (n > bs) { bs = n; best = it; }
    }
    return bs >= 3 ? best : null;
  }

  pickAlgaeZone() {
    const r = this.rng.next();
    if (r < 0.15) return 'golden';
    if (r < 0.85) return 'meadow';
    return 'edge';
  }

  placeAlgae(it, zone) {
    const ranges = { golden: [6, 33], meadow: [36, 88], edge: [92, 132] };
    for (let tries = 0; tries < 20; tries++) {
      const [x, z] = this.rng.ring(...ranges[zone]);
      if (zoneAt(x, z) === 'rift') continue;
      // в лугах водоросли собираются пятнами
      if (zone === 'meadow' && this.cradle.noise(x * 0.035, z * 0.035) < -0.2 && tries < 15) continue;
      it.x = x; it.z = z; it.y = this.rng.float(-0.6, 0.4);
      it.zone = zone;
      break;
    }
    it.alive = true;
    it.scale = 0.001; // вырастает
  }

  placeSchool(school) {
    const [x, z] = this.rng.ring(25, 120);
    school.x = x; school.z = z;
    school.target.set(...this.rng.ring(20, 120));
  }

  // Возвращает список съеденного; eater: {x, z, radius, canEat:{algae, spark}}
  update(dt, eater, onEat) {
    this.t += dt;
    const d = this.dummy;
    // водоросли
    for (let i = 0; i < this.algaeCount; i++) {
      const it = this.aItems[i];
      if (!it.alive) {
        it.timer -= dt;
        if (it.timer <= 0) this.placeAlgae(it, it.zone || 'meadow');
        d.scale.setScalar(0.0001);
      } else {
        it.scale = Math.min(1, it.scale + dt * 0.8);
        if (eater && eater.canEat.algae) {
          const dx = it.x - eater.x, dz = it.z - eater.z;
          const rr = eater.radius + ALGAE.radius;
          if (dx * dx + dz * dz < rr * rr) {
            it.alive = false; it.timer = ALGAE.respawn / (this.bloom || 1);
            onEat('algae', ALGAE, new THREE.Vector3(it.x, it.y, it.z));
          } else if (eater.pull && dx * dx + dz * dz < (rr + 1.2) ** 2) {
            // фильтратор слегка подтягивает еду к себе
            it.x -= dx * dt * 1.5; it.z -= dz * dt * 1.5;
          }
        }
        const bob = Math.sin(this.t * 1.4 + it.ph) * 0.12;
        d.position.set(it.x, it.y + bob, it.z);
        d.rotation.set(it.ph, this.t * it.spin + it.ph, 0);
        d.scale.setScalar(it.scale * (0.95 + Math.sin(this.t * 2 + it.ph) * 0.05));
      }
      d.updateMatrix();
      this.algae.setMatrixAt(i, d.matrix);
    }
    this.algae.instanceMatrix.needsUpdate = true;

    // искорки — стайки
    let idx = 0;
    for (const s of this.schools) {
      const alive = s.members.filter((m) => m.alive);
      if (alive.length === 0) {
        s.timer -= dt;
        if (s.timer <= 0) {
          this.placeSchool(s);
          for (const m of s.members) { m.alive = true; m.x = s.x + this.rng.float(-2, 2); m.z = s.z + this.rng.float(-2, 2); }
        }
      }
      // центр стаи блуждает к цели
      const tx = s.target.x - s.x, tz = s.target.y - s.z;
      const tl = Math.hypot(tx, tz);
      if (tl < 4) s.target.set(...this.rng.ring(20, 125));
      let fleeX = 0, fleeZ = 0;
      if (eater) {
        const ex = s.x - eater.x, ez = s.z - eater.z, el = Math.hypot(ex, ez);
        if (el < 7) { fleeX = ex / el * (7 - el); fleeZ = ez / el * (7 - el); }
      }
      s.vx += ((tx / (tl || 1)) * 2.2 + fleeX * 1.2 - s.vx) * dt * 1.5;
      s.vz += ((tz / (tl || 1)) * 2.2 + fleeZ * 1.2 - s.vz) * dt * 1.5;
      s.x += s.vx * dt; s.z += s.vz * dt;

      for (const m of s.members) {
        if (m.alive) {
          // тянутся к центру стаи, расталкиваются, пугаются едока
          let ax = (s.x - m.x) * 1.4 + Math.sin(this.t * 2 + m.ph) * 1.5;
          let az = (s.z - m.z) * 1.4 + Math.cos(this.t * 1.7 + m.ph) * 1.5;
          if (eater) {
            const ex = m.x - eater.x, ez = m.z - eater.z, el = Math.hypot(ex, ez);
            if (el < 3.5) { ax += ex / el * 14; az += ez / el * 14; }
            const rr = eater.radius + SPARK.radius;
            if (eater.canEat.spark && el < rr) {
              m.alive = false;
              if (s.members.every((q) => !q.alive)) s.timer = SPARK.respawn;
              onEat('spark', SPARK, new THREE.Vector3(m.x, 0, m.z));
            }
          }
          m.vx += (ax - m.vx * 1.2) * dt * 3; m.vz += (az - m.vz * 1.2) * dt * 3;
          const sp = Math.hypot(m.vx, m.vz), max = 6.5;
          if (sp > max) { m.vx *= max / sp; m.vz *= max / sp; }
          m.x += m.vx * dt; m.z += m.vz * dt;
          d.position.set(m.x, Math.sin(this.t * 3 + m.ph) * 0.15, m.z);
          d.rotation.set(0, Math.atan2(m.vx, m.vz) + Math.sin(this.t * 14 + m.ph) * 0.25, 0);
          d.scale.setScalar(1);
        } else {
          d.scale.setScalar(0.0001);
        }
        d.updateMatrix();
        this.sparks.setMatrixAt(idx++, d.matrix);
      }
    }
    this.sparks.instanceMatrix.needsUpdate = true;

    // мясо
    for (let i = 0; i < this.meatMax; i++) {
      const it = this.mItems[i];
      if (!it.alive) { d.scale.setScalar(0.0001); d.updateMatrix(); this.meat.setMatrixAt(i, d.matrix); continue; }
      it.age += dt;
      it.x += it.vx * dt; it.z += it.vz * dt; it.vx *= Math.exp(-dt * 2); it.vz *= Math.exp(-dt * 2);
      it.y = -it.age * 0.04;
      if (it.age > it.life) it.alive = false;
      if (eater && eater.canEat.meat && it.alive) {
        const dx = it.x - eater.x, dz = it.z - eater.z, rr = eater.radius + MEAT.radius;
        if (dx * dx + dz * dz < rr * rr) { it.alive = false; onEat('meat', MEAT, new THREE.Vector3(it.x, it.y, it.z)); }
      }
      const fade = Math.min(1, (it.life - it.age) / 3, it.age * 3);
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(it.ph + this.t * 0.3, it.ph * 2 + this.t * 0.2, 0);
      d.scale.setScalar(Math.max(0.0001, fade));
      d.updateMatrix();
      this.meat.setMatrixAt(i, d.matrix);
    }
    this.meat.instanceMatrix.needsUpdate = true;
  }

  // ближайшая еда (для подсказок)
  nearest(x, z) {
    let best = null, bd = Infinity;
    for (const it of this.aItems) {
      if (!it.alive) continue;
      const dd = (it.x - x) ** 2 + (it.z - z) ** 2;
      if (dd < bd) { bd = dd; best = it; }
    }
    return best ? { x: best.x, z: best.z, dist: Math.sqrt(bd) } : null;
  }
}
