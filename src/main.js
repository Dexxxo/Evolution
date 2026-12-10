import * as THREE from 'three';
import { Renderer, QUALITY, pickDefaultQuality } from './render/renderer.js';
import { Cradle, zoneAt, WORLD } from './world/cradle.js';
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
import { Hall } from './ui/hall.js';
import { LifeLog, buildSummary, strannikLine } from './dynasty/chronicle.js';
import { Prologue } from './story/prologue.js';
import { Episode2 } from './story/episode2.js';
import { Episode3, seaForm } from './story/episode3.js';
import { Minimap, HOUSE_COLORS } from './ui/minimap.js';
import { SeaGame } from './sea/seaGame.js';
import { SeaStory } from './sea/seaStory.js';
import { ABILITY } from './sea/abilities.js';
import { pathLine } from './evolution/paths.js';
import { LEGACY } from './sea/legacy.js';
import { FishBody } from './sea/fishBody.js';
import { DEV_R } from './creatures/devourer.js';
import { HOUSE_KEYS, HOUSE_TITLE, HOUSE_NAMES, relWord } from './world/houses.js';
import { Quests } from './story/quests.js';
import { CradleEvents } from './story/cradleEvents.js';
import { Juice } from './world/juice.js';
import { SeaFx } from './sea/fx.js';
import { Cutscenes } from './story/cutscenes.js';
import { Cine } from './ui/cine.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('evo.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('evo.' + k, JSON.stringify(v)); } catch { /* хранилище недоступно */ } },
};
const debug = location.hash.includes('debug');

function setLoad(p, note) { $('loadFill').style.width = Math.round(p * 100) + '%'; if (note) $('loadNote').textContent = note; }

