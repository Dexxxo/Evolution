import { SongScene } from './songScene.js';

// Пролог К-00 «Песнь и Круг»: проигрывает кадры SongScene по данным k00.json,
// с затемнениями на стыках, субтитрами и звуком.
export class Prologue {
  constructor(data, renderer, audio) {
    this.data = data;
    this.renderer = renderer;
    this.audio = audio;
    this.active = false;
    this.song = null;
  }

  ensure() {
    if (this.song) return;
    const q = this.renderer.qualityName;
    this.song = new SongScene(q === 'low' ? 0.45 : q === 'medium' ? 0.75 : 1);
  }

  resize() { if (this.song) this.song.resize(); }

  start(onText, back) {
    this.ensure();
    this.song.resize();
    this.back = back;
    this.onText = onText;
    this.t = 0;
    this.frame = -1;
    this.active = true;
    this.renderer.view(this.song.scene, this.song.camera);
    this.renderer.fade = 1;
    return new Promise((res) => (this.done = res));
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.onText?.(null);
    this.renderer.fade = 1;
    if (this.back) this.renderer.view(this.back.scene, this.back.camera);
    this.done?.();
  }

  cue(name) {
    const a = this.audio;
    switch (name) {
      case 'spark': a.bell(220, 0.05); break;
      case 'six': [262, 330, 392, 494, 587, 659].forEach((f, i) => setTimeout(() => a.bell(f, 0.04), 400 + i * 520)); break;
      case 'world': a.tone(98, 5, 'sine', 0.06, 1.5); a.bell(392, 0.03); break;
      case 'rootwar': a.tone(73, 4, 'triangle', 0.05, 0.9); break;
      case 'rooting': a.tone(65, 6, 'sawtooth', 0.03, 0.6); a.whisper(3); break;
      case 'deal': a.whisper(5); a.bell(196, 0.03); break;
      case 'sinking': a.tone(110, 5, 'sine', 0.05, 0.5); break;
      case 'city': a.bell(587, 0.035); setTimeout(() => a.bell(784, 0.03), 900); break;
      case 'battle': a.tone(55, 3, 'sawtooth', 0.05, 0.8); setTimeout(() => a.bell(880, 0.05), 2600); break;
      case 'heart': for (let i = 0; i < 6; i++) setTimeout(() => { a.tone(52, 0.25, 'sine', 0.12); setTimeout(() => a.tone(46, 0.3, 'sine', 0.09), 220); }, 300 + i * 1100); break;
      case 'ember': a.bell(659, 0.04); break;
    }
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const frames = this.data.frames;
    let acc = 0, idx = -1, local = 0, dur = 1;
    for (let i = 0; i < frames.length; i++) {
      if (this.t < acc + frames[i].dur) { idx = i; local = this.t - acc; dur = frames[i].dur; break; }
      acc += frames[i].dur;
    }
    if (idx < 0) { this.stop(); return; }
    const f = frames[idx];
    if (idx !== this.frame) {
      this.frame = idx;
      this.onText?.(f.text);
      try { this.cue(f.scene); } catch (e) { /* звук не обязателен */ }
    }
    // плавные затемнения на стыках кадров
    const fin = idx === 0 ? 1.4 : 0.8, fout = idx === frames.length - 1 ? 1.6 : 0.8;
    const vis = Math.min(1, local / fin, (dur - local) / fout);
    this.renderer.fade = 1 - Math.max(0, vis);
    this.song.frame(f.scene, this.t, local / dur);
  }
}
