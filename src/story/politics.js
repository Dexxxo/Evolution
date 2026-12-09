// Политика Домов — общая для всех эпох, хранится в роду (lineage.politics).
// Характер Дома — это числа, по которым он поступает, а не только реплики:
// как он принимает подарки, за что уважает, как быстро забывает, верен ли союзу.
// Дома враждуют и дружат друг с другом, видят, с кем дружит игрок, сомневаются в его
// верности, вооружаются против сильного союза и сбиваются в коалиции.

export const KEYS = ['garr', 'silve', 'ardan', 'tzarra', 'morg'];

export const PERSONA = {
  // gift — сила подарка; respect — растёт отношение от силы; loyal — держится союза;
  // fickle — тянется к сильнейшему; arm — как быстро вооружается; treach — может предать
  garr:   { gift: 0.3, respect: 1, loyal: 0.85, fickle: 0.1, arm: 1.5, treach: 0, agg: 0.9, hostileBelow: 20 },
  silve:  { gift: 1.2, respect: 0, loyal: 0.7, fickle: 0.2, arm: 0.8, treach: 0, agg: 0.15, hostileBelow: -15 },
  ardan:  { gift: 1.5, respect: 0.3, loyal: 0.35, fickle: 0.8, arm: 1, treach: 0, agg: 0.3, hostileBelow: -15 },
  tzarra: { gift: 0.6, respect: 0.5, loyal: 0.95, fickle: 0.05, arm: 0.6, treach: 0, agg: 0.4, hostileBelow: -15 },
  morg:   { gift: 0.8, respect: 0.4, loyal: 0.15, fickle: 0.6, arm: 1.2, treach: 1, agg: 0.75, hostileBelow: -15 },
};

