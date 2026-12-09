import * as THREE from 'three';

// Сюжетные моменты эпизода 1, которые идут прямо в игре, без остановки.
// Сейчас: сценка К-02 «Соседи» и реплики основателей родов.

const COLORS = { garr: '#ff8a6a', silve: '#e8ecff', ardan: '#8fc4ff', tzarra: '#9ff0a0' };
const NAMES = { garr: 'Гарр', silve: 'Сильвэ', ardan: 'Ардан', tzarra: 'Тзарра' };

export class Director {
  constructor({ lines, eco, player, bubbles, hud, audio, rng }) {
    Object.assign(this, { lines, eco, player, bubbles, hud, audio, rng });
    this.flags = {};
    this.queue = [];
    this.lastSay = {};
    this.time = 0;
    this.tzarraSaidGen = 0;

    eco.on('shove', (c) => {
      if (c.key !== 'garr') return;
      if (!this.flags.garrLine) { this.flags.garrLine = true; this.say(c, this.lines.neighbors.garr, 0); }
      else this.say(c, this.rng.pick(this.relLines('garr')), 6);
    });
    eco.on('ardanShows', (c) => this.say(c, this.rng.pick(this.relLines('ardan')), 10));
    eco.on('tzarraNear', (c) => {
      if (this.tzarraSaidGen === this.player.lineage.generation) return;
      this.tzarraSaidGen = this.player.lineage.generation;
      const pool = [...this.lines.tzarra.any, ...(this.player.lineage.generation >= 2 ? this.lines.tzarra.gen2 : [])];
      this.say(c, this.rng.pick(pool), 0, 4.5);
    });
    eco.on('bitFounder', (c) => this.say(c, this.lines.founderBitten[c.key], 8));
  }

  // слова зависят от того, как Дом относится к роду
  relLines(key) {
    const v = this.player?.lineage?.rel?.[key] || 0;
    const by = this.lines.byRel?.[key];
    if (!by) return this.lines[key];
    return v <= -50 ? by.feud : v <= -15 ? by.grudge : v >= 15 ? by.debt : by.neutral;
  }

  say(c, text, minGap = 4, sec = 3.6) {
    if (this.time - (this.lastSay[c.key] || -99) < minGap) return;
    this.lastSay[c.key] = this.time;
    this.bubbles.say(c, NAMES[c.key] || c.name, text, COLORS[c.key]);
    this.audio.tone(c.key === 'garr' ? 160 : c.key === 'silve' ? 900 : c.key === 'ardan' ? 520 : 300, 0.25, 'sine', 0.05, 1.2);
  }

  at(delay, fn) { this.queue.push({ t: this.time + delay, fn }); }

  // точка в стороне от игрока, вне зоны обзора
  around(dist, angleOffset) {
    const p = this.player.pos;
    const h = this.player.heading + angleOffset;
    return { x: p.x + Math.sin(h) * dist, z: p.z + Math.cos(h) * dist };
  }

  startNeighbors() {
    this.flags.neighbors = true;
    const p = this.player;
    const garr = this.eco.spawnFounder('garr', this.around(11, Math.PI * 0.8), p.radiusFor(Math.min(3, p.size + 1)));
    garr.state = 'shove'; garr.cd = 4;
    this.at(1.2, () => { const s = this.eco.spawnFounder('silve', this.around(9, -Math.PI / 2), 0.62); s.wander.set(0, 0, 0); });
    this.at(2.8, () => {
      const a = this.eco.spawnFounder('ardan', this.around(7, Math.PI / 2), 0.6);
      a.cd = 10;
      this.at(1.4, () => this.say(a, this.lines.neighbors.ardan, 0, 4.5));
    });
    this.at(6.5, () => {
      const pos = this.around(5.5, 0);
      const t = this.eco.spawnFounder('tzarra', pos, 0.7);
      t.home.set(pos.x, 0, pos.z);
      this.at(1.6, () => { this.tzarraSaidGen = p.lineage.generation; this.say(t, this.lines.neighbors.tzarra, 0, 4.5); });
    });
  }

  update(dt) {
    this.time += dt;
    const p = this.player;
    // К-02: после первой мутации, когда клетка впервые выплывает из Золотого мелководья
    if (!this.flags.neighbors && p.lineage.mutations.length >= 1 && Math.hypot(p.pos.x, p.pos.z) > 35) this.startNeighbors();
    const due = this.queue.filter((q) => q.t <= this.time);
    this.queue = this.queue.filter((q) => q.t > this.time);
    for (const q of due) q.fn();
  }
}
