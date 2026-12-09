import * as THREE from 'three';
import { relWord, Houses, HOUSE_TITLE } from '../world/houses.js';
import { FrostShell } from '../world/frost.js';
import { Creature } from '../creatures/creature.js';
import { WORLD } from '../world/cradle.js';

// Эпизод 2 «Чёрная клетка»: Дома, обиды и долги, Скверна и иней, события-последствия,
// Чешуя Ваэлора и зов Разлома. Состояние эпизода живёт в роду (player.lineage.ep2).

const SCALE_POS = new THREE.Vector3(-42, 0, -126);
const PAL_NAME = { garr: 'Гарра', silve: 'Сильвэ', ardan: 'Ардана', tzarra: 'Тзарры', morg: 'Морга' };

export class Episode2 {
  constructor(d) {
    Object.assign(this, d); // scene, eco, effects, food, cradle, hud, audio, bubbles, lines, rng, hooks
    this.active = false;
    this.houses = new Houses(this.eco, this.rng, this.effects, {
      relChanged: (key, from, to) => this.hud.toast(`«${this.lines.rel[to > from ? 'up' : 'down'][key]}»`, 3.2, true),
      // каждое изменение видно: на сколько и к чему ведёт
      relDelta: (key, from, to, why) => {
        if (from === to) return;
        const el = document.getElementById('relPop');
        if (!el) return;
        const need = to < 15 ? ` · до Долга ${15 - to}` : to < 50 ? ' · придут на помощь' : ' · союз';
        el.innerHTML = '';
        const b = document.createElement('b'); b.textContent = (to > from ? '+' : '') + (to - from); b.className = to > from ? 'up' : 'down';
        const s = document.createElement('span'); s.textContent = ` ${HOUSE_TITLE[key]}: ${relWord(to)} (${to})${need}`;
        el.append(b, s);
        el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
        clearTimeout(this.relPopT); this.relPopT = setTimeout(() => el.classList.remove('on'), 3600);
      },
      helped: (key) => this.hud.showHint(this.lines.rel.helped.replace('{house}', PAL_NAME[key]), 3.5),
      succession: (key, name, gen) => { this.hud.showHint(`${HOUSE_TITLE[key]}: новый глава — ${name} (${gen}-й)`, 4); this.succeeded = true; },
      morgTouch: (t, m) => this.morgTouch(t, m),
    });
    this.statues = [];
    this.saidT = 0;
  }

  get st() { return this.player.lineage.ep2; }

  // новый эпизод: вызывается один раз, после финала эпизода 1
  begin(player) {
    player.lineage.ep = 2;
    player.lineage.ep2 = { startGen: player.lineage.generation, algae: 0, meat: 0, riftT: 0, smallOpenDeath: false, events: {}, called: false, said: {} };
    this.activate(player, null);
    setTimeout(() => { if (player.lineage.era !== 2) this.hud.toast('«' + this.lines.voice.start + '»', 6, true); }, 1500);
  }

  activate(player, saved) {
    this.player = player;
    this.active = true;
    player.riftOpen = true;
    this.houses.start(player, saved?.houses);
    if (!this.frost) this.frost = new FrostShell(player.body, 3, 18);
    if (!player.lineage.scale) this.makeScale();
    for (const s of saved?.statues || []) this.addStatue(s);
    this.applyLife();
  }

  // то, что действует всю эту жизнь
  applyLife() {
    this.food.bloom = this.st.events.bloom ? 1.5 : 1;
  }

