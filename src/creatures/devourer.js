import * as THREE from 'three';
import { CellBody, PALETTES } from './cellBody.js';
import { FrostShell } from '../world/frost.js';

// Пожиратель: гигантская клетка, слепленная Моргом из застывших. Только ест.
// На оболочке — 4 кристалла (застывшие клетки). Разбить все — и он уйдёт навсегда.

export const DEV_R = 7.5;
const CRYSTAL_DIRS = [[-0.75, 0.35, 0.25], [0.75, 0.35, 0.25], [-0.45, 0.55, -0.7], [0.5, 0.5, -0.7]];
const RED = new THREE.Color('#ff3a2a');

export class Devourer {
  constructor(scene) {
    this.scene = scene;
    const body = new CellBody(PALETTES.morg, 21, { detail: 5 });
    body.setMutations(['dense', 'dense', 'dense', 'jaw', 'spikes']);
    body.setScale(DEV_R);
    body.mu.uRim.value.set('#8a4ad0');
    body.mu.uInner.value.set('#050208');
    this.body = body;
    this.pos = new THREE.Vector3(0, -30, -125);
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.state = 'hidden';
    this.t = 0;
    this.stateT = 0;
    // застывшие внутри
    const ghosts = new FrostShell(body, 77, 22);
    ghosts.group.scale.setScalar(0.55);
    ghosts.set(1);
    // кристаллы-слабые места
    const mat = new THREE.MeshPhysicalMaterial({ color: '#3a1460', emissive: new THREE.Color('#a35cff'), emissiveIntensity: 0.6, roughness: 0.1, clearcoat: 1 });
    this.crystals = CRYSTAL_DIRS.map((d, i) => {
      const g = new THREE.Group();
      const dir = new THREE.Vector3(...d).normalize();
      for (let k = 0; k < 6; k++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.6 + (k % 3) * 0.12, 5), mat.clone());
        const off = new THREE.Vector3((k % 3 - 1) * 0.1, 0, (Math.floor(k / 3) - 0.5) * 0.12);
        c.position.copy(off);
        c.rotation.set((k % 2) * 0.4 - 0.2, 0, ((k * 37) % 5) * 0.12 - 0.24);
        g.add(c);
      }
      g.position.copy(dir).multiplyScalar(0.98);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      body.root.add(g);
      return { g, dir, hp: 3, broken: false, flash: 0 };
    });
    // красный круг-предупреждение перед броском
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.ring.rotation.x = -Math.PI / 2;
    scene.add(this.ring);
    scene.add(body.object);
    body.object.visible = false;
  }

  get alive() { return this.crystals.some((c) => !c.broken); }
  get mouth() { return this.pos.clone().add(new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(DEV_R * 0.85)); }

  setBroken(list) { list.forEach((b, i) => { if (b) this.breakCrystal(i, true); }); }

  crystalWorld(i) {
    const c = this.crystals[i];
    return c.g.getWorldPosition(new THREE.Vector3());
  }

  breakCrystal(i, silent) {
    const c = this.crystals[i];
    c.broken = true; c.hp = 0;
    c.g.visible = false;
  }

  set(state) { this.state = state; this.stateT = 0; }

  show(v) { this.body.object.visible = v; if (!v) this.ring.material.opacity = 0; }

  update(dt) {
    this.t += dt;
    this.stateT += dt;
    this.body.object.position.copy(this.pos);
    this.body.object.rotation.y = this.heading;
    const daze = this.state === 'daze';
    for (const c of this.crystals) {
      if (c.broken) continue;
      c.flash = Math.max(0, c.flash - dt * 3);
      const glow = (daze ? 1.6 + Math.sin(this.t * 8) * 0.5 : 0.5) + c.flash * 3;
      c.g.children.forEach((m) => (m.material.emissiveIntensity = glow));
    }
    this.body.update(dt * 0.6, this.vel, Math.min(1, this.vel.length() / 6), { age: daze ? 0.35 : 0 });
  }

  // повернуть и плыть к точке
  swimTo(target, speed, dt, turn = 1.2) {
    const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
    const want = Math.atan2(dx, dz);
    let d = want - this.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.heading += Math.max(-turn * dt, Math.min(turn * dt, d));
    const dir = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.vel.lerp(dir.multiplyScalar(speed), Math.min(1, dt * 2));
    this.pos.addScaledVector(this.vel, dt);
    return Math.hypot(dx, dz);
  }

  telegraph(at, k) {
    this.ring.position.set(at.x, at.y + 0.3, at.z);
    this.ring.scale.setScalar(2 + k * 2.5);
    this.ring.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(this.t * 12));
  }
  hideRing() { this.ring.material.opacity = 0; }
}
