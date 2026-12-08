// Показатели на экране.
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = $('hud');
    this.shell = $('shellFill');
    this.food = $('foodFill');
    this.foodBar = $('foodBar');
    this.frostBar = $('frostBar');
    this.frostFill = $('frostFill');
    this.ring = $('ageRing');
    this.pips = [...$('sizePips').children];
    this.gen = $('genLabel');
    this.dna = $('dna');
    this.clip = $('dnaClipRect');
    this.hint = $('hint');
    this.toastEl = $('toast');
    this.dashBtn = $('btnDash');
    this.dashCd = $('dashCd');
    if (matchMedia('(pointer: coarse)').matches) $('divideKey').style.display = 'none';
    this.buildHelix();
    this.last = {};
    this.toastTimer = 0;
    this.hintTimer = 0;
  }

  buildHelix() {
    const W = 300, H = 40, turns = 6, N = 120;
    const a = [], b = [], rungs = [];
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * W;
      const ph = (i / N) * turns * Math.PI * 2;
      a.push(`${x.toFixed(1)},${(H / 2 + Math.sin(ph) * 12).toFixed(1)}`);
      b.push(`${x.toFixed(1)},${(H / 2 - Math.sin(ph) * 12).toFixed(1)}`);
      if (i % 4 === 2) rungs.push(`<line x1="${x.toFixed(1)}" y1="${(H / 2 + Math.sin(ph) * 12).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(H / 2 - Math.sin(ph) * 12).toFixed(1)}"/>`);
    }
    const svg = `<path d="M${a.join(' L')}"/><path d="M${b.join(' L')}"/>${rungs.join('')}`;
    $('helixBg').innerHTML = svg;
    $('helixFg').innerHTML = svg;
  }

  show(v) { this.el.classList.toggle('hidden', !v); }

  set(key, val, fn) { if (this.last[key] !== val) { this.last[key] = val; fn(val); } }

  update(p, dt, daughters = []) {
    const resOff = Math.round(276.5 * (1 - Math.min(1, p.reserve / p.divideCost)));
    this.set('res', resOff, (v) => (document.getElementById('reserveRing').style.strokeDashoffset = v));
    const ready = p.reserve >= p.divideCost && daughters.length < 3 && !p.dead;
    this.set('ready', ready, (v) => document.getElementById('btnDivide').classList.toggle('ready', v));
    const sig = daughters.map((d) => (d.trait ? d.trait.id : '') + (d.danger > 0 ? '!' : '')).join(',');
    this.set('daughters', sig, () => {
      const box = document.getElementById('daughters');
      box.innerHTML = '';
      for (const d of daughters) {
        const el = document.createElement('i');
        el.className = 'dot' + (d.trait?.fx.golden ? ' gold' : '') + (d.danger > 0 ? ' danger' : '');
        el.title = d.trait ? `${d.trait.name}: ${d.trait.desc}` : 'Дочь';
        box.appendChild(el);
      }
    });
    const shellPct = Math.round((p.shell / p.shellMax) * 100);
    this.set('shell', shellPct, (v) => (this.shell.style.width = v + '%'));
    const foodPct = Math.round(p.satiety);
    this.set('food', foodPct, (v) => { this.food.style.width = v + '%'; this.foodBar.classList.toggle('low', v < 20); });
    const fr = Math.round(p.frost || 0);
    this.set('frost', fr, (v) => { this.frostBar.classList.toggle('hidden', v < 1); this.frostBar.classList.toggle('high', v > 70); this.frostFill.style.width = v + '%'; });
    const ageOff = Math.round(276.5 * (1 - p.ageFrac));
    this.set('age', ageOff, (v) => (this.ring.style.strokeDashoffset = v));
    const stage = p.ageStage();
    this.set('stage', stage, (v) => (this.ring.style.stroke = v === 'young' ? '#7ff0b0' : v === 'prime' ? '#ffd88a' : '#9aa3a8'));
    this.set('size', p.size, (v) => this.pips.forEach((pip, i) => pip.classList.toggle('on', i < v)));
    this.set('gen', p.lineage.generation, (v) => (this.gen.textContent = `Поколение ${v} · Род Безымянных`));
    const dnaW = Math.round(Math.min(1, p.dna / p.dnaNeed) * 300);
    this.set('dna', dnaW, (v) => { this.clip.setAttribute('width', v); this.dna.classList.toggle('full', v >= 300); });
    const hasDash = !!p.mod.dash;
    this.set('dashOn', hasDash, (v) => this.dashBtn.classList.toggle('locked', !v));
    this.set('biteOn', !!p.mod.bite, (v) => document.getElementById('btnAttack').classList.toggle('locked', !v));
    this.set('suckOn', !!p.mod.sucker, (v) => document.getElementById('btnSuck').classList.toggle('locked', !v));
    this.set('suckActive', !!p.suck, (v) => document.getElementById('btnSuck').classList.toggle('cd', v));
    const cd = Math.ceil(p.dashCd);
    this.set('dashCd', cd, (v) => { this.dashCd.textContent = v > 0 ? v : ''; this.dashBtn.classList.toggle('cd', v > 0); });

    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) this.toastEl.classList.remove('on'); }
    if (this.hintTimer > 0) { this.hintTimer -= dt; if (this.hintTimer <= 0) this.hint.classList.remove('on'); }
  }

  toast(text, sec = 2.4, voice = false) {
    this.toastEl.textContent = text;
    this.toastEl.classList.toggle('voice', voice);
    this.toastEl.classList.add('on');
    this.toastTimer = sec;
  }

  showHint(text, sec = 6) {
    this.hint.textContent = text;
    this.hint.classList.add('on');
    this.hintTimer = sec;
  }
  hideHint() { this.hint.classList.remove('on'); this.hintTimer = 0; }
}
