// Летопись жизни: что клетка сделала за жизнь, и сводка для Книги Рода (план эпизода 1, раздел 8).

const ORDINALS = ['', 'первая', 'вторая', 'третья', 'четвёртая', 'пятая', 'шестая', 'седьмая', 'восьмая', 'девятая', 'десятая',
  'одиннадцатая', 'двенадцатая', 'тринадцатая', 'четырнадцатая', 'пятнадцатая', 'шестнадцатая', 'семнадцатая', 'восемнадцатая', 'девятнадцатая', 'двадцатая'];
export const ordinal = (n) => ORDINALS[n] || `${n}-я`;

// как называется мутация в сводке («отрастила …»)
const MUT_ACC = {
  flagellum: 'жгутик', cilia: 'реснички', dense: 'плотную оболочку', jaw: 'челюсть', chloroplasts: 'хлоропласты', eyespot: 'глазок',
  vacuole: 'вакуоль-запас', spikes: 'шипы', dash: 'второй жгутик', glow: 'свечение', sharp_jaw: 'острую челюсть', sucker: 'присоску',
  acid: 'кислотную оболочку', slime: 'слизь', longlife: 'золотое сердце', kin: 'узор родни', cold: 'холодную оболочку',
};
// прилагательное для имени по облику
const MUT_ADJ = {
  glow: 'Мерцающая', spikes: 'Колючая', chloroplasts: 'Зелёная', flagellum: 'Быстрая', cilia: 'Ворсистая', dense: 'Крепкая',
  acid: 'Жгучая', slime: 'Скользкая', eyespot: 'Зоркая', vacuole: 'Полная', kin: 'Пятнистая', cold: 'Холодная',
  longlife: 'Тёплая', sucker: 'Липкая', jaw: 'Клыкастая', sharp_jaw: 'Клыкастая', dash: 'Стремительная',
};
const NOUNS = ['Капля', 'Нить', 'Искра', 'Тень', 'Росинка', 'Волна', 'Пылинка', 'Звёздочка', 'Бусина', 'Песчинка'];
const ZONE_LOC = { golden: 'в Золотом мелководье', meadow: 'на Водорослевых лугах', edge: 'у Тёмной кромки', rift: 'у края Разлома' };
const KILLER = {
  'Хваталка': (z) => `Съедена хваталкой ${z}`,
  'Чернильник': (z) => `Загрызена чернильником ${z}`,
  'Колючник': (z) => `Ужалена колючником ${z}`,
  'Родня: Гарра': (z) => `Загрызена багровой роднёй Гарров ${z}`,
  'Пожиратель': (z) => `Съедена Пожирателем ${z}`,
};
const KILLED_ACC = { grabber: 'хваталку', inker: 'чернильника', thorn: 'колючника', bubbler: 'пузырника' };

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

export class LifeLog {
  constructor(generation, isFirstOfLine) {
    this.generation = generation;
    this.first = isFirstOfLine;
    this.t = 0;
    this.ate = { algae: 0, spark: 0, meat: 0 };
    this.kills = {};
    this.mutations = [];
    this.firstOfLine = [];
    this.bites = 0;
    this.divisions = 0;
    this.daughtersLost = 0;
    this.maturity = false;
    this.escapes = 0;
    this.shoved = 0;
    this.nearArdan = 0;
    this.sawNeighbors = false;
    this.protectedDaughter = false;
    this.lowSince = -1;
  }
  get totalKills() { return Object.values(this.kills).reduce((a, b) => a + b, 0); }
}

