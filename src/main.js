import * as THREE from 'three';
import { Renderer, QUALITY, pickDefaultQuality } from './render/renderer.js';
import { Cradle, zoneAt } from './world/cradle.js';
import { Food } from './world/food.js';
import { Effects } from './world/effects.js';
import { Player } from './creatures/player.js';
import { MutationBook } from './evolution/mutations.js';
import { FollowCamera } from './core/camera.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { Rng } from './core/random.js';
import { Hud } from './ui/hud.js';
import { MutationCards } from './ui/cards.js';
import { Ecosystem } from './world/ecosystem.js';
import { Bubbles } from './ui/bubbles.js';
import { Director } from './story/director.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('evo.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('evo.' + k, JSON.stringify(v)); } catch { /* хранилище недоступно */ } },
};
const debug = location.hash.includes('debug');

function setLoad(p, note) { $('loadFill').style.width = Math.round(p * 100) + '%'; if (note) $('loadNote').textContent = note; }

async function boot() {
  setLoad(0.1, 'Мир пробуждается…');
  const [mutationsData, creaturesData, lines] = await Promise.all(['data/mutations.json', 'data/creatures.json', 'data/lines/ep01.json'].map((u) => fetch(u).then((r) => r.json())));
  const book = new MutationBook(mutationsData);

  const qualityName = store.get('quality', pickDefaultQuality());
  const renderer = new Renderer($('game'), qualityName);
  const scene = new THREE.Scene();
  const camera = new FollowCamera();
  renderer.setup(scene, camera.object);
  setLoad(0.35, 'Поднимается дно…');
  await new Promise((r) => setTimeout(r, 30));

  const cradle = new Cradle(scene, QUALITY[qualityName]);
  setLoad(0.65, 'Прорастают водоросли…');
  await new Promise((r) => setTimeout(r, 30));
  const food = new Food(scene, cradle);
  const effects = new Effects(scene);
  const ecosystem = new Ecosystem(scene, creaturesData, effects, food);
  const player = new Player(scene, book);
  player.body.object.visible = false;
  const hud = new Hud();
  const input = new Input($('game'), { joyBase: $('joyBase'), joyKnob: $('joyKnob') });
  hud.touch = input.touch;
  const audio = new Audio();
  audio.setVolumes({ master: store.get('volume', 0.8) });
  const cards = new MutationCards();
  const rng = new Rng(Date.now() % 100000);
  const bubbles = new Bubbles();
  const director = new Director({ lines, eco: ecosystem, player, bubbles, hud, audio, rng });
  const once = {};
  const onceHint = (k, text, sec = 6) => { if (once[k]) return; once[k] = true; hud.showHint(text, sec); };
  ecosystem.on('playerHurt', (c) => {
    audio.hurt(); camera.shake = 0.55;
    if (c.key === 'grabber') onceHint('grabber', 'Хваталки охотятся на маленьких. Уплывай к золотому свету — туда они не суются', 7);
    if (c.key === 'inker') onceHint('inker', 'В водорослях прячутся чернильники. Свечение их отпугивает', 7);
    if (c.key === 'thorn') onceHint('thorn', 'Колючники жалят при касании. Их ест только острая челюсть или кислота', 7);
  });
  ecosystem.on('playerBite', () => audio.bite());
  ecosystem.on('killed', (c, by) => { if (by === player) { player.kills++; audio.kill(); onceHint('meat', 'Останки — тоже еда. Подбери их', 5); } });
  ecosystem.on('ink', () => audio.ink());
  ecosystem.on('slip', () => { audio.slip(); effects.burst(player.pos, '#d0fff8', 10, 3, 0.3); });

  setLoad(0.9, 'Источник светится…');
  // прогреваем шейдеры одним кадром
  renderer.render(0);
  setLoad(1, '');

  // ---------- состояние ----------
  const S = { mode: 'title', time: 0, paused: false, choosing: false, lifeEnded: false, tut: { moved: 0, step: 0, eaten: 0 }, lastZone: 'golden', riftWarned: 0, edgeWarned: false };

  input.on('zoom', (d) => camera.addZoom(d));

  // ---------- титульный экран ----------
  $('loading').classList.add('hidden');
  $('title').classList.remove('hidden');
  let titleT = 0;
  const titleDummy = { pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(), dead: true, radius: 0.01, size: 1, mod: {}, lineage: { mutations: [] }, body: { state: {} }, hurt() {}, radiusFor: () => 0.6 };

  // на телефоне: во весь экран и горизонтально (где браузер это разрешает)
  async function goLandscape() {
    if (!input.touch) return;
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    } catch { /* браузер не разрешил — останется подсказка «Поверни телефон» */ }
  }
  const portraitQuery = matchMedia('(orientation: portrait) and (pointer: coarse)');
  const isPortrait = () => portraitQuery.matches;

  $('btnStart').addEventListener('click', () => {
    goLandscape();
    audio.start();
    audio.click();
    startGame();
  });

  function startGame() {
    $('title').classList.add('hidden');
    S.mode = 'fadeIn';
    S.fadeT = 0;
    player.body.object.visible = true;
    camera.snap(player.pos);
    hud.show(true);
    setTimeout(() => hud.toast('Колыбель', 3), 600);
    setTimeout(() => hud.showHint(input.touch ? 'Веди пальцем по экрану, чтобы плыть' : 'Плыви: WASD или зажми мышь', 7), 2600);
  }

  // ---------- еда ----------
  function onEat(kind, f, at) {
    const grew = player.feed(f);
    effects.burst(at, kind === 'algae' ? '#8dff9a' : '#ffe39a', 10, 2.5, 0.3);
    audio.eat(kind);
    S.tut.eaten++;
    if (S.tut.step === 1 && S.tut.eaten >= 1) { S.tut.step = 2; hud.showHint('Каждая еда наполняет ДНК внизу экрана', 6); }
    if (grew) {
      audio.grow();
      effects.ring(player.pos, '#ffd88a', 46, 7, 0.55);
      camera.shake = 0.3;
      hud.toast(player.size === 3 ? 'Зрелость' : 'Ты выросла', 2.4);
      if (player.size === 3) setTimeout(() => hud.toast('«Посмотри на себя. Ты больше, чем была.»', 4, true), 2600);
    }
  }

  // ---------- мутации ----------
  function offerMutation() {
    const opts = book.roll(player.lineage.mutations, player.lineage.affinities, rng);
    if (!opts.length) { player.dna = 0; return; }
    S.choosing = true;
    hud.hideHint();
    audio.dnaFull();
    setTimeout(() => {
      cards.open(opts, player.lineage.mutations, (m) => {
        S.choosing = false;
        player.dna = 0;
        player.addMutation(m.id);
        audio.mutate();
        effects.ring(player.pos, '#7ff7ff', 50, 6, 0.6);
        effects.burst(player.pos, '#ffffff', 26, 4, 0.4, 1.2);
        const first = player.lineage.mutations.length === 1;
        if (first) setTimeout(() => hud.toast('«Вот оно. Перемена. Ты становишься кем-то.»', 4.5, true), 700);
        if (m.id === 'dash') setTimeout(() => hud.showHint(input.touch ? 'Новая кнопка справа — рывок' : 'Пробел — рывок', 6), 900);
        if (m.id === 'jaw') setTimeout(() => hud.showHint('С челюстью можно кусать клетки: плыви прямо на них', 6), 900);
        if (m.id === 'sucker') setTimeout(() => hud.showHint(input.touch ? 'Кнопка присоски — прилипнуть к клетке крупнее себя' : 'Q — прилипнуть к клетке крупнее себя', 6), 900);
      });
    }, 450);
  }

  // ---------- конец жизни (до шага 5 — упрощённо) ----------
  function endLife() {
    S.lifeEnded = true;
    const cause = { age: 'Угасла от старости.', hunger: 'Умерла от голода.', shell: player.lastHitBy ? `Погибла: ${player.lastHitBy}.` : 'Погибла.' }[player.deathCause] || '';
    $('lifeEndTitle').textContent = player.deathCause === 'age' ? 'Жизнь прожита' : 'Жизнь оборвалась';
    $('lifeEndText').textContent = `${cause} Поколение ${player.lineage.generation}. Мутаций в роду: ${player.lineage.mutations.length}.`;
    $('lifeEnd').classList.remove('hidden');
  }
  $('btnNextLife').addEventListener('click', () => {
    audio.click();
    $('lifeEnd').classList.add('hidden');
    player.lineage.generation++;
    player.newLife();
    player.pos.set(rng.float(-8, 8), 0, rng.float(-8, 8));
    player.vel.set(0, 0, 0);
    camera.snap(player.pos);
    S.lifeEnded = false;
    hud.toast(`Поколение ${player.lineage.generation}`, 2.5);
    setTimeout(() => hud.toast('«Ты вернулась. Другая — и та же.»', 4, true), 2700);
  });

  // ---------- пауза ----------
  function setPause(v) {
    S.paused = v;
    $('pause').classList.toggle('hidden', !v);
    if (v) {
      $('pauseMuts').textContent = player.lineage.mutations.map((id) => book.byId[id].name).join(', ') || 'нет';
      $('optQuality').value = store.get('quality', qualityName);
    }
  }
  $('btnPause').addEventListener('click', () => { audio.click(); setPause(true); });
  $('btnResume').addEventListener('click', () => { audio.click(); setPause(false); });
  $('optVol').value = store.get('volume', 0.8);
  $('optVol').addEventListener('input', (e) => { const v = +e.target.value; audio.setVolumes({ master: v }); store.set('volume', v); });
  $('optQuality').addEventListener('change', (e) => { store.set('quality', e.target.value); location.reload(); });
  $('btnDash').addEventListener('touchstart', (e) => { input.actions.dash = true; e.preventDefault(); }, { passive: false });
  $('btnDash').addEventListener('click', () => (input.actions.dash = true));
  $('btnSuck').addEventListener('touchstart', (e) => { input.actions.sucker = true; e.preventDefault(); }, { passive: false });
  $('btnSuck').addEventListener('click', () => (input.actions.sucker = true));

  if (debug) {
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyG') player.dna = player.dnaNeed;
      if (e.code === 'KeyF') player.feed({ satiety: 30, dna: 0, growth: 40 });
      if (e.code === 'KeyK') player.hurt(999, 'отладка');
      if (e.code === 'KeyT') player.age = player.life * 0.8;
    });
  }

  addEventListener('resize', () => { renderer.resize(); cradle.resize(); effects.resize(); });

  // ---------- цикл ----------
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    S.time += dt;

    if (input.consume('pause') && S.mode === 'play' && !S.choosing && !S.lifeEnded) setPause(!S.paused);
    const frozen = S.paused || S.choosing || S.lifeEnded || (S.mode !== 'title' && isPortrait());
    const wdt = frozen ? 0 : dt;

    if (S.mode === 'title') {
      titleT += dt;
      const a = titleT * 0.05;
      camera.cam.position.set(Math.sin(a) * 30, 15 + Math.sin(titleT * 0.2) * 2, Math.cos(a) * 30);
      camera.cam.lookAt(0, -4, 0);
      cradle.update(dt, new THREE.Vector3(camera.cam.position.x * 0.3, 0, camera.cam.position.z * 0.3));
      food.update(dt, null, () => {});
      ecosystem.update(dt, titleDummy);
    } else {
      if (S.mode === 'fadeIn') { S.fadeT += dt; renderer.fade = Math.max(0, 1 - S.fadeT / 1.6); if (S.fadeT > 1.6) S.mode = 'play'; }
      const move = input.update(camera.cam, player.pos);
      if (S.tut.step === 0 && move.lengthSq() > 0.01) {
        S.tut.moved += dt;
        if (S.tut.moved > 2.2) { S.tut.step = 1; hud.showHint('Плыви к зелёным огонькам — это еда', 7); }
      }
      const dashReq = input.consume('dash');
      if (input.consume('sucker') && !frozen && player.mod.sucker) {
        if (player.suck) player.suck = null;
        else {
          const t = ecosystem.suckTarget(player);
          if (t) { player.suck = t; player.suckT = 6; audio.suck(); }
          else hud.showHint('Подплыви вплотную к клетке крупнее себя', 3);
        }
      }
      if (!frozen) {
        const zone = zoneAt(player.pos.x, player.pos.z);
        const res = player.update(wdt, move, zone, dashReq);
        if (res.dashed) { audio.dash(); effects.burst(player.pos, '#bff6ff', 12, 3, 0.3); }
        if (res.pushed === 'rift' && S.time - S.riftWarned > 12) { S.riftWarned = S.time; hud.toast('«Слишком холодно. Ещё рано.»', 3.5, true); }
        if (zone !== S.lastZone) {
          S.lastZone = zone;
          audio.setZone(zone);
          if (zone === 'edge' && !S.edgeWarned) { S.edgeWarned = true; hud.toast('«Осторожно, маленькая искра.»', 3.5, true); }
        }
        ecosystem.update(wdt, player);
        director.update(wdt);
        food.update(wdt, { x: player.pos.x, z: player.pos.z, radius: player.radius, canEat: player.canEat, pull: true }, onEat);
        if (player.dna >= player.dnaNeed && !S.choosing) offerMutation();
        if (player.dead && !S.lifeEnded) endLife();
      } else {
        player.body.update(0.0001, player.vel, 0);
      }
      camera.update(dt, player.pos, player.vel);
      camera.baseDist = (8 + player.radius * 6 + (player.mod.view || 0) * 20) * (innerHeight < 520 ? 0.8 : 1);
      cradle.update(wdt || dt * 0.2, player.pos);
      hud.update(player, dt);
    }
    effects.update(frozen ? dt * 0.3 : dt);
    bubbles.update(frozen ? 0 : dt, camera.cam);
    cards.update(dt);
    renderer.render(S.time);
  }
  requestAnimationFrame(frame);
  window.__evo = { player, camera, cradle, food, renderer, S, scene, ecosystem, director };
}

boot().catch((e) => {
  console.error(e);
  $('loadNote').textContent = 'Не удалось запустить игру: ' + e.message;
});
