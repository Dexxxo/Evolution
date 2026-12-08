// Звук, синтезируемый прямо в браузере (Web Audio). Готовые файлы не нужны.
// Включается только после первого нажатия игрока (так требуют браузеры).

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.7, sfx: 0.8 };
    this.zone = 'golden';
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    this.master.connect(c.destination);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.vol.music; this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
    // общая «подводная» реверберация
    this.verb = c.createConvolver();
    this.verb.buffer = this.impulse(3.2, 2.6);
    const verbGain = c.createGain(); verbGain.gain.value = 0.55;
    this.verb.connect(verbGain); verbGain.connect(this.master);
    this.startAmbient();
    if (this.seaWanted) this.seaMode(true);
  }

  impulse(sec, decay) {
    const c = this.ctx, len = c.sampleRate * sec;
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // Эмбиент Колыбели: тёплый гул, медленные переливы аккордов, шум воды.
  startAmbient() {
    const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0.0;
    out.gain.linearRampToValueAtTime(0.5, c.currentTime + 4);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
    lp.connect(out); out.connect(this.musicBus); out.connect(this.verb);
    this.ambLP = lp;
    this.ambOut = out;
    // гул
    const drones = [55, 82.4, 110];
    for (const f of drones) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = 0.11;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.07;
      const lg = c.createGain(); lg.gain.value = 0.05;
      lfo.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(lp); o.start(); lfo.start();
    }
    // шум воды
    const noise = c.createBufferSource();
    const nb = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const nd = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; nd[i] = last * 6; }
    noise.buffer = nb; noise.loop = true;
    const ng = c.createGain(); ng.gain.value = 0.18;
    noise.connect(ng); ng.connect(lp); noise.start();
    // медленные аккорды-переливы
    const chords = [[220, 277.2, 329.6, 440], [196, 246.9, 293.7, 392], [174.6, 220, 261.6, 349.2], [196, 261.6, 329.6, 392]];
    let k = 0;
    const playChord = () => {
      if (!this.ctx) return;
      const now = c.currentTime;
      const ch = chords[k++ % chords.length];
      ch.forEach((f, i) => {
        const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine';
        o.frequency.value = f * ({ edge: 0.5, sea: 0.75 }[this.zone] || 1) * (1 + (Math.random() - 0.5) * 0.004);
        const g = c.createGain(); g.gain.value = 0;
        g.gain.linearRampToValueAtTime(0.035, now + 3 + i * 0.4);
        g.gain.linearRampToValueAtTime(0, now + 11);
        o.connect(g); g.connect(lp); g.connect(this.verb);
        o.start(now); o.stop(now + 11.5);
      });
      // редкий «колокольчик»
      if (Math.random() < 0.6) setTimeout(() => this.bell(ch[3] * 2, 0.03), 2000 + Math.random() * 4000);
    };
    playChord();
    this.chordTimer = setInterval(playChord, 9000);
  }

  // ---------- море (эпоха II) ----------
  // Глубокий гул, дыхание волн, пузырьки, далёкие голоса больших существ. Аккорды Колыбели
  // остаются, но тише и ниже. Зона меняет «глубину» звука.
  brown(sec) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = last * 6; }
    return b;
  }

  seaMode(on) {
    this.seaWanted = on;
    if (!this.ctx || !!this.sea === on) return;
    const c = this.ctx, now = c.currentTime;
    if (!on) {
      const s = this.sea; this.sea = null;
      s.out.gain.linearRampToValueAtTime(0, now + 2);
      clearTimeout(s.bubT); clearTimeout(s.callT);
      setTimeout(() => s.nodes.forEach((n) => { try { n.stop(); } catch {} }), 2500);
      this.ambOut.gain.linearRampToValueAtTime(0.5, now + 3);
      this.zone = 'golden';
      return;
    }
    this.ambOut.gain.linearRampToValueAtTime(0.16, now + 3);
    this.zone = 'sea';
    const out = c.createGain(); out.gain.value = 0; out.gain.linearRampToValueAtTime(0.6, now + 4);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.5;
    lp.connect(out); out.connect(this.musicBus); out.connect(this.verb);
    const nodes = [];
    // гул глубины
    const drone = c.createGain(); drone.gain.value = 0.09; drone.connect(lp);
    for (const f of [41.2, 61.7, 82.4]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.03 + Math.random() * 0.05;
      const lg = c.createGain(); lg.gain.value = 0.6;
      const g = c.createGain(); g.gain.value = 0.7;
      lfo.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(drone);
      o.start(); lfo.start(); nodes.push(o, lfo);
    }
    // волны: шум, который медленно накатывает и отступает
    const sw = c.createBufferSource(); sw.buffer = this.brown(6); sw.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 0.6;
    const swell = c.createGain(); swell.gain.value = 0.16;
    const sl = c.createOscillator(); sl.frequency.value = 0.075;
    const slg = c.createGain(); slg.gain.value = 0.12;
    sl.connect(slg); slg.connect(swell.gain);
    sw.connect(bp); bp.connect(swell); swell.connect(lp);
    sw.start(); sl.start(); nodes.push(sw, sl);
    // блики у поверхности: тонкий высокий шелест (только на мелководье)
    const sh = c.createBufferSource(); sh.buffer = this.brown(3); sh.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    const shine = c.createGain(); shine.gain.value = 0;
    sh.connect(hp); hp.connect(shine); shine.connect(out);
    sh.start(); nodes.push(sh);
    this.sea = { out, lp, drone, shine, nodes, zone: 'open' };
    // пузырьки
    const bubbles = () => {
      if (!this.sea) return;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const t = c.currentTime + i * (0.05 + Math.random() * 0.09);
        const o = c.createOscillator(); o.type = 'sine';
        const f0 = 380 + Math.random() * 500;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.6, t + 0.06);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.02 + Math.random() * 0.02, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        o.connect(g); g.connect(this.sfxBus); g.connect(this.verb); o.start(t); o.stop(t + 0.1);
      }
      const deep = this.sea.zone === 'abyss';
      this.sea.bubT = setTimeout(bubbles, (deep ? 3000 : 700) + Math.random() * (deep ? 5000 : 2200));
    };
    bubbles();
    // далёкий голос большого существа
    const call = () => {
      if (!this.sea) return;
      const deep = this.sea.zone === 'abyss' || this.sea.zone === 'bones';
      const t = c.currentTime, base = (deep ? 70 : 120) * (0.85 + Math.random() * 0.3);
      for (const [m, v] of [[1, 1], [2.01, 0.3], [3.02, 0.12]]) {
        const o = c.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(base * m, t);
        o.frequency.linearRampToValueAtTime(base * m * 1.25, t + 1.1);
        o.frequency.linearRampToValueAtTime(base * m * 0.7, t + 3.2);
        const vib = c.createOscillator(); vib.frequency.value = 4.5; const vg = c.createGain(); vg.gain.value = 2.5 * m;
        vib.connect(vg); vg.connect(o.frequency);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * v, t + 0.8); g.gain.linearRampToValueAtTime(0.0001, t + 3.4);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
        o.connect(f); f.connect(g); g.connect(this.musicBus); g.connect(this.verb);
        o.start(t); vib.start(t); o.stop(t + 3.5); vib.stop(t + 3.5);
      }
      this.sea.callT = setTimeout(call, (deep ? 18000 : 32000) + Math.random() * 25000);
    };
    this.sea.callT = setTimeout(call, 9000);
  }

  // зона моря: глубже — глуше и темнее
  seaZone(z) {
    const s = this.sea;
    if (!s || s.zone === z) return;
    s.zone = z;
    const now = this.ctx.currentTime;
    const f = { shallows: 1700, reef: 1300, kelp: 800, bones: 650, open: 1050, abyss: 340 }[z] || 1000;
    s.lp.frequency.linearRampToValueAtTime(f, now + 3);
    s.shine.gain.linearRampToValueAtTime(z === 'shallows' ? 0.022 : 0, now + 3);
    s.drone.gain.linearRampToValueAtTime(z === 'abyss' ? 0.2 : z === 'bones' ? 0.13 : 0.09, now + 3);
  }

  setZone(z) {
    if (!this.ctx || z === this.zone) return;
    this.zone = z;
    const f = { golden: 1100, meadow: 900, edge: 520, rift: 380 }[z] || 900;
    this.ambLP.frequency.linearRampToValueAtTime(f, this.ctx.currentTime + 3);
  }

  bell(freq, vol = 0.05) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    for (const [m, v] of [[1, 1], [2.76, 0.4], [5.4, 0.15]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m;
      const g = c.createGain(); g.gain.setValueAtTime(vol * v, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 3.5);
      o.connect(g); g.connect(this.musicBus); g.connect(this.verb); o.start(now); o.stop(now + 3.6);
    }
  }

  tone(freq, dur, type = 'sine', vol = 0.15, glide = 0, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, now);
    if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, now + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(this.sfxBus); g.connect(this.verb);
    o.start(now); o.stop(now + dur + 0.05);
  }

  eat(kind) {
    if (kind === 'algae') { this.tone(1200 + Math.random() * 300, 0.09, 'sine', 0.08, 1.6); this.tone(2400, 0.05, 'sine', 0.03, 1.2, 0.03); }
    else { this.tone(700 + Math.random() * 200, 0.12, 'triangle', 0.09, 2.2); }
  }
  dnaFull() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.07, 1, i * 0.09)); }
  mutate() { this.tone(180, 1.4, 'sine', 0.14, 3.2); this.tone(360, 1.2, 'triangle', 0.05, 3.0, 0.1); this.bell(880, 0.05); }
  grow() { this.tone(220, 0.9, 'sine', 0.12, 1.5); this.bell(660, 0.05); }
  hurt() { this.tone(90, 0.3, 'sine', 0.25, 0.5); }
  dash() { this.tone(300, 0.25, 'triangle', 0.06, 0.3); }
  bite() { this.tone(140, 0.12, 'square', 0.05, 0.6); this.tone(420, 0.06, 'triangle', 0.05, 0.5, 0.02); }
  kill() { this.tone(260, 0.5, 'sine', 0.1, 0.4); this.bell(523, 0.03); }
  ink() { this.tone(90, 0.6, 'sawtooth', 0.04, 0.5); }
  slip() { this.tone(900, 0.2, 'sine', 0.05, 0.5); }
  suck() { this.tone(200, 0.4, 'sine', 0.06, 1.5); }
  divide() { this.tone(330, 0.6, 'sine', 0.1, 1.5); this.tone(440, 0.5, 'sine', 0.06, 1.5, 0.15); this.bell(990, 0.04); }
  death() { this.tone(220, 2.2, 'sine', 0.12, 0.35); this.tone(110, 2.5, 'triangle', 0.06, 0.5, 0.2); }
  kinLost() { this.tone(392, 0.8, 'sine', 0.08, 0.6); this.tone(311, 1.0, 'sine', 0.06, 0.6, 0.25); }
  // Чертог Корней: музыкальная шкатулка и скрип дерева, эмбиент мира приглушён
  hallMusic(on) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.linearRampToValueAtTime(on ? this.vol.music * 0.25 : this.vol.music, now + 1.5);
    clearInterval(this.boxTimer);
    if (!on) return;
    const notes = [659.3, 784, 880, 784, 659.3, 587.3, 523.3, 587.3];
    const play = () => {
      notes.forEach((f, i) => {
        const t = c.currentTime + i * 0.42;
        for (const [m, v] of [[1, 1], [3.01, 0.25], [5.2, 0.08]]) {
          const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
          const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 * v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
          o.connect(g); g.connect(this.sfxBus); g.connect(this.verb); o.start(t); o.stop(t + 1.7);
        }
      });
      // скрип дерева
      const n = c.createOscillator(); n.type = 'sawtooth'; n.frequency.setValueAtTime(70, c.currentTime + 2);
      n.frequency.linearRampToValueAtTime(52, c.currentTime + 2.8);
      const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, c.currentTime + 2); ng.gain.linearRampToValueAtTime(0.02, c.currentTime + 2.3); ng.gain.linearRampToValueAtTime(0.0001, c.currentTime + 2.9);
      const lp = c.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 400; lp.Q.value = 3;
      n.connect(lp); lp.connect(ng); ng.connect(this.sfxBus); n.start(c.currentTime + 2); n.stop(c.currentTime + 3);
    };
    play();
    this.boxTimer = setInterval(play, 7000);
  }

  // многоголосый шёпот Скверны
  whisper(sec = 4) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    for (let v = 0; v < 4; v++) {
      const src = c.createBufferSource();
      const buf = c.createBuffer(1, c.sampleRate * sec, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / c.sampleRate * (5 + v * 2.3)));
      src.buffer = buf;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + v * 500; bp.Q.value = 6;
      bp.frequency.linearRampToValueAtTime(600 + v * 300, now + sec);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.06, now + sec * 0.3); g.gain.linearRampToValueAtTime(0.0001, now + sec);
      src.connect(bp); bp.connect(g); g.connect(this.sfxBus); g.connect(this.verb);
      src.start(now + v * 0.15);
    }
  }

  // тихий скрип огромного дерева
  creak() {
    this.tone(62, 1.6, 'sawtooth', 0.035, 0.7);
    this.tone(47, 2.2, 'sawtooth', 0.025, 1.15, 0.5);
    this.tone(88, 0.9, 'triangle', 0.02, 0.8, 1.4);
  }

  click() { this.tone(900, 0.05, 'sine', 0.05, 1.1); }

  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master;
    this.musicBus.gain.value = this.vol.music;
    this.sfxBus.gain.value = this.vol.sfx;
  }
}
