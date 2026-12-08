// Мутации: правила выпадения и влияние на показатели.
import { filterByPath, forkOffer, forkNote } from './paths.js';

// Скрытые склонности рода (закон 3). Ключи совпадают с полем "aff" в data/mutations.json.
export const AFFINITIES = ['predator', 'herbivore', 'parasite', 'strength', 'agility', 'endurance', 'light', 'mind', 'pack', 'coldblood', 'blight', 'roots'];

// Какие мутации чаще выпадают при той или иной склонности
const AFF_FAVOURS = {
  predator: ['jaw', 'sharp_jaw', 'spikes'],
  herbivore: ['chloroplasts', 'dense', 'vacuole'],
  parasite: ['sucker', 'acid'],
  agility: ['flagellum', 'cilia', 'dash', 'slime'],
  endurance: ['dense', 'longlife', 'spikes'],
  light: ['glow', 'chloroplasts', 'eyespot'],
  mind: ['eyespot', 'kin'],
  pack: ['kin', 'vacuole', 'cilia'],
  coldblood: ['cold', 'slime'],
};

export class MutationBook {
  constructor(data) {
    this.data = data;
    this.byId = Object.fromEntries(data.list.map((m) => [m.id, m]));
  }

  count(owned, id) { return owned.filter((x) => x === id).length; }

  available(owned) {
    const circle2 = owned.length >= this.data.unlockCircle2After;
    return this.data.list.filter((m) => {
      if (m.circle === 2 && !circle2) return false;
      if (this.count(owned, m.id) >= (m.max || 1)) return false;
      if (m.requires && !owned.includes(m.requires)) return false;
      return true;
    });
  }

  // Три карточки. Склонности влияют на шансы; хотя бы одна мирная.
  roll(owned, affinities, rng) {
    // развилка пути рода идёт первой и целиком
    const fork = forkOffer(owned, this.byId);
    const mark = (m) => ({ ...m, fork: forkNote(m.id, owned) });
    const pool = filterByPath(this.available(owned), owned);
    if (fork) {
      const picks = fork.map(mark);
      // у паразита одна ветка: добираем обычными мутациями
      const rest = pool.filter((m) => !fork.includes(m) && !m.fork);
      while (picks.length < 3 && rest.length) picks.push(rest.splice(Math.floor(rng.float(0, rest.length - 0.001)), 1)[0]);
      return picks;
    }
    if (pool.length === 0) return [];
    const weight = (m) => {
      let w = m.circle === 2 ? 1.2 : 1;
      for (const [aff, list] of Object.entries(AFF_FAVOURS)) {
        if (list.includes(m.id)) w += (affinities[aff] || 0) * 0.12;
      }
      return w;
    };
    const picks = [];
    const left = pool.slice();
    while (picks.length < 3 && left.length) {
      const total = left.reduce((s, m) => s + weight(m), 0);
      let r = rng.float(0, total);
      let chosen = left[0];
      for (const m of left) { r -= weight(m); if (r <= 0) { chosen = m; break; } }
      picks.push(chosen);
      left.splice(left.indexOf(chosen), 1);
    }
    if (!picks.some((m) => m.kind === 'peace')) {
      const peace = left.find((m) => m.kind === 'peace');
      if (peace) picks[2] = peace;
    }
    return picks;
  }

  // Собирает итоговые модификаторы из списка мутаций
  stats(owned) {
    const s = { speed: 0, turn: 0, shell: 0, bite: 0, hunger: 0, photo: 0, view: 0, reserve: 0, thorns: 0, dash: 0, glow: 0, sucker: 0, acid: 0, slip: 0, life: 0, kin: 0, cold: 0 };
    for (const id of owned) {
      const m = this.byId[id];
      if (!m) continue;
      for (const [k, v] of Object.entries(m.fx)) s[k] = (s[k] || 0) + v;
    }
    return s;
  }
}
