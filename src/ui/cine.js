// Оформление кат-сцен: полосы кино, субтитры, кнопка «Пропустить» (появляется через 2 секунды).
const $ = (id) => document.getElementById(id);

export class Cine {
  constructor() {
    this.el = $('cine');
    this.sub = $('cineSub');
    this.who = $('cineWho');
    this.text = $('cineText');
    this.skipBtn = $('btnSkip');
    this.skipBtn.addEventListener('click', () => this.onSkip?.());
    addEventListener('keydown', (e) => { if (this.on && (e.code === 'Escape' || e.code === 'Enter') && this.skipBtn.classList.contains('on')) this.onSkip?.(); });
    this.on = false;
  }

  begin(onSkip, bars = true) {
    this.on = true;
    this.onSkip = onSkip;
    this.el.classList.remove('hidden');
    this.el.classList.toggle('bars', bars);
    requestAnimationFrame(() => this.el.classList.add('in'));
    this.skipBtn.classList.remove('on');
    clearTimeout(this.skipTimer);
    this.skipTimer = setTimeout(() => this.skipBtn.classList.add('on'), 2000);
  }

  say(text, who = 'Голос') {
    if (!text) { this.sub.classList.remove('on'); return; }
    this.who.textContent = who;
    this.text.textContent = text;
    this.sub.classList.remove('on');
    void this.sub.offsetWidth;
    this.sub.classList.add('on');
  }

  end() {
    this.on = false;
    this.onSkip = null;
    clearTimeout(this.skipTimer);
    this.sub.classList.remove('on');
    this.el.classList.remove('in');
    setTimeout(() => { if (!this.on) this.el.classList.add('hidden'); }, 600);
  }
}
