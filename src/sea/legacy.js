// Наследие Колыбели: каждая мутация клетки превращается в орган рыбы.
// organ — что выросло, effect — что это даёт в море. Так переход между эпохами логичен:
// ничего из выбранного в эпохе I не пропадает.

export const LEGACY = {
  jaw:          { organ: 'Челюсти с зубами',            effect: 'укус +3' },
  sharp_jaw:    { organ: 'Длинные клыки',               effect: 'укус +4, Тени прокусываются вдвое лучше' },
  flagellum:    { organ: 'Сильный хвостовой плавник',   effect: 'скорость +10%' },
  cilia:        { organ: 'Широкие грудные плавники',    effect: 'поворачивает резче' },
  dash:         { organ: 'Мощные мышцы хвоста',         effect: 'рывок восстанавливается быстрее' },
  dense:        { organ: 'Крепкая чешуя',               effect: 'оболочка +8' },
  spikes:       { organ: 'Ядовитые иглы на спине',      effect: 'кто кусает тебя — сам получает урон' },
  acid:         { organ: 'Жгучая кожа',                 effect: 'хищник, укусивший тебя, отпускает и уплывает' },
  slime:        { organ: 'Скользкая слизь',             effect: 'урон по тебе −25%' },
  eyespot:      { organ: 'Большие глаза',               effect: 'Тени видны на мини-карте издалека' },
  glow:         { organ: 'Светящиеся точки на боках',   effect: 'Тени замечают тебя с меньшего расстояния' },
  chloroplasts: { organ: 'Зелёные пятна-водоросли',     effect: 'на мелководье сытость восстанавливается сама' },
  vacuole:      { organ: 'Плавательный пузырь',         effect: 'голод медленнее' },
  sucker:       { organ: 'Присоска у рта',              effect: 'присосаться к крупной рыбе (W)' },
  longlife:     { organ: 'Долгая жизнь',                effect: 'жизнь +20%, рыба крупнее' },
  kin:          { organ: 'Зов родни',                   effect: 'мальки держатся рядом (скоро)' },
  cold:         { organ: 'Холодная кровь',              effect: 'бездна не страшна (скоро)' },
};

// считает бонусы рыбы по мутациям рода
export function legacyStats(muts) {
  const has = (id) => muts.filter((m) => m === id).length;
  return {
    bite: has('jaw') * 3 + has('sharp_jaw') * 4,
    pierce: has('sharp_jaw') ? 2 : 1,
    speed: 1 + has('flagellum') * 0.1,
    turn: 1 + has('cilia') * 0.6,
    dashCd: has('dash') ? 2 : 3,
    shell: has('dense') * 8,
    thorns: has('spikes') ? 5 : 0,
    acid: has('acid') > 0,
    armor: has('slime') ? 0.75 : 1,
    sight: has('eyespot') ? 1.8 : 1,
    hidden: has('glow') ? 0.7 : 1,
    photo: has('chloroplasts') > 0,
    hunger: has('vacuole') ? 0.7 : 1,
    sucker: has('sucker') > 0,
    life: 1 + has('longlife') * 0.2,
    big: has('longlife') ? 1.1 : 1,
  };
}