// старые счёты Домов между собой (из летописи): от −100 до 100
const START = {
  'garr|ardan': -55,  // Гарры охотятся на молодь Арданов
  'silve|morg': -65,  // свет и тьма
  'garr|silve': -20,
  'ardan|silve': 35,  // торгуют и дружат
  'ardan|morg': -25,
  'garr|tzarra': 15,  // Гарры уважают древнюю силу
  'garr|morg': 5,
  'silve|tzarra': 20,
  'ardan|tzarra': 10,
  'tzarra|morg': -10,
};
const pair = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export class Politics {
  // ctx: rel(k), change(k, d, why), power(k), playerPower(), title(k), plural(k),
  //      toast(t), news(t), say(k, t), time(), lines, betray(k)?
  constructor(lineage, ctx) {
    this.L = lineage;
    this.ctx = ctx;
    const P = (lineage.politics ||= {});
    if (!P.hh) { P.hh = {}; for (const [k, v] of Object.entries(START)) P.hh[pair(...k.split('|'))] = v; }
    P.trust ||= {};
    P.doubt ||= {};
    P.arming ||= {};
    P.coal ||= {};
    P.said ||= {};
    this.P = P;
    this.t = 2;
  }

  between(a, b) { return a === b ? 100 : this.P.hh[pair(a, b)] ?? 0; }
  shift(a, b, d) {
    if (a === b) return;
    const k = pair(a, b);
    this.P.hh[k] = Math.max(-100, Math.min(100, (this.P.hh[k] ?? 0) + d));
  }
  enemies(a) { return KEYS.filter((b) => b !== a && this.between(a, b) <= -30); }
  friends(a) { return KEYS.filter((b) => b !== a && this.between(a, b) >= 30); }
  // союзники игрока: дружба от 30
  allies() { return KEYS.filter((k) => this.ctx.rel(k) >= 30); }
  isArming(k) { return (this.P.arming[k] || 0) > this.ctx.time(); }
  coalition(k) { return this.P.coal[k] || null; }

  // подарок: сколько он стоит в глазах этого Дома
  giftValue(key, base) {
    const C = this.ctx, pr = PERSONA[key];
    let v = base * pr.gift;
    // Гарры не берут подачек от слабых
    if (key === 'garr' && C.playerPower() < C.power('garr') * 0.6) v = 1;
    return Math.max(1, Math.round(v));
  }

  // уважение: игрок показал силу (убил хищника, Тень, вожака) — сильнее всего ценят Гарры
  respect(amount, near) {
    for (const k of KEYS) {
      const pr = PERSONA[k];
      if (!pr.respect || (near && !near(k))) continue;
      const d = Math.round(amount * pr.respect);
      if (d) this.ctx.change(k, d, 'respect');
    }
  }

  once(id) { if (this.P.said[id]) return false; this.P.said[id] = true; return true; }
  fill(s, o) { return s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? ''); }

  // игрок укусил рыбу Дома X: те, кто сомневался в его верности из-за X, довольны
  onBiteHouse(x) {
    for (const k of KEYS) {
      const d = this.P.doubt[k];
      if (d && d.vs === x) {
        delete this.P.doubt[k];
        this.ctx.change(k, 12, 'proof');
        this.P.trust[k] = Math.min(100, (this.P.trust[k] ?? 50) + 20);
        this.ctx.say(k, this.fill(this.ctx.lines.doubtWon[k], { ally: this.ctx.plural(x) }));
      }
    }
  }

  // ---------- раз в несколько секунд ----------
  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 5;
    const C = this.ctx, L = C.lines, now = C.time(), P = this.P;
    const allies = this.allies();
    const pPow = C.playerPower() + allies.reduce((s, k) => s + C.power(k) * 0.5, 0);
    for (const k of KEYS) {
      const pr = PERSONA[k], rel = C.rel(k);
      const trust = (P.trust[k] ??= 50);
      // 1) друг моего врага — мой враг
      const theirFoes = allies.filter((x) => x !== k && this.between(k, x) <= -30);
      if (theirFoes.length && rel < 30) {
        const x = theirFoes[0];
        C.change(k, -(1 + pr.loyal), 'enemyFriend');
        P.trust[k] = Math.max(0, trust - 2);
        if (this.once('ef' + k + x)) { const t = this.fill(L.enemyFriend[k], { ally: C.plural(x) }); C.say(k, t); C.news(`${C.plural(k)}: друг ${C.plural(x)} — наш враг`); }
      }
      // 2) сомнение в верности: игрок дружит и с нами, и с нашим врагом
      if (rel >= 30 && theirFoes.length) {
        const d = P.doubt[k];
        if (!d) {
          P.doubt[k] = { vs: theirFoes[0], until: now + 150 };
          const t = this.fill(L.doubt[k], { ally: C.plural(theirFoes[0]) });
          C.say(k, t); C.toast(this.fill(L.doubtToast, { house: C.plural(k), ally: C.plural(theirFoes[0]) }));
          C.news(`${C.plural(k)} сомневаются в твоей верности`);
        } else if (now > d.until) {
          delete P.doubt[k];
          if (C.rel(d.vs) >= 30) {
            C.change(k, -30, 'doubt');
            P.trust[k] = Math.max(0, trust - 30);
            C.say(k, this.fill(L.doubtLost[k], { ally: C.plural(d.vs) }));
            C.news(`${C.plural(k)} отвернулись: ты выбрала ${C.plural(d.vs)}`);
          }
        }
      } else if (P.doubt[k] && (rel < 30 || !theirFoes.includes(P.doubt[k].vs))) delete P.doubt[k];
      // 3) гонка вооружений: союз игрока сильнее — враги вооружаются
      const rival = rel < 0 || allies.some((x) => this.between(k, x) <= -30);
      if (rival && pPow > C.power(k) * 1.3) {
        if (!this.isArming(k)) {
          P.arming[k] = now + 240;
          C.news(this.fill(L.armingNews, { house: C.plural(k) }));
          if (this.once('arm' + k + Math.floor(now / 600))) C.toast(this.fill(L.armingToast[k], { house: C.plural(k) }));
        } else P.arming[k] = now + 240;
        // коалиция: ищут союзника против тебя среди тех, кто тебе не друг
        if (!P.coal[k]) {
          let best = null, bv = -30;
          for (const z of KEYS) {
            if (z === k || C.rel(z) >= 15 || allies.includes(z)) continue;
            const v = this.between(k, z);
            if (v > bv) { bv = v; best = z; }
          }
          if (best) {
            this.shift(k, best, 3 * pr.arm);
            if (this.between(k, best) >= 40) {
              P.coal[k] = best; P.coal[best] = k;
              const t = this.fill(L.coalition, { a: C.plural(k), b: C.plural(best) });
              C.toast(t); C.news(t);
            }
          }
        }
      }
      // коалиция распадается, если один из них подружился с игроком
      const cz = P.coal[k];
      if (cz && (C.rel(k) >= 30 || C.rel(cz) >= 30)) { delete P.coal[k]; delete P.coal[cz]; C.news(`Союз ${C.plural(k)} и ${C.plural(cz)} распался`); }
      // союзник коалиции против тебя тянет и второго
      if (P.coal[k] && C.rel(P.coal[k]) < 0 && rel > -40) C.change(k, -1, 'coalition');
      // 4) флюгер: Арданы и Морги тянутся к сильнейшему
      if (pr.fickle > 0.5) {
        let top = 0; for (const z of KEYS) if (z !== k) top = Math.max(top, C.power(z));
        if (pPow > top * 1.2 && rel < 40) C.change(k, Math.round(pr.fickle * 2), 'fickle');
        else if (pPow < top * 0.5 && rel > 0) C.change(k, -1, 'fickle');
      }
      // 5) предательство Моргов: союз с ними держится, пока ты сильна
      if (pr.treach && rel >= 30 && (pPow < C.power(k) * 0.8 || P.coal[k]) && Math.random() < 0.06) {
        C.change(k, -70, 'betray');
        P.trust[k] = 0;
        C.say(k, L.betray[k] || L.betray.any);
        C.toast(this.fill(L.betrayToast, { house: C.plural(k) }));
        C.news(`${C.plural(k)} предали тебя`);
        C.betray?.(k);
      }
      // 6) старые счёты медленно тянутся к исходным
      for (const z of KEYS) if (z > k) {
        const base = START[`${k}|${z}`] ?? START[`${z}|${k}`] ?? 0, v = this.between(k, z);
        if (Math.abs(v - base) > 1 && !(P.coal[k] === z)) this.shift(k, z, Math.sign(base - v) * 0.5);
      }
    }
  }

  // что даёт союз с Домом (от 30) — показывается в панели
  perk(key) { return this.ctx.rel(key) >= 30; }

  // строка для панели
  describe(key) {
    const C = this.ctx, L = C.lines, now = C.time();
    const foes = this.enemies(key).map((x) => C.plural(x));
    const frs = this.friends(key).map((x) => C.plural(x));
    const out = [];
    out.push(L.persona[key]);
    out.push(`Враги: ${foes.length ? foes.join(', ') : 'нет'}. Друзья: ${frs.length ? frs.join(', ') : 'нет'}.`);
    out.push(`Союз с ними даст: ${L.perk[key]}.`);
    const d = this.P.doubt[key];
    if (d) out.push(`Сомневаются в тебе из-за дружбы с ${C.pluralIns(d.vs)}: ${Math.max(0, Math.ceil(d.until - now))} с, чтобы доказать верность — укуси их рыбу или порви с ними.`);
    if (this.isArming(key)) out.push('Вооружаются: быстрее растят потомство и эволюционируют.');
    if (this.P.coal[key]) out.push(`В союзе с ${C.pluralIns(this.P.coal[key])} против тебя.`);
    return out;
  }
}
