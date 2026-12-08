import * as THREE from 'three';

// Иней Скверны: тёмные кристаллы, прорастающие на клетке. set(k): 0 — нет, 1 — клетка застыла.
const MAT = new THREE.MeshPhysicalMaterial({ color: '#2a0f40', emissive: new THREE.Color('#7a3aff'), emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.95 });
const GEO = new THREE.ConeGeometry(0.09, 0.62, 5);

export class FrostShell {
  constructor(body, seed = 1, count = 16) {
    this.group = new THREE.Group();
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    this.shards = [];
    for (let i = 0; i < count; i++) {
      const c = new THREE.Mesh(GEO, MAT);
      const dir = new THREE.Vector3(rnd() - 0.5, rnd() * 0.9 - 0.15, rnd() - 0.5).normalize();
      c.position.copy(dir).multiplyScalar(0.62);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      c.scale.setScalar(0.001);
      c.userData.th = i / count;
      this.group.add(c);
      this.shards.push(c);
    }
    this.group.visible = false;
    (body.root || body.object).add(this.group);
    this.body = body;
    this.k = 0;
  }
  set(k) {
    this.k = k;
    this.group.visible = k > 0.01;
    for (const c of this.shards) c.scale.setScalar(Math.max(0.001, Math.min(1, k * 1.6 - c.userData.th * 0.6)));
  }
}
