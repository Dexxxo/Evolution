import * as THREE from 'three';

// Вспышки частиц: поедание, рост, мутация.
export class Effects {
  constructor(scene, max = 600) {
    this.max = max;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.next = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: innerHeight * 0.5 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uScale;
        varying vec3 vC; varying float vA;
        void main(){ vC=aColor; vA=aAlpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize = aSize*uScale/-mv.z; }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5))*vA; gl_FragColor = vec4(vC*a*1.6, a); }`,
    });
    this.mat = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(p, color, count = 14, speed = 3, size = 0.35, life = 0.8) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * 1.2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.pos.set([p.x, p.y, p.z], i * 3);
      this.vel.set([Math.cos(a) * s, e * s * 0.6, Math.sin(a) * s], i * 3);
      this.col.set([c.r, c.g, c.b], i * 3);
      this.size[i] = size * (0.5 + Math.random());
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.6);
    }
  }

  // кольцо, расходящееся по плоскости (рост, мутация)
  ring(p, color, count = 40, speed = 6, size = 0.5) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const a = (k / count) * Math.PI * 2;
      this.pos.set([p.x, p.y, p.z], i * 3);
      this.vel.set([Math.cos(a) * speed, 0, Math.sin(a) * speed], i * 3);
      this.col.set([c.r, c.g, c.b], i * 3);
      this.size[i] = size;
      this.life[i] = this.maxLife[i] = 1.1;
    }
  }

  // дуга укуса: искры веером поперёк направления броска — след челюстей
  arc(p, dir, color, count = 12, r = 0.9, size = 0.3) {
    const c = new THREE.Color(color);
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const a = (k / (count - 1) - 0.5) * 2.2;
      const ox = side.x * Math.sin(a) * r - dir.x * Math.cos(a) * r * 0.4;
      const oz = side.z * Math.sin(a) * r - dir.z * Math.cos(a) * r * 0.4;
      this.pos.set([p.x + ox, p.y + Math.cos(a) * r * 0.5, p.z + oz], i * 3);
      this.vel.set([ox * 2.5, Math.cos(a) * 1.2, oz * 2.5], i * 3);
      this.col.set([c.r, c.g, c.b], i * 3);
      this.size[i] = size;
      this.life[i] = this.maxLife[i] = 0.35;
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      const drag = Math.exp(-dt * 2.5);
      this.vel[k] *= drag; this.vel[k + 1] = this.vel[k + 1] * drag + dt * 0.4; this.vel[k + 2] *= drag;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t * t;
    }
    for (const n of ['position', 'aAlpha', 'aColor', 'aSize']) this.geo.attributes[n].needsUpdate = true;
  }

  resize() { this.mat.uniforms.uScale.value = innerHeight * 0.5; }
}
