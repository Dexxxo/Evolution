import * as THREE from 'three';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass } from 'three';

// Финальный проход: виньетка, лёгкая «подводная» цветокоррекция и зерно.
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 1.0 },
    uTint: { value: new THREE.Color(0.9, 1.0, 1.05) },
    uFade: { value: 0 }, // 0 — картинка, 1 — тьма (затемнения между сценами)
    uFadeColor: { value: new THREE.Color(0, 0, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette;
    uniform vec3 uTint; uniform float uFade; uniform vec3 uFadeColor;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.25, length(d * vec2(1.0, 0.85)));
      c.rgb *= mix(1.0, v, 0.55 * uVignette);
      c.rgb *= uTint;
      c.rgb += (hash(vUv * 900.0 + uTime) - 0.5) * 0.018;
      c.rgb = mix(c.rgb, uFadeColor, uFade);
      gl_FragColor = c;
    }
  `,
};

export const QUALITY = {
  low:    { pixelRatio: 1.0, bloom: false, particles: 0.45, fronds: 0.4, rays: false },
  medium: { pixelRatio: 1.5, bloom: true,  particles: 0.75, fronds: 0.7, rays: true },
  high:   { pixelRatio: 2.0, bloom: true,  particles: 1.0,  fronds: 1.0, rays: true },
};

export function pickDefaultQuality() {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100);
  const cores = navigator.hardwareConcurrency || 4;
  if (mobile) return cores >= 8 ? 'medium' : 'low';
  return 'high';
}

export class Renderer {
  constructor(canvas, qualityName) {
    this.quality = QUALITY[qualityName] || QUALITY.medium;
    this.qualityName = qualityName;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality.pixelRatio));
    this.scene = null;
    this.camera = null;
    this.composer = null;
    this.overlays = []; // доп. отрисовки поверх (превью мутаций)
  }

  setup(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    const size = this.gl.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(this.gl);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    if (this.quality.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.55, 0.5, 0.82);
      this.composer.addPass(this.bloom);
    }
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.gl.setSize(w, h, false);
    if (this.composer) this.composer.setSize(w, h);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  }

  // какую сцену показывать (мир или Чертог Корней)
  view(scene, camera) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }

  set fade(v) { this.grade.uniforms.uFade.value = v; }
  get fade() { return this.grade.uniforms.uFade.value; }

  render(time) {
    this.grade.uniforms.uTime.value = time % 100;
    this.composer.render();
    for (const o of this.overlays) o(this.gl);
  }
}
