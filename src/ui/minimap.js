// Мини-карта как в MOBA: кто где, откуда опасность, куда плыть.
// Север — вверх (камера всегда смотрит на север). Касание — увеличить/уменьшить.

const HOUSE_COLORS = { garr: '#ff6a4a', silve: '#f2f6ff', ardan: '#5ab4ff', tzarra: '#4fe08a', morg: '#b070ff' };

export class Minimap {
  constructor(el, arrowEl, vignetteEl) {
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.arrow = arrowEl;
    this.vignette = vignetteEl;
    this.t = 0;
    this.acc = 0;
    this.big = false;
    el.addEventListener('click', () => { this.big = !this.big; el.classList.toggle('big', this.big); this.acc = 1; });
  }

  // data: { R, zones, player, heading, dots:[{x,z,c,r,ring,pulse,label}], marks:[{x,z,type,c}], threat:{x,z,level} }
  update(dt, data) {
    this.t += dt;
    this.acc += dt;
    this.updateThreat(data);
    if (this.acc < 0.1) return;
    this.acc = 0;
    const cvs = this.canvas, ctx = this.ctx;
    const css = this.el.clientWidth || 120;
    const px = Math.round(css * Math.min(2, devicePixelRatio || 1));
    if (cvs.width !== px) { cvs.width = px; cvs.height = px; }
    // большая карта: в обычном виде — окно вокруг игрока, по касанию — всё море
    const local = data.view && data.view < data.R && !this.big;
    const span = local ? data.view : data.R;
    const cx = local ? data.player.x : 0, cz = local ? data.player.z : 0;
    const S = px / 2, k = (S * 0.94) / span;
    const X = (x) => S + (x - cx) * k, Y = (z) => S + (z - cz) * k;
    // важная метка за краем окна — прижать к краю, чтобы было видно направление
    const edge = (x, y) => { const dx = x - S, dy = y - S, d = Math.hypot(dx, dy), lim = S * 0.86; return d > lim ? [S + dx / d * lim, S + dy / d * lim, true] : [x, y, false]; };
    ctx.clearRect(0, 0, px, px);
    ctx.save();
    ctx.beginPath(); ctx.arc(S, S, S * 0.97, 0, Math.PI * 2); ctx.clip();
    // зоны
    ctx.fillStyle = '#071c22'; ctx.fillRect(0, 0, px, px);
    if (local) { ctx.fillStyle = '#04121a'; ctx.beginPath(); ctx.arc(X(0), Y(0), data.R * k + px, 0, Math.PI * 2); ctx.arc(X(0), Y(0), data.R * k, 0, Math.PI * 2, true); ctx.fill(); }
    for (const z of data.zones) {
      ctx.fillStyle = z.c;
      if (z.rect) { const [x0, z0, x1, z1] = z.rect; ctx.fillRect(X(x0), Y(z0), (x1 - x0) * k, (z1 - z0) * k); }
      else { ctx.beginPath(); ctx.arc(X(z.x || 0), Y(z.z || 0), z.r * k, 0, Math.PI * 2); ctx.fill(); }
    }
    // метки (лужи, статуи, цели)
    for (const m of data.marks) {
      let x = X(m.x), y = Y(m.z), out = false;
      if (local && (m.type === 'goal' || m.type === 'star' || m.type === 'lair')) [x, y, out] = edge(x, y);
      if (m.type === 'blob') { ctx.fillStyle = m.c; ctx.beginPath(); ctx.arc(x, y, m.r * k, 0, Math.PI * 2); ctx.fill(); }
      else if (m.type === 'star') this.star(x, y, S * (out ? 0.055 : 0.07) * (1 + Math.sin(this.t * 4) * 0.15), m.c);
      else if (m.type === 'goal') {
        const r = S * (0.09 + 0.03 * Math.sin(this.t * 5));
        ctx.strokeStyle = m.c; ctx.lineWidth = px * 0.012; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, Math.PI * 2); ctx.fillStyle = m.c; ctx.fill();
      } else if (m.type === 'site') {
        // объект: квадрат в цвете хозяина
        const a = S * 0.032;
        ctx.fillStyle = m.c; ctx.fillRect(x - a, y - a, a * 2, a * 2);
        ctx.strokeStyle = '#000b'; ctx.lineWidth = px * 0.005; ctx.strokeRect(x - a, y - a, a * 2, a * 2);
      } else if (m.type === 'nest') {
        // гнездо Дома: угодья цветом Дома и ромб в центре
        ctx.fillStyle = m.c + '22'; ctx.beginPath(); ctx.arc(x, y, m.r * k, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = m.c + '88'; ctx.lineWidth = px * 0.006; ctx.stroke();
        const a = S * 0.05;
        ctx.fillStyle = m.c; ctx.beginPath(); ctx.moveTo(x, y - a); ctx.lineTo(x + a, y); ctx.lineTo(x, y + a); ctx.lineTo(x - a, y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#000a'; ctx.stroke();
      } else if (m.type === 'lair') {
        ctx.fillStyle = `rgba(160,90,255,${0.35 + 0.25 * Math.sin(this.t * 3)})`;
        ctx.beginPath(); ctx.arc(x, y, S * 0.12, 0, Math.PI * 2); ctx.fill();
        this.skull(x, y, S * 0.07);
      }
    }
    // существа
    for (const d of data.dots) {
      const x = X(d.x), y = Y(d.z);
      const r = Math.max(px * 0.012, (d.r || 0.8) * k * (d.scale || 1.6));
      if (d.pulse) { ctx.fillStyle = d.c + '55'; ctx.beginPath(); ctx.arc(x, y, r * (1.8 + Math.sin(this.t * 6) * 0.5), 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = d.c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (d.ring) { ctx.strokeStyle = '#000a'; ctx.lineWidth = px * 0.008; ctx.stroke(); }
      if (d.label && this.big) { ctx.fillStyle = '#fff'; ctx.font = `${Math.round(px * 0.045)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(d.label, x, y - r - px * 0.012); }
    }
    // окно: подпись масштаба
    if (local) { ctx.fillStyle = 'rgba(255,216,138,0.5)'; ctx.font = `${Math.round(px * 0.05)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('нажми — всё море', S, px * 0.93); }
    // игрок — стрелка
    const p = data.player;
    ctx.save();
    ctx.translate(X(p.x), Y(p.z));
    ctx.rotate(Math.PI - data.heading);
    const a = px * 0.045;
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000'; ctx.lineWidth = px * 0.008;
    ctx.beginPath(); ctx.moveTo(0, -a * 1.3); ctx.lineTo(a * 0.85, a); ctx.lineTo(0, a * 0.45); ctx.lineTo(-a * 0.85, a); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    // рамка
    ctx.strokeStyle = 'rgba(255,216,138,0.55)'; ctx.lineWidth = px * 0.014;
    ctx.beginPath(); ctx.arc(S, S, S * 0.97, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,216,138,0.8)'; ctx.font = `bold ${Math.round(px * 0.07)}px serif`; ctx.textAlign = 'center';
    ctx.fillText('С', S, px * 0.1);
  }

  star(x, y, r, c) {
    const ctx = this.ctx;
    ctx.fillStyle = c; ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }

  skull(x, y, r) {
    const ctx = this.ctx;
    ctx.fillStyle = '#e8d8ff';
    ctx.beginPath(); ctx.arc(x, y - r * 0.15, r * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x - r * 0.4, y + r * 0.3, r * 0.8, r * 0.45);
    ctx.fillStyle = '#2a0f40';
    ctx.beginPath(); ctx.arc(x - r * 0.28, y - r * 0.15, r * 0.18, 0, Math.PI * 2); ctx.arc(x + r * 0.28, y - r * 0.15, r * 0.18, 0, Math.PI * 2); ctx.fill();
  }

  // стрелка у края экрана к опасности и красная виньетка
  updateThreat(data) {
    const t = data.threat;
    const lvl = t ? t.level : 0;
    this.vignette.style.opacity = (lvl * (0.75 + 0.25 * Math.sin(this.t * 7))).toFixed(2);
    if (!t || t.dist < (t.near || 12)) { this.arrow.classList.remove('on'); return; }
    const dx = t.x - data.player.x, dz = t.z - data.player.z;
    const ang = Math.atan2(dx, -dz); // 0 — вверх (север)
    const w = innerWidth / 2 - 46, h = innerHeight / 2 - 46;
    const sx = Math.sin(ang), sy = -Math.cos(ang);
    const s = Math.min(w / Math.abs(sx || 1e-6), h / Math.abs(sy || 1e-6));
    this.arrow.style.transform = `translate(${innerWidth / 2 + sx * s}px, ${innerHeight / 2 + sy * s}px) rotate(${ang}rad)`;
    this.arrow.classList.toggle('boss', !!t.boss);
    this.arrow.classList.toggle('food', !!t.food);
    this.arrow.classList.add('on');
  }
}

export { HOUSE_COLORS };