  // ---------- Чешуя Ваэлора ----------
  makeScale() {
    if (this.scale) return;
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.9); shape.quadraticCurveTo(0.85, -0.3, 0.55, 0.55); shape.quadraticCurveTo(0, 1.0, -0.55, 0.55); shape.quadraticCurveTo(-0.85, -0.3, 0, -0.9);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    geo.center();
    const mat = new THREE.MeshPhysicalMaterial({ color: '#ffcf6a', emissive: new THREE.Color('#ff9a20'), emissiveIntensity: 0.9, metalness: 0.9, roughness: 0.25, clearcoat: 1 });
    const flake = new THREE.Mesh(geo, mat);
    flake.scale.setScalar(1.3);
    flake.rotation.x = -1.0;
    const spin = new THREE.Group(); spin.add(flake);
    g.add(spin);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; float sc = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy*sc; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; uniform float uT; void main(){ vec2 d = vUv-0.5; float r = length(d)*2.0; float ang = atan(d.y,d.x); float rays = pow(abs(cos(ang*3.0 + uT*0.4)), 30.0)*exp(-r*2.0)*0.5; float a = (exp(-r*5.0)*0.9 + exp(-r*2.0)*0.15 + rays) * (0.75 + 0.25*sin(uT*2.0)); gl_FragColor = vec4(vec3(1.0,0.78,0.35)*a, a); }',
    }));
    g.add(halo);
    const y = this.cradle.heightAt(SCALE_POS.x, SCALE_POS.z) + 1.1;
    g.position.set(SCALE_POS.x, y, SCALE_POS.z);
    this.scene.add(g);
    this.scale = { g, flake: spin, halo };
  }

  removeScale() {
    if (!this.scale) return;
    this.scene.remove(this.scale.g);
    this.scale = null;
  }

  // ---------- Застывшие ----------
  addStatue(s) {
    const def = { name: 'Застывшая', palette: s.pal, mutations: s.muts || [], hp: 999, speed: 0, behavior: 'none', radius: [s.r, s.r] };
    const c = new Creature(def, 'statue', { x: s.x, z: s.z }, this.rng);
    this.freezeLook(c);
    c.frozen = true; c.riftOk = true;
    this.eco.scene.add(c.object);
    this.eco.creatures.push(c);
    this.statues.push(c);
  }

  freezeLook(c) {
    const f = new FrostShell(c.body, Math.floor(c.radius * 100), 14);
    f.set(1);
    c.body.mu.uInner.value.set('#1a0828');
    c.body.mu.uAge.value = 0.55;
    c.body.mu.uRim.value.set('#9a6cff');
  }

  morgTouch(t, morg) {
    const p = this.player;
    if (t === p) {
      p.frost = Math.min(100, (p.frost || 0) + 30 * this.frostMul());
      this.effects.burst(p.pos, '#a35cff', 22, 2.5, 0.35, 1.2);
      this.audio.whisper(1.5);
      this.bubbles.say(morg, morg.name || 'Морг', this.rng.pick(this.lines.morg), '#c9a4ff', 2.6);
      return;
    }
    // живая клетка застывает навсегда
    t.frozen = true;
    t.riftOk = true;
    if (t.kin) {
      t.kin = false;
      p.lostDaughters = (p.lostDaughters || 0) + 1;
      this.hud.toast(t.def.behavior === 'daughter' ? 'Дочь застыла' : 'Родственница застыла', 2.8);
      this.audio.kinLost();
    }
    if (t.house) this.houses.members = this.houses.members.filter((c) => c !== t);
    this.freezeLook(t);
    this.statues.push(t);
    this.effects.burst(t.pos, '#a35cff', 30, 2, 0.4, 1.6);
    this.effects.ring(t.pos, '#7a3aff', 30, 3, 0.4);
    if (Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) < 20) this.bubbles.say(morg, morg.name || 'Морг', this.rng.pick(this.lines.morg), '#c9a4ff', 2.6);
    // не больше 14 статуй
    while (this.statues.length > 14) {
      const old = this.statues.shift();
      if (this.eco.creatures.includes(old)) this.eco.remove(old);
    }
  }

  frostMul() {
    const m = this.player.mod;
    return (m.cold ? 1 / 3 : 1) * (1 - (m.frostRes || 0));
  }

  // ---------- каждый кадр ----------
  update(dt, player, zone) {
    if (!this.active || !dt) return;
    this.player = player;
    const st = this.st;
    this.houses.update(dt, player);
    const t = performance.now() / 1000;

    // иней
    const inRift = player.pos.z < -104 && Math.abs(player.pos.x) < 62;
    const b = this.cradle.blightAt(player.pos.x, player.pos.z);
    let rate = inRift ? (this.calmRift ? -2 : 3) : -6; // в бою с Пожирателем Разлом не морозит
    if (b > 0) rate = 3 + 14 * b;
    if (rate > 0) rate *= this.frostMul();
    if (!player.dead) player.frost = Math.max(0, Math.min(100, (player.frost || 0) + rate * dt));
    const fk = (player.frost || 0) / 100;
    this.frost.set(fk);
    player.body.mu.uCold.value = Math.max(player.mod.cold ? 1 : 0, fk);
    if (fk > 0.15 && !st.said.frost) { st.said.frost = true; this.hud.toast('«' + this.lines.voice.firstFrost + '»', 4, true); }
    if (fk > 0.6 && !this.warned) { this.warned = true; this.hud.showHint('Иней растёт — уплывай из Разлома. Новая мутация растопит его', 5); }
    if (fk < 0.3) this.warned = false;
    if (player.frost >= 100 && !player.dead && !player.god) {
      player.dead = true; player.deathCause = 'frozen'; player.lastHitBy = null;
      this.effects.burst(player.pos, '#a35cff', 40, 2, 0.5, 2);
    }
    if (inRift) st.riftT += dt;
    // у Разлома темнеет
    const dark = Math.min(1, Math.max(0, (-player.pos.z - 96) / 22));
    this.cradle.mood = dark * 0.6;

    // чешуя
    if (this.scale) {
      this.scale.flake.rotation.y += dt * 0.9;
      this.scale.flake.position.y = Math.sin(t * 1.4) * 0.2;
      this.scale.halo.material.uniforms.uT.value = t;
      const d = Math.hypot(player.pos.x - SCALE_POS.x, player.pos.z - SCALE_POS.z);
      if (d < 32 && !st.said.scale) { st.said.scale = true; this.hud.toast('«' + this.lines.voice.scaleNear + '»', 5, true); }
      if (d < 1.6 + player.radius && !player.dead) {
        player.lineage.scale = true;
        player.recalc();
        this.effects.ring(this.scale.g.position, '#ffd27a', 60, 6, 0.6);
        this.effects.burst(this.scale.g.position, '#fff0c8', 40, 4, 0.5, 1.6);
        this.removeScale();
        this.hooks.scaleFound?.();
      }
    }

    // подсказки Тзарры
    this.saidT -= dt;
    const tz = this.eco.founders.tzarra;
    if (tz?.alive && this.saidT <= 0 && tz.pos.distanceTo(player.pos) < 5.5) {
      this.saidT = 40;
      const text = !player.lineage.scale && !st.said.tzScale ? (st.said.tzScale = true, this.lines.tzarra.scale) : this.lines.tzarra.blight;
      this.bubbles.say(tz, tz.name || 'Тзарра', text, '#9dffbf', 5);
    }

    // зов Разлома
    if (!st.called && player.lineage.generation >= st.startGen + 2 && player.size === 3 && !player.dead) {
      st.called = true;
      this.hud.toast('«' + this.lines.voice.call + '»', 5, true);
      setTimeout(() => this.hud.showHint('Плыви на север, к Разлому', 6), 5200);
    }
    if (st.called && !st.done && inRift && player.pos.z < -108 && !player.dead) {
      st.done = true;
      this.hooks.climax?.();
    }
  }

  onEat(kind) {
    if (!this.active) return;
    if (kind === 'algae') this.st.algae++;
    else if (kind === 'meat') this.st.meat++;
  }

  // мутация снимает иней
  onMutate() {
    if (!this.active) return;
    const p = this.player;
    if ((p.frost || 0) > 15) {
      this.effects.ring(p.pos, '#ffe9b0', 40, 5, 0.5);
      setTimeout(() => this.hud.toast('«' + this.lines.voice.cured + '»', 3.5, true), 900);
    }
    p.frost = 0;
  }

  onDeath(player, zone) {
    if (!this.active) return;
    if (player.size === 1 && player.deathCause === 'shell' && (zone === 'meadow' || zone === 'edge')) this.st.smallOpenDeath = true;
  }

  // новая жизнь: обиды стираются на 20%, проверяем события
  onNewLife(player) {
    if (!this.active) return;
    this.player = player;
    player.riftOpen = true;
    player.frost = 0;
    this.houses.inherit(player);
    this.succeeded = false;
    if (this.houses.sister) { const s = this.houses.sister; if (s.alive) { s.isSister = false; } this.houses.sister = null; }
    this.runEvents(player);
    this.applyLife();
  }

  card(id) {
    const e = this.lines.events[id];
    setTimeout(() => { this.hud.toast(e.title, 3.2); this.hud.showHint(e.text, 6); this.audio.bell(330, 0.05); }, 3600);
  }

  runEvents(player) {
    const st = this.st, ev = st.events, R = this.houses.rels(player);
    const total = st.algae + st.meat;
    if (!ev.bloom && st.algae >= 120 && st.algae / Math.max(1, total) >= 0.75) {
      ev.bloom = true;
      this.houses.change('garr', -20);
      for (let i = 0; i < 2; i++) this.houses.spawnMember('garr');
      this.card('bloom');
      setTimeout(() => this.hud.toast('«' + this.lines.voice.bloom + '»', 5, true), 9000);
      player.recalc();
      return;
    }
    this.houses.hunt = false;
    if (R.garr <= -30 || st.smallOpenDeath) {
      st.smallOpenDeath = false;
      this.houses.hunt = true;
      for (let i = 0; i < 2; i++) this.houses.spawnMember('garr');
      this.card('garrHunt');
      return;
    }
    if (!ev.frozen && st.riftT >= 120) { ev.frozen = true; this.card('frozen'); return; }
    if (R.ardan >= 50) {
      const a = this.rng.float(0, 6.28);
      const s = this.houses.spawnMember('ardan', { x: player.pos.x + Math.cos(a) * 4, z: player.pos.z + Math.sin(a) * 4 });
      s.isSister = true; s.name = 'Сестра из Арданов';
      this.houses.sister = s;
      if (!ev.sister) { ev.sister = true; this.card('sister'); }
    }
  }

  // черта дочери: после «Застывших» половина рождается с лиловой меткой
  daughterTrait(base, traitById) {
    if (this.active && this.st.events.frozen && this.rng.chance(0.45) && traitById.violet) return traitById.violet;
    return base;
  }

  serialize() {
    if (!this.active) return null;
    return {
      houses: this.houses.serialize(),
      statues: this.statues.filter((c) => this.eco.creatures.includes(c)).map((c) => ({ x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1), r: +c.radius.toFixed(2), pal: c.def.palette, muts: c.def.mutations })),
    };
  }
}

// существо без поведения (статуи)
Creature.prototype.behaviors.none = function none() {};
export { SCALE_POS, WORLD };