async function boot() {
  setLoad(0.1, 'Мир пробуждается…');
  const [mutationsData, creaturesData, lines, traitsData, k00, lines2, lines3, seaMutData, lines4, bestiary, questsData, polLines] = await Promise.all(['data/mutations.json', 'data/creatures.json', 'data/lines/ep01.json', 'data/traits.json', 'data/cutscenes/k00.json', 'data/lines/ep02.json', 'data/lines/ep03.json', 'data/sea_mutations.json', 'data/lines/ep04.json', 'data/bestiary.json', 'data/quests.json', 'data/lines/politics.json'].map((u) => fetch(u).then((r) => r.json())));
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
  document.body.classList.toggle('touch', input.touch);
  // метка «плыть сюда», как в Warcraft
  input.on('moveTo', (pt) => {
    if (S.mode !== 'play') return;
    // щелчок по клетке — атаковать её (как правый щелчок по врагу в Warcraft)
    const c = ecosystem.creatureAt(pt.x, pt.z);
    if (c && player.mod.bite && ecosystem.canPlayerBite(player, c)) {
      S.attack = c; S.attackT = 3; input.target = null;
      effects.ring(c.pos, '#ff8a6a', 24, c.radius + 0.8, 0.35);
      return;
    }
    effects.ring(new THREE.Vector3(pt.x, player.pos.y - 0.2, pt.z), '#8dffb0', 24, 1.4, 0.35);
  });
  const audio = new Audio();
  const settings = Object.assign({ volume: 0.8, music: 0.7, sfx: 0.8, text: 'normal', vibrate: true, skip: false }, store.get('settings', {}));
  const applySettings = () => {
    audio.setVolumes({ master: settings.volume, music: settings.music, sfx: settings.sfx });
    document.documentElement.classList.toggle('text-large', settings.text === 'large');
    store.set('settings', settings);
  };
  applySettings();
  const buzz = (ms) => { if (settings.vibrate && input.touch) { try { navigator.vibrate?.(ms); } catch { /* нет вибрации */ } } };
  const cards = new MutationCards();
  const rng = new Rng(Date.now() % 100000);
  const bubbles = new Bubbles();
  const director = new Director({ lines, eco: ecosystem, player, bubbles, hud, audio, rng });
  const hall = new Hall();
  const cine = new Cine();
  const shadow = new Prologue(k00, renderer, audio);
  const cutscenes = new Cutscenes({ scene, camera, player, cradle, effects, audio, cine, renderer });
  const ep2 = new Episode2({ scene, eco: ecosystem, effects, food, cradle, hud, audio, bubbles, lines: lines2, rng, hooks: { scaleFound: () => playScaleVision(), climax: () => playEnding2() } });
  const sea = new SeaGame({ renderer, camera, input, hud, audio, quality: QUALITY[qualityName], broodLines: lines4.brood, houseLines: lines4.houses, polLines, bestiary, questsData: questsData.sea, hooks: { offerMutation: () => offerSeaMutation() } });
  const seaStory = new SeaStory({ sea, cine, audio, hud, lines: lines4, blocked: () => S.choosing || S.paused || S.mode !== 'play', onEpisodeDone: () => playEnding4() });
  const minimap = new Minimap($('minimap'), $('threatArrow'), $('dangerVignette'));
  const ep3 = new Episode3({ scene, eco: ecosystem, effects, cradle, hud, audio, bubbles, lines: lines3, rng, camera, houses: ep2.houses, hooks: { climax: () => playEnding3() } });
  const seen = new Set(store.get('seen', []));
  const markSeen = (id) => { seen.add(id); store.set('seen', [...seen]); };
  const shouldSkip = (id) => settings.skip && seen.has(id);
  const lineageBook = [];     // Книга Рода: сводки всех прожитых жизней
  let log = new LifeLog(1, true);
  const once = {};
  const onceHint = (k, text, sec = 6) => { if (once[k]) return; once[k] = true; hud.showHint(text, sec); };
  // ---------- сочность Колыбели: волны, вспышки, числа урона, заморозка кадра ----------
  const juice = new Juice(scene, effects);
  const cfxA = { camera, get p() { return player; }, world: { get time() { return S.time; } }, get fish() { return player.body; }, effects, audio, hud, hitstop: 0 };
  const cfx = new SeaFx(cfxA);
  ecosystem.on('playerHurt', (c) => {
    if (c?.pos) player.body.wound?.(c.pos, 0.9);
    audio.hurt(); camera.shake = 0.55; buzz(70);
    if (c.key === 'grabber') onceHint('grabber', 'Хваталки охотятся на маленьких. Уплывай к золотому свету — туда они не суются', 7);
    if (c.key === 'inker') onceHint('inker', 'В водорослях прячутся чернильники. Свечение их отпугивает', 7);
    if (c.key === 'thorn') onceHint('thorn', 'Колючники жалят при касании. Их ест только острая челюсть или кислота', 7);
  });
  ecosystem.on('weakBite', (c) => {
    const need = (c.def.needs || []).filter((n) => n !== 'jaw');
    const what = need.map((n) => n === 'size2' ? 'подрасти' : n.split('|').map((id) => book.byId[id]?.name || id).join(' или ')).join(' и ');
    onceHint('weak_' + c.key, `${c.name}: укус слабый, она крепкая. Чтобы прокусить как следует — ${what}`, 6);
  });
  ecosystem.on('playerBite', (c, dmg, full) => {
    audio.bite(); log.bites++;
    const dir = new THREE.Vector3(c.pos.x - player.pos.x, 0, c.pos.z - player.pos.z).normalize();
    cfx.dealt(c, dmg || 0, full ? 1 : 0.05, dir);
    juice.hit(c.pos, full ? '#ffffff' : '#b8c8d0', full ? Math.min(1, (dmg || 0) / 12) : 0.15);
    juice.punch(c.body?.object, full ? 0.32 : 0.12);
    if (full && dmg >= 2) c.body?.wound?.(player.pos, Math.min(1, 0.5 + dmg / 12));
    juice.punch(player.body.object, 0.14, 0.15);
    camera.shake = Math.max(camera.shake, full ? 0.18 : 0.06);
    if (ep2.active) ep2.houses.onBite(c);
    if (ep2.active) questsI.onBite(c.house || (c.founder ? c.key : null));
    if (c.def.behavior === 'hunter' && ecosystem.kin('daughter').some((d) => d.pos.distanceTo(c.pos) < 6)) log.protectedDaughter = true;
  });
  ecosystem.on('shove', () => log.shoved++);
  ecosystem.on('killed', (c, by) => {
    if (ep2.active) { ep2.houses.onKilled(c, by, player); if (by === player && c.house && c.house !== 'morg') log.houseKills = (log.houseKills || 0) + 1; }
    if (by === player && ep2.active) questsI.onKill(c.house ? 'house' : c.def.behavior, c);
    if (by === player) { juice.kill(c.pos, '#ff9a8a', Math.max(0.7, c.radius * 1.2)); cfxA.hitstop = Math.max(cfxA.hitstop, 0.06); camera.shake = Math.max(camera.shake, 0.35); }
    else if (c.alive === false && c.pos.distanceTo(player.pos) < 30) juice.wave(c.pos, '#ff9a8a', 3, 0.4, 0.2);
    if (by === player) { player.kills++; log.kills[c.key] = (log.kills[c.key] || 0) + 1; audio.kill(); onceHint('meat', 'Останки — тоже еда. Подбери их', 5); }
    if (c.kin && by && c.def.behavior === 'daughter') log.daughtersLost++;
    if (c.kin && by) { audio.kinLost(); buzz([60, 60, 120]); hud.toast(c.def.behavior === 'daughter' ? 'Дочь погибла' : 'Родственница погибла', 2.6); player.lostDaughters = (player.lostDaughters || 0) + 1; }
  });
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
    audio.start();
    audio.click();
    if (store.get('save1', null)) { $('confirm').classList.remove('hidden'); return; }
    goLandscape();
    playIntro();
  });

  // ---------- быстрая проверка эпизодов ----------
  $('btnQuick').addEventListener('click', () => { audio.click(); $('quickPanel').classList.remove('hidden'); });
  $('btnQuickClose').addEventListener('click', () => { audio.click(); $('quickPanel').classList.add('hidden'); });
  for (const b of document.querySelectorAll('#quickPanel [data-q]')) b.addEventListener('click', () => quickStart(b.dataset.q));
  async function quickStart(kind) {
    audio.start(); audio.click();
    goLandscape();
    S.quick = true;
    $('quickPanel').classList.add('hidden');
    $('btnGod').classList.remove('hidden'); $('btnSpeed').classList.remove('hidden');
    startGame(false, false);
    director.startNeighbors();
    // род, который будто прожил эпизод 1
    player.lineage.generation = 3;
    for (const m of ['jaw', 'flagellum', 'dense', 'glow', 'dash']) if (!player.lineage.mutations.includes(m)) player.lineage.mutations.push(m);
    player.recalc();
    player.body.setMutations(player.lineage.mutations);
    for (let i = 0; i < 3; i++) player.feed({ satiety: 40, dna: 0, growth: 200 });
    player.shell = player.shellMax;
    S.episodeDone = true;
    if (kind !== 'sea') { ep2.begin(player); $('btnHouses').classList.remove('hidden'); }
    hud.hideHint();
    const R = ep2.houses.rels(player);
    if (kind === 'sea') director.flags.neighbors = true;
    if (kind === 'ep2end') {
      player.lineage.ep2.startGen = player.lineage.generation - 2;
      setTimeout(() => hud.showHint('Проверка: плыви на север, к Разлому — там финал с Моргом', 7), 7000);
    }
    if (kind === 'ep3raid' || kind === 'ep3fight' || kind === 'epoch') {
      player.lineage.ep2.done = true;
      ep3.begin(player);
      player.lineage.ep3.raidT = kind === 'ep3raid' ? 12 : 9999;
    }
    if (kind === 'ep3fight') {
      player.lineage.ep3.raids = 1;
      R.ardan = 30; R.garr = 30; R.silve = 30; R.tzarra = 30;
      player.pos.set(0, 0, -80);
      camera.snap(player.pos);
      setTimeout(() => hud.showHint('Проверка: плыви вверх, в Разлом. Бой начнётся сам', 7), 6500);
    }
    if (kind === 'epoch') { await new Promise((r) => setTimeout(r, 1500)); playEnding3(); }
    if (kind === 'sea' || kind === 'sea2') {
      player.lineage.seaKey = $('quickForm').value;
      player.lineage.seaForm = lines3.forms[player.lineage.seaKey][0];
      await new Promise((r) => setTimeout(r, 300));
      if (kind === 'sea2') player.lineage.era2 = { k06: true, legacySeen: true, grown: true, laid: true, hallSeen: true, gen: 1, eaten: 0, bonus: 0 };
      startSea();
      if (kind === 'sea2') {
        // у Рифа Костей: Тзарра совсем рядом
        const tz = sea.houses.tzarraSpot;
        sea.p.pos.set(tz.x + 26, 0, tz.z + 14); sea.p.pos.y = sea.world.heightAt(sea.p.pos.x, sea.p.pos.z) + 4; sea.p.size = 2;
        camera.snap(sea.p.pos);
        setTimeout(() => hud.showHint('Проверка: плыви к зелёной звезде на карте — там Тзарра', 7), 2500);
      }
    }
  }
  $('btnGod').addEventListener('click', () => { audio.click(); player.god = !player.god; $('btnGod').textContent = 'Бессмертие: ' + (player.god ? 'вкл' : 'выкл'); });
  $('btnSpeed').addEventListener('click', () => { audio.click(); sim.scale = sim.scale > 1 ? 1 : 3; $('btnSpeed').textContent = 'Скорость: ×' + sim.scale; });

  // ---------- мини-карта ----------
  const MM_ZONES = [
    { r: 140, c: '#0c2b3c' },
    { r: 90, c: '#11454c' },
    { r: 35, c: '#4a5a2e' },
    { rect: [-60, -140, 60, -105], c: '#2c1150' },
  ];
  let lastThreat = false;
  function updateMinimap(dt) {
    const dots = [], marks = [];
    for (const b of cradle.blight || []) marks.push({ type: 'blob', x: b.x, z: b.z, r: b.r, c: '#5a2a8a' });
    let threat = null, td = Infinity;
    for (const c of ecosystem.creatures) {
      if (!c.alive) continue;
      const d = Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z);
      if (c.frozen) { dots.push({ x: c.pos.x, z: c.pos.z, c: '#8a5ad0', r: 0.6 }); continue; }
      if (c.founder) { const k = c.key; dots.push({ x: c.pos.x, z: c.pos.z, c: HOUSE_COLORS[k] || '#fff', r: 1.2, scale: 2.2, ring: true, label: c.name }); continue; }
      if (c.kin) { dots.push({ x: c.pos.x, z: c.pos.z, c: '#7ff7ff', r: 0.8, scale: 1.8, ring: true }); continue; }
      if (c.house) { dots.push({ x: c.pos.x, z: c.pos.z, c: HOUSE_COLORS[c.house], r: 0.7 }); continue; }
      if (c.def.behavior === 'hunter' && d < 70) {
        dots.push({ x: c.pos.x, z: c.pos.z, c: '#ff3a2a', r: 0.9, scale: 1.8, pulse: c.huntingPlayer });
        if (c.huntingPlayer && d < td) { td = d; threat = { x: c.pos.x, z: c.pos.z, dist: d, level: 0.45 }; }
      }
    }
    const st2 = player.lineage.ep2, st3 = player.lineage.ep3;
    if (ep2.active && !player.lineage.scale && ep2.scale && (st2?.said?.tzScale || st2?.said?.scale)) marks.push({ type: 'star', x: -42, z: -126, c: '#ffd27a' });
    if (ep2.active && st2?.called && !st2.done) marks.push({ type: 'goal', x: 0, z: -118, c: '#ffd27a' });
    if (ep2.active) marks.push(...questsI.marks(), ...eventsI.marks());
    if (ep3.active && !st3?.done) {
      if (ep3.dev?.body.object.visible) {
        const dv = ep3.dev;
        dots.push({ x: dv.pos.x, z: dv.pos.z, c: '#b070ff', r: DEV_R, scale: 1.8, pulse: true, label: 'Пожиратель' });
        const d = Math.hypot(dv.pos.x - player.pos.x, dv.pos.z - player.pos.z);
        threat = { x: dv.pos.x, z: dv.pos.z, dist: d, level: Math.max(0.15, 1 - d / 70) * 0.8, boss: true, near: 16 };
      } else marks.push({ type: 'lair', x: 0, z: -122 });
      if (st3?.called && !ep3.fight) marks.push({ type: 'goal', x: 0, z: -110, c: '#ff8a6a' });
    }
    if (threat && !lastThreat) audio.tone(98, 0.6, 'sawtooth', 0.04, 0.8);
    lastThreat = !!threat;
    minimap.update(dt, { R: 140, zones: MM_ZONES, player: player.pos, heading: player.heading, dots, marks, threat });
  }

  async function playIntro() {
    $('title').classList.add('hidden');
    S.mode = 'cine';
    renderer.fade = 1;
    if (!shouldSkip('k00')) {
      cine.begin(() => shadow.stop(), false);
      await shadow.start((text) => cine.say(text, 'Голос'), { scene, camera: camera.cam });
      cine.end();
      markSeen('k00');
    }
    player.body.object.visible = true;
    hud.show(false);
    let played = false;
    if (!shouldSkip('k01')) {
      const p = cutscenes.k01(lines);
      await fadeTo(0, 1.5);
      await p;
      markSeen('k01');
      played = true;
    }
    startGame(false, played);
  }

  function startGame(cont = false, fromScene = false) {
    $('title').classList.add('hidden');
    S.mode = fromScene ? 'play' : 'fadeIn';
    if (fromScene) renderer.fade = 0;
    S.fadeT = 0;
    player.body.object.visible = true;
    camera.snap(player.pos);
    hud.show(true);
    if (cont) {
      setTimeout(() => hud.toast(`Поколение ${player.lineage.generation}`, 3), 600);
      return;
    }
    setTimeout(() => hud.toast('Колыбель', 3), 600);
    setTimeout(() => hud.showHint(input.touch ? 'Джойстик внизу слева — плыви. Кнопки справа — умения' : 'Щёлкни мышью, куда плыть (или стрелки). Умения — Q, W, E', 7), 2600);
  }

  // ---------- еда ----------
  function onEat(kind, f, at) {
    const grew = player.feed(f);
    ep2.onEat(kind);
    juice.wave(at, kind === 'algae' ? '#8dff9a' : kind === 'meat' ? '#ffb08a' : '#ffe39a', 1.6, 0.3, 0.3);
    juice.punch(player.body.object, 0.1, 0.16);
    if (kind === 'meat') cfx.gain(at, f.dna);
    if (ep2.active) questsI.onEat(kind);
    log.ate[kind] = (log.ate[kind] || 0) + 1;
    if (player.size === 3) log.maturity = true;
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
        juice.wave(player.pos, '#ffd88a', 10, 0.9, 0.1); juice.wave(player.pos, '#ffffff', 4, 0.4, 0.3); juice.glow(player.pos, '#ffd88a', 5, 0.8); juice.punch(player.body.object, 0.4, 0.5);
        ep2.onMutate();
        log.mutations.push(m.id); log.firstOfLine.push(m.id);
        setTimeout(saveGame, 100);
        audio.mutate();
        effects.ring(player.pos, '#7ff7ff', 50, 6, 0.6);
        effects.burst(player.pos, '#ffffff', 26, 4, 0.4, 1.2);
        const first = player.lineage.mutations.length === 1;
        if (first) setTimeout(() => hud.toast('«Вот оно. Перемена. Ты становишься кем-то.»', 4.5, true), 700);
        if (m.id === 'dash') setTimeout(() => hud.showHint(input.touch ? 'Кнопка со стрелкой справа — рывок' : 'Q — рывок', 6), 900);
        if (m.id === 'jaw') setTimeout(() => hud.showHint(input.touch ? 'Челюсть открыла атаку — большая кнопка справа. Держи её, чтобы кусать снова' : 'Челюсть открыла атаку: пробел или A кусает ближнего, а щелчок по клетке — её', 7), 900);
        if (m.id === 'sucker') setTimeout(() => hud.showHint(input.touch ? 'Кнопка присоски — прилипнуть к клетке крупнее себя' : 'W — прилипнуть к клетке крупнее себя', 6), 900);
      });
    }, 450);
  }

  // ---------- деление ----------
  const traitById = Object.fromEntries(traitsData.list.map((t) => [t.id, t]));
  function rollTrait(exclude) {
    const pool = traitsData.list.filter((t) => !exclude.includes(t.id));
    const total = pool.reduce((a, t) => a + t.weight, 0);
    let r = rng.float(0, total);
    for (const t of pool) { r -= t.weight; if (r <= 0) return t; }
    return pool[0];
  }
  function divide() {
    const daughters = ecosystem.kin('daughter');
    if (player.dead || player.reserve < player.divideCost) return;
    if (daughters.length >= 3) { hud.showHint('Больше трёх дочерей сразу не уследить', 3); return; }
    hud.hideHint();
    player.reserve = 0;
    player.shell -= player.shellMax * 0.2;
    const back = { x: player.pos.x - Math.sin(player.heading) * (player.radius + 0.5), z: player.pos.z - Math.cos(player.heading) * (player.radius + 0.5) };
    const used = daughters.map((d) => d.trait.id);
    const d = ecosystem.spawnKin(player, back, ep2.daughterTrait(rollTrait(used), traitById), 'daughter');
    d.slot = [0.9, 2.2, 3.6, 5.0][daughters.length] * 1.0 + rng.float(-0.2, 0.2);
    d.vel.set(-Math.sin(player.heading) * 3, 0, -Math.cos(player.heading) * 3);
    player.body.state.bite = 0.6;
    player.body.mu.uPulse.value = 1;
    effects.ring(player.pos, '#a8fff0', 36, 4, 0.45);
    juice.wave(player.pos, '#a8fff0', 5, 0.5, 0.2); juice.punch(player.body.object, 0.35, 0.35); juice.punch(d.body?.object, 0.4, 0.35);
    S.lastShell = player.shell;
    audio.divide();
    bubbles.say(d, 'Дочь', d.trait.name, d.trait.fx.golden ? '#ffd88a' : '#a8fff0', 3);
    S.divisions = (S.divisions || 0) + 1;
    log.divisions++;
    if (S.divisions === 1) setTimeout(() => hud.toast('«Из одной — две. Так жизнь спорит со смертью.»', 4.5, true), 1200);
    if (S.divisions === 1) setTimeout(() => hud.showHint('Дочери — твоё будущее. Наследницей станет только та, что доживёт до твоей смерти', 7), 6000);
    if (d.trait.fx.golden) setTimeout(() => hud.toast('«Эта... Береги её.»', 4, true), 3200);
    // иногда от деления отделяется ещё одна клетка и уплывает жить сама
    if (rng.chance(0.2)) {
      const lost = ecosystem.spawnKin(player, { x: back.x + 0.6, z: back.z + 0.6 }, rollTrait([]), 'relative');
      lost.pickWander(20, 80);
    }
  }
  $('btnDivide').addEventListener('click', () => { input.actions.divide = true; });

  // ---------- смерть и наследница ----------
  function beginDeath() {
    S.dying = 1.8;
    ep2.onDeath(player, zoneAt(player.pos.x, player.pos.z));
    ep3.onDeath();
    S.zoomBefore = camera.zoom;
    player.suck = null;
    audio.death();
    effects.burst(player.pos, player.deathCause === 'age' ? '#ffe3a0' : '#ff9a8a', 30, 2, 0.5, 1.8);
    camera.shake = player.deathCause === 'age' ? 0 : 0.4;
  }

  // ---------- Чертог Корней ----------
  const hallUi = $('hallUi');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function fadeTo(v, sec) { return new Promise((res) => { S.fade = { from: renderer.fade, to: v, t: 0, dur: sec, res }; }); }
  async function sline(text, ms = 0) {
    $('slineText').textContent = `«${text}»`;
    $('sline').classList.add('on');
    audio.tone(110, 0.8, 'sine', 0.05, 1.05);
    if (ms) { await wait(ms); $('sline').classList.remove('on'); await wait(500); }
  }

  async function endLife() {
    S.lifeEnded = true;
    const daughters = ecosystem.kin('daughter');
    const relatives = ecosystem.kin('relative').sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos));
    const options = daughters.length ? daughters : relatives.slice(0, 1);
    const zone = zoneAt(player.pos.x, player.pos.z);
    const summary = buildSummary(log, { player, daughtersAlive: daughters.length, zone }, rng);
    const prev = lineageBook[lineageBook.length - 1];
    const firstHall = lineageBook.length === 0;
    lineageBook.push(summary);
    const line = strannikLine({ ...lines, hall: { ...lines.hall, ...lines2.hall, ...lines3.hall } }, summary, { log, noHeirs: !daughters.length, relative: relatives.length > 0, houseKill: (log.houseKills || 0) > 0, succession: ep2.succeeded }, prev, rng);

    await fadeTo(1, 0.9);
    renderer.view(hall.scene, hall.camera);
    hall.prepareEnv(renderer.gl);
    hall.enter();
    S.mode = 'hall';
    hud.show(false);
    bubbles.clear();
    audio.hallMusic(true);
    $('hallPage').classList.remove('hidden');
    $('heirPage').classList.add('hidden');
    $('btnTurn').classList.add('hidden');
    ['sumL1', 'sumL2', 'sumL3'].forEach((id) => $(id).classList.remove('on'));
    $('sumTitle').textContent = summary.title;
    $('sumL1').textContent = summary.lines[0];
    $('sumL2').textContent = summary.lines[1];
    $('sumL3').textContent = summary.lines[2];
    $('sumPath').textContent = pathLine(player.lineage.mutations);
    hallUi.classList.add('hidden');
    await fadeTo(0, 1.4);

    if (firstHall) {
      for (const l of lines.hall.first) await sline(l, 2600);
    }
    hallUi.classList.remove('hidden');
    for (const id of ['sumL1', 'sumL2', 'sumL3']) { await wait(800); $(id).classList.add('on'); audio.tone(660, 0.3, 'sine', 0.03, 1.1); }
    await wait(700);
    if (!firstHall) sline(line);
    await wait(900);
    $('btnTurn').classList.remove('hidden');
    await new Promise((res) => { $('btnTurn').onclick = res; });
    audio.click();
    $('sline').classList.remove('on');

    // страница наследниц
    $('hallPage').classList.add('hidden');
    $('heirPage').classList.remove('hidden');
    if (firstHall) sline(lines.hall.firstTurn);
    $('heirQ').textContent = daughters.length ? 'Кем вернёшься?' : relatives.length ? 'Дочерей не осталось. Но род жив в дальней родственнице.' : 'Род прервался.';
    $('btnNextLife').classList.toggle('hidden', options.length > 0);
    const list = $('heirList');
    list.innerHTML = '';
    const picked = await new Promise((res) => {
      for (const h of options) {
        const b = document.createElement('button');
        b.className = 'heir' + (h.trait?.fx.golden ? ' gold' : '');
        b.innerHTML = '<span class="hc"></span><h3></h3><p></p><small></small>';
        b.querySelector('h3').textContent = h.def.behavior === 'daughter' ? 'Дочь' : 'Родственница';
        b.querySelector('p').textContent = h.trait ? h.trait.name : 'Без особых черт';
        b.querySelector('small').textContent = h.trait ? h.trait.desc : '';
        b.addEventListener('click', () => res(h));
        list.appendChild(b);
      }
      // род угас — Странник предлагает сделку «Подменыш»
      const deal = !options.length && !firstHall;
      $('btnNextLife').textContent = deal ? lines3.deal.refuse : 'Вернуться к началу поколения';
      if (deal) {
        sline(lines3.deal.offer);
        const b = document.createElement('button');
        b.className = 'heir deal';
        b.innerHTML = '<span class="hc"></span><h3></h3><p></p><small></small><em></em>';
        b.querySelector('h3').textContent = lines3.deal.title;
        b.querySelector('p').textContent = lines3.deal.text;
        b.querySelector('small').textContent = lines3.deal.price;
        b.querySelector('em').textContent = lines3.deal.accept;
        b.addEventListener('click', () => res('deal'));
        list.appendChild(b);
      }
      $('btnNextLife').onclick = () => res(null);
      // в кружках карточек — живые модели наследниц
      cards.showModels([...list.querySelectorAll('.heir:not(.deal) .hc')].map((el, i) => ({ el, mutations: player.lineage.mutations, golden: !!options[i].trait?.fx.golden })));
    });
    cards.hideModels();
    audio.click();
    $('sline').classList.remove('on');
    if (!options.length && !firstHall) { await wait(200); await sline(picked === 'deal' ? lines3.deal.accepted : lines3.deal.refused, 2600); }
    if (firstHall) { await wait(300); await sline(lines.hall.firstBye, 2200); }
    hallUi.classList.add('hidden');
    await fadeTo(1, 1.0);
    audio.hallMusic(false);
    renderer.view(scene, camera.cam);
    S.mode = 'play';
    hud.show(true);
    if (picked === 'deal') changeling(); else if (picked) continueAs(picked); else restartGeneration();
    await fadeTo(0, 1.2);
    saveGame();
  }

  function continueAs(heir) {
    const blood = player.reachedMaturity;
    player.lineage.generation++;
    player.newLife({ trait: heir.trait, bloodMemory: blood });
    player.pos.copy(heir.pos);
    player.heading = heir.heading;
    player.vel.set(0, 0, 0);
    heir.alive = false;
    ecosystem.remove(heir);
    // остальные дочери вырастают и живут сами — теперь это родственницы
    for (const d of ecosystem.kin('daughter')) { d.def.behavior = 'relative'; d.def.name = 'Родственница'; d.pickWander(15, 85); }
    log = new LifeLog(player.lineage.generation, false);
    finishRebirth();
  }

  // Подменыш: чужая клетка, которая считает себя частью рода
  function changeling() {
    player.lineage.generation++;
    player.lineage.rootMark = true;
    player.lineage.changelings = (player.lineage.changelings || 0) + 1;
    const tr = rollTrait([]);
    player.newLife({ trait: tr });
    const [x, z] = rng.ring(40, 80);
    player.pos.set(x, 0, z);
    player.vel.set(0, 0, 0);
    log = new LifeLog(player.lineage.generation, false);
    finishRebirth();
    setTimeout(() => hud.showHint('Метка Корней: под оболочкой темнеют чужие корни. Оболочка крепче на 10%', 6), 3000);
  }

  function restartGeneration() {
    S.restarts = (S.restarts || 0) + 1;
    player.newLife({ trait: player.trait });
    player.pos.set(rng.float(-8, 8), 0, 20 + rng.float(-4, 4));
    player.vel.set(0, 0, 0);
    log = new LifeLog(player.lineage.generation, lineageBook.length === 0);
    finishRebirth(true);
  }

  // ---------- финал эпизода: К-02b «Глаза во тьме» ----------
  async function playEnding() {
    S.episodeDone = true;
    saveGame();
    S.mode = 'cine';
    hud.show(false);
    bubbles.clear();
    await cutscenes.k02b(lines);
    markSeen('k02b');
    await fadeTo(1, 1.2);
    S.epEnding = 1;
    $('epSmall').textContent = 'Эпизод 1 завершён'; $('epTitle').textContent = 'Шесть искр';
    $('epNext').textContent = 'Далее: «Чёрная клетка»'; $('btnEpContinue').textContent = 'Начать эпизод 2';
    $('epStats').textContent = `Поколений: ${player.lineage.generation} · мутаций в роду: ${player.lineage.mutations.length} · прожитых жизней в Книге Рода: ${lineageBook.length}`;
    const listEl = $('epBook');
    listEl.innerHTML = '';
    for (const e of lineageBook) {
      const d = document.createElement('div'); d.className = 'book-entry';
      const h = document.createElement('h3'); h.textContent = e.title; d.appendChild(h);
      for (const l of e.lines) { const q = document.createElement('p'); q.textContent = l; d.appendChild(q); }
      listEl.appendChild(d);
    }
    $('episodeEnd').classList.remove('hidden');
    audio.bell(392, 0.06); audio.bell(523, 0.05);
  }
  $('btnEpContinue').addEventListener('click', async () => {
    audio.click();
    $('episodeEnd').classList.add('hidden');
    S.mode = 'play';
    hud.show(true);
    if (S.epEnding === 1 && player.lineage.ep !== 2) {
      ep2.begin(player);
      $('btnHouses').classList.remove('hidden');
      setTimeout(() => hud.toast('Эпизод 2 · Чёрная клетка', 3.5), 400);
    }
    if (S.epEnding === 3) { S.epEnding = 0; startSea(); return; }
    if (S.epEnding === 4) { S.epEnding = 0; S.choosing = false; await fadeTo(0, 1.2); saveGame(); return; }
    if (S.epEnding === 2 && player.lineage.ep === 2) {
      S.epEnding = 0;
      S.mode = 'cine';
      hud.show(false);
      await fadeTo(0, 0.8);
      ep3.begin(player);
      await cutscenes.k04(lines3.k04, ep3.dev, ep2.houses.state.morg?.name);
      S.mode = 'play';
      hud.show(true);
      saveGame();
      return;
    }
    S.epEnding = 0;
    await fadeTo(0, 1.2);
    saveGame();
  });

  // ---------- эпоха II «Безбрежье» ----------
  function startSea() {
    const L = player.lineage;
    L.era = 2;
    L.ep = 4;
    if (!L.seaKey) L.seaKey = seaForm(L);
    // мир клетки засыпает
    player.body.object.visible = false;
    bubbles.clear();
    $('toast').classList.remove('on', 'voice'); // реплики Колыбели не переходят в море
    audio.seaMode(true);
    sea.houseNames = Object.fromEntries(HOUSE_KEYS.map((k) => [k, ep2.houses.state[k]?.name || HOUSE_NAMES[k][0]]));
    sea.start(L, L.seaKey);
    if (L.era2?.life) sea.restoreLife(L.era2.life);
    S.mode = 'fadeIn'; S.fadeT = 0;
    hud.show(true);
    $('btnHouses').classList.remove('hidden');
    $('btnHouses').textContent = 'Дома моря';
    $('btnBestiary').classList.remove('hidden');
    $('genLabel').textContent = `Поколение ${L.generation} · ${L.seaForm || 'Род'}`;
    const intro = () => {
      setTimeout(() => hud.toast('Эпоха II · Безбрежье', 3.5), 600);
      if (!L.era2.legacySeen) setTimeout(() => showLegacy(L), 1800);
      setTimeout(() => hud.showHint(`Ты — ${(L.seaForm || 'рыба').toLowerCase()}. Ешь светящийся планктон и мелкую рыбу. В открытой воде охотятся Тени — прячься в рифе или в водорослях`, 8), 4200);
      const A = ABILITY[L.seaKey] || ABILITY.hunter;
      setTimeout(() => hud.showHint(`Кнопка Q — умение «${A.name}»: ${A.desc}`, 7), 13000);
      saveGame();
    };
    // К-06 «Новое тело» — один раз, при первом входе в море
    if (!L.era2.k06) seaStory.k06().then(intro);
    else if (L.era2.recap) { S.mode = 'recap'; showRecap(L.era2.recap).then(() => { S.mode = 'fadeIn'; S.fadeT = 0; intro(); }); }
    else intro();
  }

  // ---------- финал эпизода 4 ----------
  async function playEnding4() {
    const L = player.lineage, E = lines4.end;
    await wait(1500);
    S.choosing = true;
    hud.hideHint();
    await fadeTo(1, 1.2);
    $('epSmall').textContent = E.small; $('epTitle').textContent = E.title;
    $('epNext').textContent = E.next; $('btnEpContinue').textContent = E.btn;
    $('epStats').textContent = `Поколений: ${L.generation} · форма рода: ${L.seaForm || 'рыба'} · морских мутаций: ${(L.seaMuts || []).length}`;
    lineageBook.push({ title: 'Новое тело', lines: ['Род научился жить в море, прятать икру и растить мальков.', 'Тзарра у Рифа Костей узнала в роду того, кто помнит Чертог.'] });
    fillEpBook();
    S.epEnding = 4;
    $('episodeEnd').classList.remove('hidden');
    audio.bell(392, 0.06); audio.bell(523, 0.05);
  }
  // мутации моря: выбор 1 из 3, на карточках — сама рыба с новым органом
  function offerSeaMutation() {
    const L = player.lineage, owned = L.seaMuts || [];
    // своё дерево формы: следующая ступень — развилка из двух, третья карточка — общая мутация
    const tree = seaMutData.trees[L.seaKey] || [];
    const tier = tree.findIndex((pair) => !pair.some((m) => owned.includes(m.id)));
    const commons = rng.shuffle(seaMutData.common.filter((m) => !owned.includes(m.id)));
    let opts;
    if (tier >= 0) {
      opts = tree[tier].map((m) => ({ ...m, fork: tier === 1
        ? `На суше станешь: ${m.land}`
        : `Ступень ${tier + 1} из 3, вторая ветка закроется` }));
      if (commons.length) opts.push(commons[0]);
    } else opts = commons.slice(0, 3);
    if (!opts.length) return;
    S.choosing = true;
    hud.hideHint();
    audio.dnaFull();
    setTimeout(() => {
      cards.open(opts, [], (m) => {
        S.choosing = false;
        sea.applyMutation(m.id, m.name);
        audio.mutate();
        hud.toast(m.name, 2.6);
        setTimeout(saveGame, 100);
      }, (m) => {
        const f = new FishBody(L.seaKey, { features: [...L.mutations, ...owned, m.id] });
        f.setScale(0.8);
        f.object.position.y = 0.1;
        return { object: f.object, update: (dt) => f.update(dt, 0.6, 0), dispose: () => f.dispose() };
      });
    }, 450);
  }

  // «Наследие Колыбели»: во что превратились мутации клетки
  function showLegacy(L) {
    L.era2.legacySeen = true;
    const list = $('legacyList');
    list.innerHTML = '';
    const ids = [...new Set(L.mutations)].filter((id) => LEGACY[id]);
    const head = document.createElement('p');
    head.className = 'legacy-form';
    head.textContent = `Форма рода: ${L.seaForm}. Она выросла из склонностей твоих клеток.`;
    list.appendChild(head);
    for (const id of ids) {
      const row = document.createElement('div');
      row.className = 'legacy-row';
      const n = L.mutations.filter((m) => m === id).length;
      row.innerHTML = '<span class="lg-from"></span><span class="lg-arrow">→</span><span class="lg-to"><b></b><i></i></span>';
      row.querySelector('.lg-from').textContent = (book.byId[id]?.name || id) + (n > 1 ? ` ×${n}` : '');
      row.querySelector('b').textContent = LEGACY[id].organ;
      row.querySelector('i').textContent = LEGACY[id].effect;
      list.appendChild(row);
    }
    if (!ids.length) { const p = document.createElement('p'); p.textContent = 'У рода не было мутаций — тело простое, но всё впереди.'; list.appendChild(p); }
    S.choosing = true;
    $('legacyPanel').classList.remove('hidden');
  }
  $('btnLegacyGo').addEventListener('click', () => { audio.click(); $('legacyPanel').classList.add('hidden'); S.choosing = false; saveGame(); });

  // Чертог эпохи II: сводка жизни рыбы и выбор малька-наследника
  async function seaDeath() {
    S.dying = 0;
    const L = player.lineage, e = L.era2, p = sea.p, H = lines4.hall;
    const news = [...(e.news || [])];
    // старшие наследники — первыми: им легче начать жизнь
    const heirs = rng.shuffle(sea.brood.survivors()).sort((a, b) => b.stage - a.stage).slice(0, 4);
    const firstHall = !e.hallSeen;
    e.hallSeen = true;
    const stage = { young: 'юной', prime: 'взрослой', old: 'старой' }[p.ageStage()];
    const by = p.lastHitBy;
    const cause = p.deathCause === 'age' ? 'Прожила жизнь до конца'
      : p.deathCause === 'hunger' ? 'Погибла от голода'
      : by === 'abyss' ? 'Её раздавила бездна' : by ? `Погибла ${stage}: ${by === 'Тень' ? 'Тень' : by === 'Свора' ? 'свора' : by === 'Медуза' ? 'ожог медузы' : by}` : 'Погибла';
    const fryN = heirs.length;
    const line = p.deathCause === 'age' ? H.age : p.deathCause === 'hunger' ? H.hunger
      : by === 'Тень' ? H.shadow : by === 'Свора' ? H.pack : by === 'Медуза' ? H.jelly : by === 'abyss' ? H.abyss
      : !fryN ? H.noFry : fryN > 2 ? H.manyFry : fryN === 1 ? H.oneFry : rng.pick(H.generic);
    await fadeTo(1, 0.9);
    renderer.view(hall.scene, hall.camera);
    hall.prepareEnv(renderer.gl);
    hall.enter();
    S.mode = 'hall';
    hud.show(false);
    audio.hallMusic(true);
    $('hallPage').classList.remove('hidden');
    $('heirPage').classList.add('hidden');
    $('btnTurn').classList.add('hidden');
    ['sumL1', 'sumL2', 'sumL3'].forEach((id) => $(id).classList.remove('on'));
    $('sumTitle').textContent = `Поколение ${L.generation} · ${L.seaForm || 'Рыба'}`;
    $('sumL1').textContent = cause + '.';
    $('sumL2').textContent = `Съедено: ${sea.stats.eaten}. Размер: ${['', 'малёк', 'подросток', 'взрослая'][p.size]}.`;
    $('sumPath').textContent = '';
    $('sumL3').textContent = sea.stats.clutches ? `Кладок икры: ${sea.stats.clutches}. Выжило мальков: ${fryN}.` : 'Икры не оставила.';
    hallUi.classList.add('hidden');
    await fadeTo(0, 1.4);
    if (firstHall) for (const l of H.first) await sline(l, 2600);
    hallUi.classList.remove('hidden');
    for (const id of ['sumL1', 'sumL2', 'sumL3']) { await wait(800); $(id).classList.add('on'); audio.tone(660, 0.3, 'sine', 0.03, 1.1); }
    await wait(700);
    sline(line);
    await wait(900);
    $('btnTurn').classList.remove('hidden');
    await new Promise((res) => { $('btnTurn').onclick = res; });
    audio.click();
    $('sline').classList.remove('on');
    // выбор малька
    $('hallPage').classList.add('hidden');
    $('heirPage').classList.remove('hidden');
    if (firstHall) sline(H.firstTurn);
    $('heirQ').textContent = fryN ? 'В ком вернёшься?' : 'Мальков не осталось. Род продолжит дальняя родня с отмели.';
    $('btnNextLife').classList.toggle('hidden', fryN > 0);
    $('btnNextLife').textContent = 'Вернуться родственницей';
    const list = $('heirList');
    list.innerHTML = '';
    list.classList.toggle('many', heirs.length > 2);
    const picked = await new Promise((res) => {
      for (const h of heirs) {
        const b = document.createElement('button');
        b.className = 'heir' + (h.trait?.fx.golden ? ' gold' : '');
        b.innerHTML = '<span class="hc"></span><h3></h3><p></p><small></small>';
        b.querySelector('h3').textContent = h.egg ? 'Икринка' : ['Малёк', 'Подросток', 'Молодая рыба'][h.stage];
        b.querySelector('p').textContent = h.trait ? h.trait.name : 'Без особых черт';
        const start = h.stage === 2 ? 'Начнёт средней по размеру. ' : h.stage === 1 ? 'Начнёт почти подросшей. ' : '';
        b.querySelector('small').textContent = start + (h.trait ? h.trait.desc : '');
        b.addEventListener('click', () => res(h));
        list.appendChild(b);
      }
      $('btnNextLife').onclick = () => res(null);
      cards.showModels([...list.querySelectorAll('.heir .hc')].map((el, i) => ({ el, make: () => {
        const gold = heirs[i].trait?.fx.golden ? { top: '#a8782a', belly: '#fff0c0', stripe: '#ffe08a', fin: '#e8b850' } : {};
        const f = new FishBody(L.seaKey, { features: [...L.mutations, ...(L.seaMuts || [])], ...gold });
        f.setScale([0.8, 0.8, 1.0, 1.2][heirs[i].stage + 1]);
        return { object: f.object, update: (dt) => f.update(dt, 0.6, 0), dispose: () => f.dispose() };
      } })));
    });
    cards.hideModels();
    list.classList.remove('many');
    audio.click();
    $('sline').classList.remove('on');
    hallUi.classList.add('hidden');
    await fadeTo(1, 1.0);
    audio.hallMusic(false);
    L.generation++;
    e.trait = picked?.trait?.id || null;
    // наследница начинает там, где вылупилась; родственница — на отмели
    // «Ранее…»: что случилось в прошлой жизни и кем ты вернулась
    const stageName = picked ? (picked.egg ? 'икринка' : ['малёк', 'подросток', 'молодая рыба'][picked.stage]) : null;
    const left = heirs.length - (picked ? 1 : 0);
    e.recap = [
      `Поколение ${L.generation - 1} · ${L.seaForm || 'Рыба'}. ${cause}.`,
      ...news.slice(-5),
      sea.stats.clutches ? `Кладок: ${sea.stats.clutches}. Выжило мальков: ${fryN}.` : 'Икры она не оставила.',
      '@' + (picked ? `Теперь ты — ${stageName}${picked.trait ? ', ' + picked.trait.name.toLowerCase() : ''}.${left > 0 ? ' Рядом твои братья и сёстры — береги их.' : ''}` : 'Теперь ты — дальняя родственница с отмели.'),
    ];
    delete e.life; // новая жизнь — прежнее тело больше не восстанавливаем
    sea.start(L, L.seaKey, picked ? picked.pos : null, picked);
    await showRecap(e.recap, true);
    S.mode = 'play';
    hud.show(true);
    $('genLabel').textContent = `Поколение ${L.generation} · ${L.seaForm || 'Род'}`;
    hud.toast(picked?.trait ? `Поколение ${L.generation} · ${picked.trait.name}` : `Поколение ${L.generation}`, 3);
    await fadeTo(0, 1.2);
    saveGame();
  }
  function seaTick(dt, wdt) {
    if (S.mode === 'fadeIn') { S.fadeT += dt; renderer.fade = Math.max(0, 1 - S.fadeT / 1.6); if (S.fadeT > 1.6) S.mode = 'play'; }
    let move = input.update(camera.cam, sea.p.pos);
    let actions = { attack: input.consume('attack'), held: input.attackHeld, dash: input.consume('dash'), divide: input.consume('divide') };
    input.consume('sucker');
    if (sea.cine) { move = new THREE.Vector2(); actions = {}; }
    if (wdt > 0 || sea.cine) sea.update(sea.cine ? dt : wdt, move, actions);
    seaStory.update(dt);
    audio.seaZone(sea.world.zone || 'open');
    if (sea.p.dead && !S.seaDying) { S.seaDying = true; hud.toast(sea.p.deathCause === 'age' ? 'Жизнь прожита' : 'Гибель', 2.5); setTimeout(() => { seaDeath().finally(() => { S.seaDying = false; }); }, 2500); }
    updateSeaGift(dt);
    hud.update(sea.p, dt, []);
    minimap.update(dt, sea.minimap());
    cards.update(dt);
    render();
  }

  // ---------- эпизод 3: Порог и конец эпохи I ----------
  async function playEnding3() {
    saveGame();
    S.mode = 'cine';
    hud.show(false);
    bubbles.clear();
    await cutscenes.k05(lines3.k05, player.lineage.mutations);
    await fadeTo(1, 1.2);
    S.epEnding = 3;
    const form = lines3.forms[seaForm(player.lineage)];
    player.lineage.seaForm = form[0];
    player.lineage.seaKey = seaForm(player.lineage);
    $('epSmall').textContent = 'Эпоха I завершена'; $('epTitle').textContent = 'Колыбель';
    $('epNext').textContent = 'Далее: эпоха II «Безбрежье»';
    $('btnEpContinue').textContent = 'Начать эпоху II';
    $('epStats').textContent = `Твой род станет: ${form[0]}. ${form[1]} · Поколений: ${player.lineage.generation} · мутаций: ${player.lineage.mutations.length}${player.lineage.rootMark ? ' · Метка Корней' : ''}`;
    lineageBook.push({ title: 'Порог: ' + form[0], lines: ['Род стал многоклеточным.', form[1]] });
    fillEpBook();
    $('episodeEnd').classList.remove('hidden');
    audio.bell(262, 0.06); audio.bell(392, 0.05); audio.bell(523, 0.04);
    saveGame();
  }

  // ---------- эпизод 2: финал «Чёрная клетка» ----------
  async function playEnding2() {
    player.lineage.ep2.done = true;
    saveGame();
    S.mode = 'cine';
    hud.show(false);
    bubbles.clear();
    // убираем из кадра посторонних
    for (const c of ecosystem.creatures) {
      if (c.founder && c.pos.distanceTo(player.pos) < 40) { c.object.visible = false; continue; }
      if (c.kin || c.founder || c.frozen || c.pos.distanceTo(player.pos) > 30) continue;
      const a = rng.float(0, Math.PI * 2);
      c.pos.set(player.pos.x + Math.cos(a) * 40, 0, Math.max(-130, player.pos.z + 45 + Math.sin(a) * 10));
      c.object.position.copy(c.pos);
    }
    await cutscenes.k03(lines2.k03, ep2.houses.state.morg.name);
    await fadeTo(1, 1.2);
    S.epEnding = 2;
    $('epSmall').textContent = 'Эпизод 2 завершён'; $('epTitle').textContent = 'Чёрная клетка';
    $('epNext').textContent = 'Далее: «Пожиратель»'; $('btnEpContinue').textContent = player.lineage.ep === 2 ? 'Начать эпизод 3' : 'Продолжить жить в Колыбели';
    const st = player.lineage.ep2;
    const evs = Object.keys(st.events).filter((k) => st.events[k]).map((k) => lines2.events[k].title);
    $('epStats').textContent = `Поколений в роду: ${player.lineage.generation} · мутаций: ${player.lineage.mutations.length} · события: ${evs.join(', ') || 'нет'} · Чешуя Ваэлора: ${player.lineage.scale ? 'найдена' : 'не найдена'}`;
    fillEpBook();
    $('episodeEnd').classList.remove('hidden');
    audio.bell(330, 0.06); audio.bell(392, 0.05);
  }
  function fillEpBook() {
    const listEl = $('epBook');
    listEl.innerHTML = '';
    for (const e of lineageBook) {
      const d = document.createElement('div'); d.className = 'book-entry';
      const h = document.createElement('h3'); h.textContent = e.title; d.appendChild(h);
      for (const l of e.lines) { const q = document.createElement('p'); q.textContent = l; d.appendChild(q); }
      listEl.appendChild(d);
    }
  }

  // ---------- Чешуя Ваэлора: видение ----------
  const vision = new Prologue({ frames: [
    { scene: 'spark', dur: 4.5, text: lines2.scale.vision[0] },
    { scene: 'six', dur: 8, text: lines2.scale.vision[1] },
    { scene: 'world', dur: 6.5, text: lines2.scale.vision[2] },
  ] }, renderer, audio);
  async function playScaleVision() {
    S.mode = 'cine';
    hud.show(false);
    bubbles.clear();
    audio.bell(523, 0.06);
    await fadeTo(1, 0.8);
    shadow.ensure(); vision.song = shadow.song;
    cine.begin(() => vision.stop(), false);
    await vision.start((text) => cine.say(text, 'Голос'), { scene, camera: camera.cam });
    cine.end();
    renderer.view(scene, camera.cam);
    lineageBook.push({ title: 'Находка: ' + lines2.scale.found, lines: [`Найдена в глубине Разлома, в ${player.lineage.generation}-м поколении.`, 'Видение: шестеро Древних поют мир.', lines2.scale.reward + '.'] });
    S.mode = 'play';
    hud.show(true);
    await fadeTo(0, 1.2);
    hud.toast(lines2.scale.found, 3);
    setTimeout(() => hud.showHint(lines2.scale.reward + '. Находка записана в Книгу Рода', 5), 1200);
    saveGame();
  }

  // ---------- Дома Колыбели ----------
  $('btnHouses').addEventListener('click', () => {
    audio.click();
    const listEl = $('housesList');
    listEl.innerHTML = '';
    if (sea.active) { showSeaHouses(listEl); return; }
    $('housesTitle').textContent = 'Дома Колыбели';
    $('housesNote').textContent = 'Союзниками в бою станут Дома, у которых перед родом Долг (15 и выше). Как его заслужить: подплыви к мирной клетке Дома и нажми «Поделиться едой»; спаси их клетку от хищника (+20); Гарры уважают убитых у них на глазах хищников. Укус по клетке Дома — обида. Обиды и долги передаются дочерям.';
    const R = ep2.houses.rels(player);
    for (const k of HOUSE_KEYS) {
      const st = ep2.houses.state[k] || { gen: 1, name: HOUSE_NAMES[k][0] };
      const d = document.createElement('div'); d.className = 'book-entry house-' + k;
      const h = document.createElement('h3'); h.textContent = `${HOUSE_TITLE[k]} — ${relWord(R[k] || 0)}`; d.appendChild(h);
      const v = R[k] || 0;
      d.appendChild(relMeter(v));
      const q = document.createElement('p'); q.textContent = `Глава: ${st.name}, ${st.gen}-й в Доме.${v >= 15 && k !== 'morg' ? ' Придут на бой с Пожирателем.' : ''}`; d.appendChild(q);
      listEl.appendChild(d);
    }
    $('housesPanel').classList.remove('hidden');
  });
  // ---------- поручения Домов Колыбели ----------
  const Q_COLOR = { garr: '#ff8a6a', silve: '#e8ecff', ardan: '#8fc4ff', tzarra: '#9ff0a0', morg: '#c9a4ff' };
  const questsI = new Quests({
    scene, effects, hud, audio,
    store: () => (player.lineage.questsI ||= {}),
    player: () => player,
    time: () => S.time,
    has: () => true,
    giver: (key) => {
      const f = ecosystem.founders[key];
      if (!f || !f.alive) return null;
      return { pos: f.pos, say: (t) => { director.lastSay[key] = director.time + 8; bubbles.say(f, f.name || HOUSE_NAMES[key][0], t, Q_COLOR[key], 6); } };
    },
    home: (key) => ecosystem.founders[key]?.pos,
    spot: (name) => name === 'riftEdge' ? { x: rng.float(-40, 40), z: -97 } : { x: rng.chance(0.5) ? rng.float(-62, -40) : rng.float(40, 62), z: rng.float(-80, -30) },
    y: () => 0,
    rel: (key) => ep2.houses.rel(key),
    change: (key, d) => ep2.houses.change(key, d, 'quest'),
    reward: (dna) => player.feed({ satiety: 0, dna, growth: dna * 0.5 }),
    feedOut: (n) => { if (player.satiety < n + 5) return false; player.satiety -= n; return true; },
    title: (key) => HOUSE_TITLE[key], color: (key) => Q_COLOR[key],
    short: (key) => ({ garr: 'Гарры', silve: 'Сильвэ', ardan: 'Арданы', tzarra: 'Тзарра', morg: 'Морг' })[key],
    blocked: () => S.mode !== 'play' || !ep2.active,
  }, questsData.cradle);
  ep3.questLine = () => questsI.line();
  const eventsI = new CradleEvents({ scene, cradle, food, eco: ecosystem, hud, audio, effects, rng, quests: questsI, player: () => player,
    blocked: () => S.mode !== 'play' || !ep2.active || player.dead || !!ep3.raid || !!ep3.fight || !!player.lineage.ep3?.called });

  // цель на экране в эпизодах 1–2 (в эпизоде 3 её показывает сам эпизод)
  let goalT = 0;
  function cradleGoal(dt) {
    goalT -= dt;
    if (goalT > 0 || ep3.active || sea.active) return;
    goalT = 0.5;
    const el = $('goal'), p = player, L = p.lineage;
    let lines = null;
    if (ep2.active) {
      const st = L.ep2;
      if (st && !st.done) {
        lines = st.called ? ['Плыви на север, к Разлому'] : [`${p.size === 3 ? '✓' : '○'} Взрослая ${p.size}/3 · ${Math.min(2, L.generation - st.startGen) >= 2 ? '✓' : '○'} Поколения ${Math.min(2, L.generation - st.startGen)}/2 (дели клетку)`];
        if (!L.scale && !questsI.line()) lines.push('☆ Тзарра знает, где лежит Чешуя');
      }
    } else if (!S.episodeDone && S.tut.step >= 2) {
      lines = [`${p.size === 3 ? '✓' : '○'} Размер ${p.size}/3 · ${L.mutations.length >= 4 ? '✓' : '○'} Мутации ${Math.min(4, L.mutations.length)}/4`, `${L.generation >= 3 ? '✓' : '○'} Поколение ${Math.min(3, L.generation)}/3 — копи запас и дели клетку`];
    }
    const ql = ep2.active ? questsI.line() : '';
    if (lines && ql) lines.push(ql);
    el.classList.toggle('hidden', !lines || p.dead);
    if (lines) { const txt = lines.join('\n'); if (el.lastChild.textContent !== txt) el.lastChild.textContent = txt; }
  }

  // ---------- подарок еды Дому ----------
  const giftCd = {};
  let giftC = null, giftScan = 0;
  function updateGift(dt, frozen) {
    const btn = $('btnGift');
    giftScan -= dt;
    if (giftScan <= 0) {
      giftScan = 0.25;
      giftC = ep2.active && !frozen && !player.dead && player.lineage.era !== 2 ? ep2.houses.giftTarget(player) : null;
      btn.classList.toggle('hidden', !giftC);
      if (giftC) {
        const key = giftC.house || giftC.key;
        const left = Math.ceil(Math.max(0, (giftCd[key] || 0) - performance.now() / 1000));
        const feud = ep2.houses.rel(key) <= -50;
        btn.querySelector('span').textContent = left > 0 ? `${HOUSE_TITLE[key]}: ещё ${left} с` : feud ? `Предложить мир · ${HOUSE_TITLE[key]}` : `Поделиться едой · ${HOUSE_TITLE[key]}`;
        btn.classList.toggle('cd', left > 0);
      }
    }
    if (input.consume('gift')) doGift();
  }
  function doGift() {
    if (!giftC || !giftC.alive) return;
    const key = giftC.house || giftC.key, now = performance.now() / 1000;
    if ((giftCd[key] || 0) > now) { hud.showHint('Этот Дом ещё помнит прошлый подарок. Подожди немного', 2.5); return; }
    if (player.satiety < 35) { hud.showHint('Мало сытости: поешь, чтобы было чем делиться', 3); return; }
    player.satiety -= 25;
    giftCd[key] = now + 40;
    effects.burst(giftC.pos, '#ff9ab8', 18, 2.2, 0.35);
    effects.ring(player.pos, '#ff9ab8', 24, 3, 0.4);
    audio.tone?.(660, 0.3, 'sine', 0.04, 1.4);
    if (ep2.houses.gift(key) === 'peace') hud.showHint(`${HOUSE_TITLE[key]} принял дар. Пока длится перемирие, они не нападают. Ещё подарки — и кровная обида уйдёт`, 5);
    if (!S.saidGift) { S.saidGift = true; hud.showHint('Каждый Дом ценит своё: Арданы — подарки, Гарры — силу (убей хищника у них на глазах), все — спасённых родичей. Укусишь — обидятся', 7); }
    giftScan = 0;
  }
  const LOCKED = { btnAttack: 'Челюсть', btnDash: 'Рывок', btnSuck: 'Присоска' };
  for (const [id, mut] of Object.entries(LOCKED)) {
    $(id).addEventListener('pointerdown', () => { if ($(id).classList.contains('locked') && !sea.active) hud.showHint(`Эта кнопка откроется с мутацией «${mut}». Мутации даются за ДНК — ешь, и шкала внизу заполнится`, 4); });
  }
  // подарок в море: тот же жест, другие рыбы
  function updateSeaGift(dt) {
    const btn = $('btnGift');
    giftScan -= dt;
    if (giftScan <= 0) {
      giftScan = 0.25;
      giftC = !sea.cine && !sea.p.dead ? sea.houses.giftTarget(sea.p) : null;
      btn.classList.toggle('hidden', !giftC);
      if (giftC) {
        const key = giftC.key, title = sea.houses.lines.title[key];
        const left = Math.ceil(Math.max(0, (giftCd['sea' + key] || 0) - performance.now() / 1000));
        const peace = sea.houses.hostile(giftC);
        btn.querySelector('span').textContent = left > 0 ? `${title}: ещё ${left} с` : peace ? `Предложить мир · ${title}` : `Поделиться едой · ${title}`;
        btn.classList.toggle('cd', left > 0);
      }
    }
    if (!input.consume('gift') || !giftC || !giftC.alive) return;
    const key = giftC.key, now = performance.now() / 1000, p = sea.p;
    if ((giftCd['sea' + key] || 0) > now) { hud.showHint('Этот Дом ещё помнит прошлый подарок. Подожди немного', 2.5); return; }
    if (p.satiety < 35) { hud.showHint('Мало сытости: поешь, чтобы было чем делиться', 3); return; }
    p.satiety -= 25;
    giftCd['sea' + key] = now + 40;
    sea.effects.burst(giftC.pos, '#ff9ab8', 18, 2.2, 0.35);
    sea.effects.ring(p.pos, '#ff9ab8', 24, 3, 0.4);
    audio.tone?.(660, 0.3, 'sine', 0.04, 1.4);
    const before = sea.houses.rel(key);
    const how = sea.houses.gift(key, giftC);
    const after = sea.houses.rel(key), title = sea.houses.lines.title[key];
    const el = $('relPop');
    el.innerHTML = '';
    const b = document.createElement('b'); b.className = 'up'; b.textContent = '+' + (after - before);
    const s = document.createElement('span'); s.textContent = ` ${title}: ${relWord(after)} (${after})${after < 15 ? ' · до Долга ' + (15 - after) : ''}${how === 'peace' ? ' · перемирие 45 с' : how === 'escort' ? ' · плывёт с тобой' : how === 'scorn' ? ' · Гарры уважают только силу' : after >= 15 && after < 30 ? ' · от 30 поплывут с тобой' : ''}`;
    el.append(b, s); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(S.relPopT); S.relPopT = setTimeout(() => el.classList.remove('on'), 3600);
    if (!S.saidSeaGift) { S.saidSeaGift = true; hud.showHint('Отношения с Домами растут от подарков, поручений и боя: отбей их рыб от своры, помоги, когда зовут, — и Дома начнут драться за тебя и плавать с тобой', 7); }
    giftScan = 0;
  }
  $('btnGift').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.actions.gift = true; });

  // после сворачивания браузер выходит из полноэкранного режима — возвращаем при первом касании
  addEventListener('pointerdown', () => {
    if (input.touch && !document.fullscreenElement && !$('hud').classList.contains('hidden')) goLandscape();
  }, { capture: true });

  // «Ранее…» — короткая хроника прошлой жизни в начале новой
  function showRecap(list, dark) {
    return new Promise((res) => {
      const box = $('recap'), out = $('recapLines');
      out.innerHTML = '';
      for (const t of list) {
        const p = document.createElement('p');
        if (t[0] === '@') { p.className = 'now'; p.textContent = t.slice(1); } else p.textContent = t;
        out.appendChild(p);
      }
      box.classList.remove('hidden', 'out');
      const ps = [...out.children];
      ps.forEach((p, i) => setTimeout(() => p.classList.add('on'), 400 + i * 550));
      let done = false;
      const close = () => {
        if (done) return; done = true;
        box.classList.add('out');
        setTimeout(() => { box.classList.add('hidden'); res(); }, 800);
      };
      setTimeout(() => box.addEventListener('pointerdown', close, { once: true }), 600);
      setTimeout(close, 2600 + ps.length * 1300);
    });
  }

  // Бестиарий моря: кого встречал род
  $('btnBestiary').addEventListener('click', () => {
    audio.click();
    const list = $('bestiaryList'), seen = player.lineage.era2?.seen || {};
    list.innerHTML = '';
    for (const b of bestiary) {
      const d = document.createElement('div');
      const ok = seen[b.id];
      d.className = 'book-entry' + (ok ? '' : ' unseen');
      const h = document.createElement('h3');
      h.textContent = ok ? `${b.name}${b.size !== '—' ? ' · размер ' + b.size : ''}` : '??? — ещё не встречали';
      d.appendChild(h);
      if (ok) for (const t of [b.look, b.why, 'Как быть: ' + b.how]) { const q = document.createElement('p'); q.textContent = t; d.appendChild(q); }
      list.appendChild(d);
    }
    $('bestiaryPanel').classList.remove('hidden');
  });
  $('btnBestiaryClose').addEventListener('click', () => { audio.click(); $('bestiaryPanel').classList.add('hidden'); });

  // Дома моря: каждый идёт своим путём и в своём темпе
  // шкала отношений Дома: от кровной обиды до союза, число и сколько до следующей ступени
  function relMeter(v) {
    const box = document.createElement('div'); box.className = 'rel-meter';
    const tr = document.createElement('div'); tr.className = 'rm-track';
    for (const t of [-50, -15, 15, 50]) { const s = document.createElement('s'); s.style.left = ((t + 100) / 2) + '%'; tr.appendChild(s); }
    const m = document.createElement('i'); m.className = 'rm-mark'; m.style.left = ((Math.max(-100, Math.min(100, v)) + 100) / 2) + '%';
    m.style.background = v <= -15 ? '#ff6a5a' : v >= 15 ? '#7dff9a' : '#e8e4dc';
    tr.appendChild(m);
    const lab = document.createElement('div'); lab.className = 'rm-labels';
    lab.innerHTML = [['кровная обида', 12], ['обида', 34], ['равнодушие', 50], ['долг', 66], ['союз', 88]].map(([t, x]) => `<span style="left:${x}%">${t}</span>`).join('');
    const txt = document.createElement('p'); txt.className = 'rm-text';
    const next = v <= -50 ? `до простой обиды ещё ${-49 - v}` : v <= -15 ? `до равнодушия ещё ${-14 - v}` : v < 15 ? `до Долга ещё ${15 - v} — тогда придут на помощь` : v < 50 ? `в долгу перед тобой · до союза ещё ${50 - v}` : 'союз — самые верные';
    txt.textContent = `${v > 0 ? '+' : ''}${v} · ${relWord(v)} · ${next}`;
    box.append(tr, lab, txt);
    return box;
  }

  function showSeaHouses(listEl) {
    $('housesTitle').textContent = 'Дома моря';
    const mine = sea.sites?.holdings('player') || [];
    $('housesNote').textContent = (mine.length ? 'Твои владения: ' + mine.join(', ') + '. ' : '') + 'Дома живут сами: кормятся, растят рыб в гнёздах и эволюционируют по своему характеру. Убитая рыба Дома не вернётся — Дом слабеет, пока не вырастит новую.';
    const byId = Object.fromEntries([...Object.values(seaMutData.trees).flat(2), ...seaMutData.common].map((m) => [m.id, m]));
    const mutName = (id) => byId[id]?.name || id;
    for (const k of HOUSE_KEYS) {
      const I = sea.houses.info(k, mutName);
      const d = document.createElement('div'); d.className = 'book-entry house-' + k;
      const h = document.createElement('h3');
      h.textContent = `${I.title} — ${I.feud ? 'кровная обида' : relWord(I.rel)}${I.debt ? ' · спасли их рыбу' : ''}`;
      d.appendChild(h);
      d.appendChild(relMeter(I.rel));
      const add = (t) => { const q = document.createElement('p'); q.textContent = t; d.appendChild(q); };
      add(`Глава: ${I.head}. Поколение ${I.gen}, ступень ${I.tier} из 3${I.path.length ? ': ' + I.path.join(', ') : ''}.${I.next ? ' Дальше: ' + I.next + '.' : ' Путь в море пройден.'}`);
      add(`Гнездо ${'▮'.repeat(I.lv)}${'▯'.repeat(3 - I.lv)} · рыб ${I.pop} из ${I.popMax} · еды ${I.food}${I.hatch ? ` · новая рыба через ${I.hatch} с` : I.pop >= I.popMax ? ' · Дом полон' : ' · мало еды для кладки'}.`);
      if (I.comp) add('Состав: ' + I.comp + '.');
      if (I.holds?.length) add('Владения: ' + I.holds.join(', ') + '.');
      if (I.goal) add('Сейчас: ' + I.goal + '.');
      add(I.about + '.');
      if (I.mem.length) add('Помнят: ' + I.mem.join('; ') + '.');
      listEl.appendChild(d);
    }
    $('housesPanel').classList.remove('hidden');
  }
  $('btnHousesClose').addEventListener('click', () => { audio.click(); $('housesPanel').classList.add('hidden'); });
  $('btnEpMenu').addEventListener('click', () => { audio.click(); S.mode = 'play'; saveGame(); location.reload(); });

  // Книга Рода в меню паузы
  $('btnBook').addEventListener('click', () => {
    audio.click();
    const listEl = $('bookList');
    listEl.innerHTML = '';
    if (!lineageBook.length) { const p = document.createElement('p'); p.textContent = 'Пока ни одной страницы. Первая жизнь ещё продолжается.'; listEl.appendChild(p); }
    for (const e of lineageBook.slice().reverse()) {
      const d = document.createElement('div'); d.className = 'book-entry';
      const h = document.createElement('h3'); h.textContent = e.title;
      d.appendChild(h);
      for (const l of e.lines) { const p = document.createElement('p'); p.textContent = l; d.appendChild(p); }
      listEl.appendChild(d);
    }
    $('lineageBook').classList.remove('hidden');
  });
  $('btnBookClose').addEventListener('click', () => { audio.click(); $('lineageBook').classList.add('hidden'); });

  function finishRebirth(restart = false) {
    camera.snap(player.pos);
    S.lifeEnded = false;
    S.dying = 0;
    if (S.zoomBefore) camera.zoom = S.zoomBefore;
    player.body.object.scale.setScalar(1);
    effects.ring(player.pos, '#ffd88a', 40, 5, 0.5);
    hud.toast(restart ? 'Поколение заново' : `Поколение ${player.lineage.generation}`, 2.5);
    if (!restart && !S.heirSpoke) { S.heirSpoke = true; setTimeout(() => hud.toast('«Ты вернулась. Другая — и та же.»', 4, true), 2700); }
    if (player.bloodMemory) setTimeout(() => hud.showHint('Кровь помнит: мать дожила до Зрелости — оболочка крепче', 5), 5500);
    ep2.onNewLife(player);
    if (ep3.active) ep3.onNewLife(player);
    if (player.lineage.rootMark) player.body.mu.uRim.value.set('#d08a4a');
  }

  // ---------- пауза ----------
  function setPause(v) {
    S.paused = v;
    $('pause').classList.toggle('hidden', !v);
    if (v) {
      $('pauseMuts').textContent = player.lineage.mutations.map((id) => book.byId[id].name).join(', ') || 'нет';
      $('pausePath').textContent = pathLine(player.lineage.mutations);
      saveGame();
      $('saveNote').textContent = 'Род сохранён';
    }
  }
  $('btnPause').addEventListener('click', () => { audio.click(); setPause(true); });
  $('btnResume').addEventListener('click', () => { audio.click(); setPause(false); });
  $('btnToMenu').addEventListener('click', () => { audio.click(); saveGame(); location.reload(); });

  // ---------- настройки ----------
  function openSettings() {
    $('optVol').value = settings.volume; $('optMusic').value = settings.music; $('optSfx').value = settings.sfx;
    $('optQuality').value = store.get('quality', qualityName);
    $('optText').value = settings.text;
    $('optVibrate').checked = settings.vibrate;
    $('optSkip').checked = settings.skip;
    $('settings').classList.remove('hidden');
  }
  $('btnPauseSettings').addEventListener('click', () => { audio.click(); openSettings(); });
  $('btnTitleSettings').addEventListener('click', () => { audio.start(); audio.click(); openSettings(); });
  $('btnSettingsClose').addEventListener('click', () => { audio.click(); $('settings').classList.add('hidden'); });
  for (const [id, key] of [['optVol', 'volume'], ['optMusic', 'music'], ['optSfx', 'sfx']]) {
    $(id).addEventListener('input', (e) => { settings[key] = +e.target.value; applySettings(); });
  }
  $('optText').addEventListener('change', (e) => { settings.text = e.target.value; applySettings(); });
  $('optVibrate').addEventListener('change', (e) => { settings.vibrate = e.target.checked; applySettings(); buzz(40); });
  $('optSkip').addEventListener('change', (e) => { settings.skip = e.target.checked; applySettings(); });
  $('optQuality').addEventListener('change', (e) => {
    store.set('quality', e.target.value);
    if (S.mode === 'title') location.reload(); else $('qualityNote').classList.remove('hidden');
  });

  // ---------- сохранение ----------
  const SAVE_KEY = 'save1';
  function snapshot() {
    const p = player;
    const fx = (c) => ({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2) });
    return {
      v: 1, episode: 1, savedAt: Date.now(),
      lineage: p.lineage,
      trait: p.trait ? p.trait.id : null, bloodMemory: p.bloodMemory,
      player: { size: p.size, growth: p.growth, dna: p.dna, satiety: p.satiety, reserve: p.reserve, age: p.age, shell: p.shell, heading: p.heading, reachedMaturity: p.reachedMaturity, ...fx(p) },
      kin: ecosystem.kin().map((c) => ({ b: c.def.behavior, trait: c.trait ? c.trait.id : null, grow: c.grow || 0, slot: c.slot || 0, ...fx(c) })),
      founders: Object.fromEntries(Object.entries(ecosystem.founders).filter(([, c]) => c.alive).map(([k, c]) => [k, { ...fx(c), r: c.radius, hx: c.home.x, hz: c.home.z }])),
      book: lineageBook,
      log: { ...log },
      flags: { neighbors: !!director.flags.neighbors, garrLine: !!director.flags.garrLine, tzarraSaidGen: director.tzarraSaidGen },
      s: { divisions: S.divisions || 0, heirSpoke: !!S.heirSpoke, edgeWarned: S.edgeWarned, tut: S.tut, episodeDone: !!S.episodeDone },
      once,
      ep2: ep2.serialize(),
    };
  }
  function saveGame() {
    if (S.quick) return; // быстрая проверка не трогает настоящее сохранение
    if (S.mode !== 'play' || player.dead || S.dying > 0 || S.lifeEnded) return;
    // в море: текущая рыба, её кладки и мальки
    if (sea.active && sea.p && !sea.p.dead && !S.seaDying) player.lineage.era2.life = sea.serializeLife();
    store.set(SAVE_KEY, snapshot());
  }
  function restore(d) {
    const p = player;
    p.lineage = d.lineage;
    p.newLife({ trait: d.trait ? traitById[d.trait] : null, bloodMemory: d.bloodMemory });
    Object.assign(p, { size: d.player.size, growth: d.player.growth, dna: d.player.dna, satiety: d.player.satiety, reserve: d.player.reserve, age: d.player.age, heading: d.player.heading, reachedMaturity: d.player.reachedMaturity });
    p.pos.set(d.player.x, 0, d.player.z);
    p.shellMax = p.calcShellMax();
    p.shell = Math.min(p.shellMax, d.player.shell);
    p.visualScale = p.radius;
    p.body.setScale(p.radius);
    for (const k of d.kin) {
      const c = ecosystem.spawnKin(p, { x: k.x, z: k.z }, k.trait ? traitById[k.trait] : null, k.b);
      c.grow = k.grow; c.slot = k.slot;
      if (k.b === 'relative') c.pickWander(15, 85);
    }
    if (d.flags.neighbors) {
      director.flags.neighbors = true;
      director.flags.garrLine = d.flags.garrLine;
      director.tzarraSaidGen = d.flags.tzarraSaidGen;
      for (const [key, f] of Object.entries(d.founders)) {
        const c = ecosystem.spawnFounder(key, { x: f.x, z: f.z }, f.r);
        c.home.set(f.hx, 0, f.hz);
        if (key === 'silve') c.wander.set(0, 0, 0);
      }
    }
    lineageBook.push(...d.book);
    log = Object.assign(new LifeLog(p.lineage.generation, false), d.log);
    S.divisions = d.s.divisions; S.heirSpoke = d.s.heirSpoke; S.episodeDone = !!d.s.episodeDone; S.edgeWarned = d.s.edgeWarned; Object.assign(S.tut, d.s.tut);
    Object.assign(once, d.once);
    if (p.lineage.ep >= 2 && p.lineage.ep2) { ep2.activate(p, d.ep2); $('btnHouses').classList.remove('hidden'); }
    if (p.lineage.ep === 3 && p.lineage.ep3) ep3.activate(p);
    if (p.lineage.rootMark) p.body.mu.uRim.value.set('#d08a4a');
  }
  setInterval(saveGame, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
  addEventListener('pagehide', saveGame);

  // главное меню: продолжить или начать заново
  const saved = store.get(SAVE_KEY, null);
  if (saved && saved.v === 1) {
    $('btnContinue').classList.remove('hidden');
    const dt = new Date(saved.savedAt);
    const pad = (n) => String(n).padStart(2, '0');
    $('continueNote').textContent = `Поколение ${saved.lineage.generation} · мутаций ${saved.lineage.mutations.length} · ${pad(dt.getDate())}.${pad(dt.getMonth() + 1)} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    $('continueNote').classList.remove('hidden');
    $('btnStart').classList.add('ghost');
    if (saved.lineage.ep === 2) $('titleSub').textContent = 'Эпизод 2 · Чёрная клетка';
    if (saved.lineage.ep === 3) $('titleSub').textContent = 'Эпизод 3 · Пожиратель';
    if (saved.lineage.era === 2) $('titleSub').textContent = 'Эпоха II · Безбрежье';
  }
  $('btnContinue').addEventListener('click', () => {
    goLandscape();
    audio.start(); audio.click();
    try { restore(saved); } catch (e) { console.error('Сохранение повреждено', e); }
    startGame(true);
    if (player.lineage.era === 2) startSea();
  });
  $('btnConfirmNo').addEventListener('click', () => { audio.click(); $('confirm').classList.add('hidden'); });
  $('btnConfirmYes').addEventListener('click', () => {
    audio.click();
    $('confirm').classList.add('hidden');
    try { localStorage.removeItem('evo.' + SAVE_KEY); } catch { /* нет хранилища */ }
    goLandscape();
    playIntro();
  });

  const atk = $('btnAttack');
  atk.addEventListener('touchstart', (e) => { input.actions.attack = true; input.attackHeld = true; atk.classList.add('held'); e.preventDefault(); }, { passive: false });
  const atkUp = () => { input.attackHeld = false; atk.classList.remove('held'); };
  atk.addEventListener('touchend', atkUp); atk.addEventListener('touchcancel', atkUp);
  atk.addEventListener('mousedown', () => { input.actions.attack = true; input.attackHeld = true; });
  atk.addEventListener('mouseup', atkUp); atk.addEventListener('mouseleave', atkUp);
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
      if (e.code === 'KeyR') player.reserve = player.divideCost;
      if (e.code === 'KeyI') { player.god = !player.god; hud.toast(player.god ? 'Бессмертие: вкл' : 'Бессмертие: выкл', 1.5); }
      if (e.code === 'KeyV') { sim.scale = sim.scale > 1 ? 1 : 5; hud.toast('Время ×' + sim.scale, 1.5); }
      if (e.code === 'KeyE' && e.shiftKey && S.mode === 'play') playEnding();
      if (e.code === 'KeyN' && e.shiftKey && S.mode === 'play' && !ep2.active) { S.episodeDone = true; ep2.begin(player); $('btnHouses').classList.remove('hidden'); hud.toast('Эпизод 2 (отладка)', 2); }
    });
    // счётчик кадров
    renderer.gl.info.autoReset = false;
    const fpsEl = document.createElement('div');
    fpsEl.style.cssText = 'position:fixed;left:6px;bottom:4px;z-index:99;font:11px monospace;color:#9fe;opacity:.75;pointer-events:none';
    document.body.appendChild(fpsEl);
    let fpsN = 0, fpsT = performance.now();
    (function fpsLoop(now) {
      fpsN++;
      if (now - fpsT > 1000) { const info = renderer.gl.info.render; info.calls = Math.round(info.calls / fpsN); info.triangles = Math.round(info.triangles / fpsN); fpsEl.textContent = `${fpsN} к/с · ${info.calls} вызовов · ${(info.triangles / 1000) | 0}k треуг.`; fpsN = 0; fpsT = now; renderer.gl.info.reset(); }
      requestAnimationFrame(fpsLoop);
    })(fpsT);
  }

  addEventListener('resize', () => { shadow.resize(); renderer.resize(); cradle.resize(); effects.resize(); hall.resize(); if (S.mode === 'hall') renderer.view(hall.scene, hall.camera); });

  // ---------- цикл ----------
  let last = performance.now();
  // отладка: ускорение времени и бот (только с #debug)
  const sim = { scale: 1, bot: null };
  let skipRender = false;
  const render = () => { if (!skipRender) renderer.render(S.time); };
  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.min(0.05, (now - last) / 1000);
    last = now;
    const n = (debug || S.quick) && sim.scale > 1 ? sim.scale : 1;
    for (let i = 0; i < n; i++) { skipRender = i < n - 1; tick(n > 1 ? 0.05 : real); }
    skipRender = false;
  }
  function tick(dt) {
    S.time += dt;

    if (input.consume('pause') && S.mode === 'play' && !S.choosing && !S.lifeEnded) setPause(!S.paused);
    const frozen = S.paused || S.choosing || S.lifeEnded || S.dying > 0 || (S.mode !== 'title' && isPortrait());
    let wdt = frozen ? 0 : dt;
    // заморозка кадра на сильных ударах
    if (cfxA.hitstop > 0 && !sea.active) { cfxA.hitstop -= dt; wdt *= 0.08; }
    if (!sea.active && S.mode !== 'title') {
      juice.update(dt);
      if (S.mode === 'play') {
        cfx.update(dt);
        juice.wake(wdt, player.pos, player.heading, player.vel.length(), player.radius, '#e8fff8');
        // урон по клетке: число, красные края, толчок тела
        if (S.lastShell !== undefined && player.shell < S.lastShell - 0.4 && !player.dead) {
          const n = S.lastShell - player.shell;
          cfx.taken(n);
          juice.punch(player.body.object, 0.28, 0.25);
          juice.wave(player.pos, '#ff4a3a', 2.5, 0.3, 0.25);
        }
        S.lastShell = player.shell;
        if (player.shell > player.shellMax * 0.75) player.body.healWounds?.(wdt * 0.06);
      }
    }

    if (S.fade) {
      S.fade.t += dt;
      const k = Math.min(1, S.fade.t / S.fade.dur);
      renderer.fade = S.fade.from + (S.fade.to - S.fade.from) * k;
      if (k >= 1) { const r = S.fade.res; S.fade = null; r(); }
    }
    if (S.mode === 'hall') {
      hall.update(dt);
      render();
      cards.update(dt);
      return;
    }
    if (S.mode === 'cine') {
      shadow.update(dt);
      vision.update(dt);
      cutscenes.update(dt);
      cradle.update(dt, camera.free ? new THREE.Vector3(camera.cam.position.x, 0, camera.cam.position.z) : player.pos);
      food.update(dt, null, () => {});
      player.body.update(dt, player.vel, 0);
      effects.update(dt);
      render();
      return;
    }
    if (S.mode === 'recap') return; // «Ранее…» поверх тёмного экрана
    if (sea.active && (S.mode === 'play' || S.mode === 'fadeIn')) { seaTick(dt, wdt); return; }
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
      const move = debug && sim.bot ? sim.bot(dt) : input.update(camera.cam, player.pos);
      if (S.tut.step === 0 && move.lengthSq() > 0.01) {
        S.tut.moved += dt;
        if (S.tut.moved > 2.2) { S.tut.step = 1; hud.showHint('Плыви к зелёным огонькам — это еда', 7); }
      }
      // атака как в MOBA: кнопка выбирает ближнюю цель, клетка подплывает и кусает
      if (input.consume('attack') || (input.attackHeld && !S.attackT)) {
        const t = player.mod.bite ? ecosystem.attackTarget(player) : null;
        if (t) { S.attack = t; S.attackT = 1.6; }
        else if (!player.mod.bite && !S.saidNoJaw) { S.saidNoJaw = true; hud.showHint('Чтобы кусать, нужна мутация «Челюсть»', 4); }
      }
      if (S.attack) {
        S.attackT -= dt;
        const t = S.attack;
        if (!t.alive || S.attackT <= 0 || (move.lengthSq() > 0.05 && !input.target)) { S.attack = null; S.attackT = 0; }
        else {
          if (!ecosystem.playerBite(player, t)) {
            move.set(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
            if (move.lengthSq() > 0) move.normalize();
          } else if (!input.attackHeld) { S.attack = null; S.attackT = 0; }
          input.target = null;
        }
      }
      // поделиться едой с мирной клеткой Дома — так растут отношения
      updateGift(dt, frozen);
      if (ep2.active) { questsI.update(dt); eventsI.update(dt); }
      cradleGoal(dt);
      let dashReq = input.consume('dash');
      if (input.consume('divide') && !frozen) divide();
      // вспыльчивая сама бросается на врагов
      if (!frozen && player.mod.hot && player.dashCd <= 0 && rng.chance(wdt * 0.25)) {
        const foe = ecosystem.creatures.find((c) => c.alive && !c.kin && !c.founder && c.def.behavior === 'hunter' && c.pos.distanceTo(player.pos) < 6);
        if (foe) { player.heading = Math.atan2(foe.pos.x - player.pos.x, foe.pos.z - player.pos.z); player.vel.set(Math.sin(player.heading) * 6, 0, Math.cos(player.heading) * 6); }
      }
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
        // голос Источника: засиделась на мелководье (раз за жизнь, после первой мутации)
        const lifeKey = player.lineage.generation + ':' + (S.restarts || 0);
        if (S.lifeKey !== lifeKey) { S.lifeKey = lifeKey; S.goldenT = 0; S.goldenSaid = false; S.creaked = false; }
        if (zone === 'golden' && player.lineage.mutations.length > 0) S.goldenT += wdt; else S.goldenT = Math.max(0, S.goldenT - wdt * 0.5);
        if (S.goldenT > 50 && !S.goldenSaid) { S.goldenSaid = true; hud.toast('«' + lines.voice.golden + '»', 4, true); }
        // Тёмная скала: Источник молчит, только скрипит дерево
        if (!S.creaked && Math.hypot(player.pos.x - WORLD.tree.x, player.pos.z - WORLD.tree.z) < 80) { S.creaked = true; audio.creak(); }
        ecosystem.update(wdt, player);
        ep2.update(wdt, player, zone);
        ep3.update(wdt, player);
        updateMinimap(dt);
        ep2.calmRift = !!ep3.fight;
        director.update(wdt);
        food.update(wdt, { x: player.pos.x, z: player.pos.z, radius: player.radius, canEat: player.canEat, pull: true }, onEat);
        if (player.dna >= player.dnaNeed && !S.choosing) offerMutation();
        if (!S.episodeDone && player.lineage.generation >= 3 && player.size === 3 && player.lineage.mutations.length >= 4 && !player.dead) playEnding();
        const ardan = ecosystem.founders.ardan;
        if (ardan && ardan.pos.distanceTo(player.pos) < 6) log.nearArdan += wdt;
        if (director.flags.neighbors) log.sawNeighbors = true;
        if (player.shell < player.shellMax * 0.15 && player.lastHitBy) { if (log.lowSince < 0) log.lowSince = S.time; }
        else if (log.lowSince >= 0) { if (S.time - log.lowSince > 3) log.escapes++; log.lowSince = -1; }
        if (player.reserve >= player.divideCost) onceHint('divide', input.touch ? 'Запас полон — нажми кнопку деления справа, чтобы родить дочь' : 'Запас полон — нажми E, чтобы родить дочь', 7);
        if (player.dead && !S.dying && !S.lifeEnded) beginDeath();
      } else {
        player.body.update(0.0001, player.vel, 0);
      }
      if (S.dying > 0 && !S.lifeEnded) {
        S.dying -= dt;
        // клетка гаснет и рассыпается светом
        const k = Math.max(0, S.dying / 1.8);
        player.body.object.scale.setScalar(0.3 + 0.7 * k);
        player.body.mu.uAge.value = 1 - k;
        player.vel.multiplyScalar(0.9);
        camera.zoom = Math.max(0.6, camera.zoom - dt * 0.2);
        if (S.dying <= 0) endLife();
      }
      camera.update(dt, player.pos, player.vel);
      // рядом с Пожирателем камера отъезжает, чтобы был виден бой
      const bossNear = ep3.dev?.body.object.visible ? Math.max(0, 1 - Math.hypot(ep3.dev.pos.x - player.pos.x, ep3.dev.pos.z - player.pos.z) / 45) : 0;
      S.bossZoom = (S.bossZoom || 0) + ((ep3.fight ? 1 : bossNear) - (S.bossZoom || 0)) * Math.min(1, dt * 1.5);
      camera.baseDist = (8 + player.radius * 6 + (player.mod.view || 0) * 20) * (innerHeight < 520 ? 0.8 : 1) * (1 + S.bossZoom * 1.3);
      cradle.update(wdt || dt * 0.2, player.pos);
      hud.update(player, dt, ecosystem.kin('daughter'));
    }
    effects.update(frozen ? dt * 0.3 : dt);
    bubbles.update(frozen ? 0 : dt, camera.cam);
    cards.update(dt);
    render();
  }
  requestAnimationFrame(frame);
  window.__evo = { questsI, eventsI, player, camera, cradle, food, renderer, S, scene, ecosystem, director, saveGame, snapshot, shadow, cutscenes, playEnding, playEnding2, vision, ep3, sea, seaStory, hud, audio, input, sim, lineageBook, log: () => log, ep2, startEp2: () => { S.episodeDone = true; ep2.begin(player); $('btnHouses').classList.remove('hidden'); }, startEp3: () => { if (!ep2.active) { S.episodeDone = true; ep2.begin(player); } player.lineage.ep2.done = true; ep3.begin(player); }, playEnding3 };
}

boot().catch((e) => {
  console.error(e);
  $('loadNote').textContent = 'Не удалось запустить игру: ' + e.message;
});