// Собирает сводку. ctx: { player, daughtersAlive, relatives, zone, book }
export function buildSummary(log, ctx, rng) {
  const p = ctx.player;
  const muts = p.lineage.mutations;
  // имя по облику
  let name;
  if (log.first) name = 'Первая';
  else if (p.trait && p.trait.fx.golden) name = 'Золотая';
  else {
    const candidates = muts.slice(-3).reverse().map((m) => MUT_ADJ[m]).filter(Boolean);
    const adj = candidates.length ? candidates[Math.floor(rng.next() * candidates.length)] : rng.pick(['Тихая', 'Светлая', 'Малая']);
    name = rng.chance(0.55) ? `${adj} ${rng.pick(NOUNS)}` : adj;
  }

  // прозвище
  const lifeFrac = p.age / p.life;
  const epithets = [];
  if (p.deathCause === 'age') epithets.push([5, 'Старица']);
  if (p.deathCause === 'frozen') epithets.push([9, 'Застывшая']);
  if ((log.kills.grabber || 0) >= 2) epithets.push([9, 'Пожирательница Хваталок']);
  if (log.totalKills >= 10) epithets.push([8, 'Зубастая']);
  if (ctx.daughtersAlive >= 3 && log.daughtersLost === 0) epithets.push([7, 'Мать Многих']);
  if (log.escapes >= 3) epithets.push([7, 'Беглянка']);
  if (log.shoved >= 5) epithets.push([4, 'Обида Гарра']);
  if (log.nearArdan >= 60) epithets.push([4, 'Подруга Ардана']);
  if (lifeFrac < 0.2 && p.deathCause !== 'age') epithets.push([6, 'Недолгая']);
  if (log.bites === 0 && lifeFrac > 0.3) epithets.push([3, 'Тихая']);
  epithets.sort((a, b) => b[0] - a[0]);
  let epithet = epithets.length && !name.includes(epithets[0][1]) ? epithets[0][1] : '';
  if (epithet === 'Тихая' && name === 'Тихая') epithet = '';
  const fullName = epithet ? `${name} ${epithet}` : name;

  // как прожила и как умерла
  const span = p.deathCause === 'age' || lifeFrac > 0.75 ? 'Прожила полную жизнь' : lifeFrac > 0.35 ? 'Прожила полжизни' : 'Прожила недолго';
  const loc = ZONE_LOC[ctx.zone] || '';
  let death;
  if (p.deathCause === 'age') death = `Угасла от старости ${loc}`;
  else if (p.deathCause === 'hunger') death = `Умерла от голода ${loc}`;
  else if (p.deathCause === 'frozen') death = 'Застыла в Скверне у Разлома';
  else if (p.lastHitBy && KILLER[p.lastHitBy]) death = KILLER[p.lastHitBy](loc);
  else death = `Погибла ${loc}`;

  // три главных дела
  const deeds = [];
  log.firstOfLine.forEach((m) => deeds.push([10, `Первой в роду отрастила ${MUT_ACC[m] || 'новое'}`]));
  log.mutations.filter((m) => !log.firstOfLine.includes(m)).forEach((m) => deeds.push([4, `Отрастила ${MUT_ACC[m] || 'новое'}`]));
  if (log.maturity) deeds.push([8, 'Достигла Зрелости']);
  if (log.kills.grabber) deeds.push([9, log.kills.grabber > 1 ? `Убила ${log.kills.grabber} ${plural(log.kills.grabber, 'хваталку', 'хваталки', 'хваталок')}` : 'Убила хваталку']);
  for (const k of ['inker', 'thorn']) if (log.kills[k]) deeds.push([6, `Одолела ${KILLED_ACC[k]}`]);
  if (log.totalKills >= 3) deeds.push([5, `Съела ${log.totalKills} ${plural(log.totalKills, 'клетку', 'клетки', 'клеток')}`]);
  if (log.protectedDaughter) deeds.push([8, 'Спасла дочь от хищника']);
  if (log.escapes) deeds.push([5, 'Ушла от хищника на последнем издыхании']);
  if (log.ate.algae >= 20) deeds.push([3, `Съела ${log.ate.algae} ${plural(log.ate.algae, 'водоросль', 'водоросли', 'водорослей')}`]);
  if (log.ate.spark >= 10) deeds.push([3, 'Охотилась на искорок']);
  if (log.divisions) deeds.push([4, log.divisions === 1 ? 'Разделилась однажды' : `Разделилась ${log.divisions} ${plural(log.divisions, 'раз', 'раза', 'раз')}`]);
  if (log.daughtersLost) deeds.push([6, log.daughtersLost > 1 ? `Потеряла ${log.daughtersLost} ${plural(log.daughtersLost, 'дочь', 'дочерей', 'дочерей')}` : 'Потеряла дочь']);
  if (log.sawNeighbors) deeds.push([7, 'Увидела соседей']);
  if (log.shoved >= 2) deeds.push([3, 'Не уступила Гарру']);
  if (log.nearArdan >= 30) deeds.push([3, 'Плавала рядом с Арданом']);
  if (!deeds.length) deeds.push([1, 'Искала свой путь'], [1, 'Плавала в тёплом свете']);
  deeds.sort((a, b) => b[0] - a[0]);
  const top = deeds.slice(0, 3).map((d) => d[1]);

  const n = ctx.daughtersAlive;
  const daughters = n === 0 ? 'Не оставила дочерей' : n === 1 ? 'Оставила дочь' : `Оставила ${['', '', 'двух', 'трёх'][n] || n} дочерей`;

  return {
    generation: log.generation,
    name: fullName,
    title: `${fullName}, ${ordinal(log.generation)} в Роде Безымянных`,
    lines: [`${span}. ${death}.`, top.join('. ') + '.', daughters + '.'],
    cause: p.deathCause,
    killer: p.lastHitBy,
    daughters: n,
    trait: p.trait ? p.trait.name : null,
  };
}

// реплика Странника к сводке
export function strannikLine(lines, summary, ctx, prev, rng) {
  const h = lines.hall;
  if (ctx.noHeirs) return ctx.relative ? h.relative : h.extinct;
  if (summary.cause === 'frozen' && h.frozen) return h.frozen;
  if (summary.killer === 'Пожиратель' && h.devourer) return h.devourer;
  if (ctx.houseKill && h.houseKill) return h.houseKill;
  if (ctx.succession && h.succession) return h.succession;
  if (summary.cause === 'shell' && summary.killer === 'Колючник') return h.thorn;
  if (summary.cause === 'shell' && summary.killer) return prev && prev.cause === 'shell' && prev.killer ? h.predatorAgain : h.predator;
  if (summary.cause === 'age') return h.age;
  if (summary.cause === 'hunger') return h.hunger;
  if (ctx.log.totalKills >= 10) return h.killer;
  if (ctx.log.bites === 0) return h.quiet;
  if (summary.daughters >= 3) return h.manyDaughters;
  if (summary.daughters === 1) return h.oneDaughter;
  return rng.pick(h.generic);
}
