import * as THREE from 'three';
import { NOISE3 } from '../render/glsl.js';
import { LightDragon } from './lightDragon.js';

// Сцена «Песни»: пространство прошлого, где Древние сотканы из света.
// Здесь идут кадры пролога. Каждый кадр — функция (t — секунды, p — доля 0..1).

const COLORS = { gold: '#ffc25a', violet: '#a35cff', crimson: '#ff4a2a', white: '#dfe8ff', azure: '#3f9bff', emerald: '#3fd67a' };

export class SongScene {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 2000);
    this.time = 0;

    // небо-купол: глубокая тьма с туманностями
    this.skyU = { uTime: { value: 0 }, uTop: { value: new THREE.Color('#04040c') }, uBottom: { value: new THREE.Color('#0a0614') }, uNeb: { value: new THREE.Color('#2a1a50') }, uNeb2: { value: new THREE.Color('#0c3a48') }, uNebK: { value: 1 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, uNebK; uniform vec3 uTop, uBottom, uNeb, uNeb2; varying vec3 vD; ${NOISE3}
        void main(){
          vec3 c = mix(uBottom, uTop, smoothstep(-0.3, 0.6, vD.y));
          float n = snoise(vD*2.2 + vec3(0.0, uTime*0.01, 0.0))*0.5+0.5;
          float n2 = snoise(vD*5.0 - vec3(uTime*0.02))*0.5+0.5;
          c += uNeb * pow(n, 3.0) * 0.9 * uNebK + uNeb2 * pow(n2, 4.0) * 0.6 * uNebK;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.scene.add(sky);

    // звёзды и пыль Песни
    const n = 2600, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(120 + Math.random() * 500);
      p.set([v.x, v.y, v.z], i * 3); ph[i] = Math.random() * 6.28;
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    this.starU = { uTime: { value: 0 }, uScale: { value: innerHeight * 0.5 }, uA: { value: 1 } };
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.starU,
      vertexShader: 'attribute float aPh; uniform float uTime, uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; vA = 0.35+0.65*(0.5+0.5*sin(uTime*1.3+aPh*7.0)); gl_PointSize = (1.0+fract(aPh)*1.8) * uScale / -mv.z * 0.9; }',
      fragmentShader: 'uniform float uA; varying float vA; void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5))*vA*uA; gl_FragColor = vec4(vec3(1.0,0.92,0.8)*a, a); }',
    }));
    this.scene.add(this.stars);

    // центральный свет Песни
    this.coreU = { uColor: { value: new THREE.Color('#ffcf7a') }, uStr: { value: 0 }, uTime: { value: 0 } };
    this.core = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.coreU,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uStr, uTime; void main(){ vec2 d = vUv-0.5; float r = length(d)*2.0; float ang = atan(d.y,d.x); float rays = 0.5+0.5*sin(ang*12.0+uTime*0.3)*sin(ang*7.0-uTime*0.2); float a = (exp(-r*8.0)*1.4 + exp(-r*3.0)*0.22 + rays*exp(-r*4.0)*0.18) * uStr * smoothstep(1.0, 0.55, r); gl_FragColor = vec4(mix(uColor, vec3(1.0), exp(-r*12.0))*a, a); }',
    }));
    this.core.scale.setScalar(40);
    this.scene.add(this.core);

    // шесть Древних
    this.dragons = Object.entries(COLORS).map(([k, c], i) => {
      const d = new LightDragon(c, i + 1);
      d.key = k;
      this.scene.add(d.object);
      return d;
    });
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.starU.uScale.value = innerHeight * 0.5;
    this.dragons.forEach((d) => d.resize());
  }

  // ---- кадры ----
  frame(name, t, p) {
    this.time = t;
    this.skyU.uTime.value = t; this.starU.uTime.value = t; this.coreU.uTime.value = t;
    const f = this['f_' + name];
    if (f) f.call(this, t, p);
  }

  f_spark(t, p) {
    this.dragons.forEach((d) => (d.object.visible = false));
    this.skyU.uNebK.value = 0.15;
    this.starU.uA.value = 0.15 + p * 0.3;
    this.core.position.set(0, 0, 0);
    this.coreU.uStr.value = 0.25 + p * 0.6 + Math.sin(t * 3) * 0.05;
    this.core.scale.setScalar(6 + p * 20);
    this.camera.position.set(0, 0, 60 - p * 12);
    this.camera.lookAt(0, 0, 0);
  }

  f_six(t, p) {
    const e = (x) => x * x * (3 - 2 * x);
    this.skyU.uNebK.value = 0.4 + p * 0.6;
    this.starU.uA.value = 0.5 + p * 0.5;
    this.coreU.uStr.value = 0.5 + e(Math.min(1, p * 1.4)) * 0.6;
    this.core.scale.setScalar(26 + p * 20);
    this.core.position.set(0, 4, 0);
    // шесть драконов кружат вокруг света и поднимаются, головами к центру
    this.dragons.forEach((d, i) => {
      d.object.visible = true;
      const k = e(Math.min(1, Math.max(0, p * 1.5 - i * 0.07)));
      const a = (i / 6) * Math.PI * 2 + t * 0.06;
      const r = 26 - k * 4;
      d.object.position.set(Math.cos(a) * r, -30 + k * 30 + Math.sin(t * 0.8 + i) * 1.5, Math.sin(a) * r);
      // смотрит по касательной, слегка к центру
      d.object.rotation.set(0, -a - Math.PI / 2 + 0.5, 0.15);
      d.object.scale.setScalar(1.15);
      d.uniforms.uAlpha.value = k;
      d.update(t);
    });
    const cr = 64 - p * 8;
    this.camera.position.set(Math.sin(t * 0.04) * cr, 10 + p * 6, Math.cos(t * 0.04) * cr);
    this.camera.lookAt(0, 2, 0);
  }

  // пробный крупный план одного дракона
  f_close(t, p) {
    this.dragons.forEach((d, i) => (d.object.visible = i === 0));
    const d = this.dragons[0];
    d.object.position.set(0, 0, 0); d.object.rotation.set(0, 0.5, 0); d.object.scale.setScalar(1.6);
    d.uniforms.uAlpha.value = 1;
    d.update(t);
    this.coreU.uStr.value = 0.35; this.core.position.set(-14, 10, -40); this.core.scale.setScalar(50);
    this.skyU.uNebK.value = 1; this.starU.uA.value = 1;
    this.camera.position.set(13, 4, 19);
    this.camera.lookAt(-1.5, 3, 0);
  }
}
