// Путь рода: от первой клетки до народа. Две развилки в Колыбели решают, кем станет род.
// 1) Чем питаться: Челюсть (хищник) · Хлоропласты (свет и трава) · Присоска (паразит).
// 2) Как выживать — ветка внутри корня. Выбор закрывает соседние пути навсегда.

export const ROOTS = ['jaw', 'chloroplasts', 'sucker'];
export const BRANCHES = {
  jaw: { sharp_jaw: 'hunter', cold: 'cold' },
  chloroplasts: { glow: 'light', dense: 'vital', kin: 'flock' },
  sucker: { acid: 'parasite' },
};
const BRANCH_IDS = Object.values(BRANCHES).flatMap((b) => Object.keys(b));

export const ROOT_INFO = {
  jaw: { name: 'Хищник', short: 'хищник' },
  chloroplasts: { name: 'Свет и трава', short: 'свет и трава' },
  sucker: { name: 'Паразит', short: 'паразит' },
};
// во что вырастает каждая ветка
export const FORM_INFO = {
  hunter: { path: 'Сила', fish: 'Хищная рыба', land: 'бегун-хищник или засадный ящер', people: 'Орки' },
  cold: { path: 'Холод', fish: 'Морской змей', land: 'болотный змей или ледяной ящер', people: 'Тролли' },
  light: { path: 'Свет', fish: 'Удильщик', land: 'ночной охотник или светлячковый зверь', people: 'Эльфы' },
  vital: { path: 'Живучесть', fish: 'Панцирник', land: 'черепаха-гигант или броненосец', people: 'Тролли' },
  flock: { path: 'Стая', fish: 'Стайная рыба', land: 'стайный хищник или стадный зверь', people: 'Люди' },
  parasite: { path: 'Паразит', fish: 'Угорь-паразит', land: 'кровосос или падальщик', people: 'Нежить' },
};

// где сейчас род: корень, ветка, будущая форма
export function pathOf(owned) {
  const root = owned.find((id) => ROOTS.includes(id)) || null;
  const branch = root ? owned.find((id) => id in BRANCHES[root]) || null : null;
  return { root, branch, form: branch ? BRANCHES[root][branch] : null };
}

// убрать из пула всё, что закрыто выбором рода
export function filterByPath(pool, owned) {
  const { root, branch } = pathOf(owned);
  return pool.filter((m) => {
    if (ROOTS.includes(m.id)) return !root || m.id === root; // другие корни закрыты
    if (BRANCH_IDS.includes(m.id)) {
      if (!root || !(m.id in BRANCHES[root])) return false; // ветка не своего корня
      if (branch && m.id !== branch) return false;          // соседняя ветка закрыта
    }
    return true;
  });
}

// подпись к карточке-развилке: что откроет и что закроет
export function forkNote(id, owned) {
  const { root } = pathOf(owned);
  if (!root && ROOTS.includes(id)) {
    const others = ROOTS.filter((r) => r !== id).map((r) => `«${ROOT_INFO[r].name}»`).join(' и ');
    return `Развилка: путь «${ROOT_INFO[id].name}». Пути ${others} закроются навсегда`;
  }
  if (root && BRANCHES[root][id]) {
    const f = FORM_INFO[BRANCHES[root][id]];
    const sib = Object.entries(BRANCHES[root]).filter(([b]) => b !== id).map(([, k]) => FORM_INFO[k].path);
    return `Развилка: путь «${f.path}» — в море станешь: ${f.fish}` + (sib.length ? `. Закроется: ${sib.join(', ')}` : '');
  }
  return '';
}

// какую развилку предложить сейчас (или null — обычный выбор)
export function forkOffer(owned, byId) {
  const { root, branch } = pathOf(owned);
  if (!root) return ROOTS.map((id) => byId[id]);
  if (!branch && owned.length >= 2) return Object.keys(BRANCHES[root]).map((id) => byId[id]);
  return null;
}

// строка «Путь рода» для Чертога и паузы
export function pathLine(owned) {
  const { root, branch, form } = pathOf(owned);
  if (!root) return 'Путь рода ещё не выбран: первая мутация решит, чем род питается';
  if (!branch) return `Путь рода: ${ROOT_INFO[root].name} → развилка впереди`;
  const f = FORM_INFO[form];
  return `Путь рода: ${ROOT_INFO[root].name} → ${f.path} → в море: ${f.fish} → народ: ${f.people}`;
}
