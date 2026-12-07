import * as THREE from 'three';
import { damp, clamp } from './random.js';

// Камера сверху под углом, мягко следует за персонажем. Зум колесом/щипком.
export class FollowCamera {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 900);
    this.target = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.zoom = 1;        // ручной зум игрока
    this.baseDist = 18;   // зависит от размера существа и «Глазка»
    this.dist = 18;
    this.pitch = 0.98;    // радианы от горизонта
    this.time = 0;
    this.shake = 0;
    this.free = false;    // в кат-сценах камерой управляет режиссёр
  }

  get object() { return this.cam; }

  addZoom(d) { this.zoom = clamp(this.zoom + d * 0.08, 0.65, 1.5); }

  snap(pos) {
    this.target.copy(pos);
    this.look.copy(pos);
    this.dist = this.baseDist * this.zoom;
    this.apply(0);
  }

  update(dt, pos, vel) {
    this.time += dt;
    if (this.free) return;
    // смотрим чуть вперёд по ходу движения
    const lead = new THREE.Vector3(vel.x, 0, vel.z).multiplyScalar(0.35);
    const want = pos.clone().add(lead);
    this.target.x = damp(this.target.x, want.x, 3.2, dt);
    this.target.z = damp(this.target.z, want.z, 3.2, dt);
    this.target.y = damp(this.target.y, pos.y, 3.2, dt);
    this.dist = damp(this.dist, this.baseDist * this.zoom, 2, dt);
    this.shake = Math.max(0, this.shake - dt * 2);
    this.apply(dt);
  }

  apply() {
    const t = this.time;
    const sway = new THREE.Vector3(Math.sin(t * 0.31) * 0.25, Math.sin(t * 0.43) * 0.15, Math.cos(t * 0.27) * 0.2);
    const sh = this.shake * this.shake;
    const off = new THREE.Vector3(0, Math.sin(this.pitch), Math.cos(this.pitch)).multiplyScalar(this.dist);
    this.cam.position.copy(this.target).add(off).add(sway);
    this.cam.position.x += (Math.random() - 0.5) * sh * 0.6;
    this.cam.position.y += (Math.random() - 0.5) * sh * 0.6;
    this.look.copy(this.target);
    this.cam.lookAt(this.look);
  }
}
