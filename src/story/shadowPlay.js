// Пролог «Песнь и Круг» в стиле театра теней: чёрные силуэты на светящемся фоне,
// параллакс, зерно. Всё рисуется кодом на 2D-холсте (позже можно заменить иллюстрациями).

const COL = { gold: '#ffc46b', violet: '#a060ff', crimson: '#ff5a3c', white: '#eef4ff', azure: '#58a8ff', emerald: '#4fd67a', amber: '#ff9a3c', pearl: '#d8e6ff' };
const INK = '#060403';
const W = 1600, H = 900; // виртуальное полотно

const ease = (t) => t * t * (3 - 2 * t);
let PIECE = false;
// в режиме силуэта каждый кусок заливается сразу — перекрытия не дают «дыр»
function piece(ctx) { if (PIECE) { ctx.fill(); ctx.beginPath(); } }
let OFF = null;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- примитивы ----------

// «трубка» вдоль ломаной с меняющейся толщиной — шеи, хвосты, ветви, руки
function tubePath(ctx, pts, w0, w1) {
  const n = pts.length;
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const w = lerp(w0, w1, i / (n - 1)) / 2;
    left.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    right.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i][0], left[i][1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();
  piece(ctx);
}

// гладкая кривая через контрольные точки (квадратичный Безье, разбитый на точки)
function curve(p0, p1, p2, steps = 16) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  return out;
}
function curve3(p0, p1, p2, p3, steps = 20) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}

// эллипс отдельным контуром (без лишней линии от предыдущей точки)
function ell(ctx, cx, cy, rx, ry, rot = 0) {
  ctx.moveTo(cx + rx * Math.cos(rot), cy + rx * Math.sin(rot));
  ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  piece(ctx);
}

function glow(ctx, x, y, r, color, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// залить силуэт чёрным с цветным свечением по краю:
// сначала весь силуэт на отдельном холсте, потом перенос с мягким ореолом
function ink(ctx, color, blur, draw, alpha = 1) {
  const cv = ctx.canvas;
  if (!OFF || OFF.width !== cv.width || OFF.height !== cv.height) { OFF = document.createElement('canvas'); OFF.width = cv.width; OFF.height = cv.height; }
  const o = OFF.getContext('2d');
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(0, 0, OFF.width, OFF.height);
  o.setTransform(ctx.getTransform());
  o.fillStyle = INK;
  o.beginPath();
  PIECE = true;
  draw(o);
  o.fill();
  PIECE = false;
  const sc = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * sc;
  ctx.drawImage(OFF, 0, 0);
  ctx.shadowBlur = blur * sc * 0.35;
  ctx.drawImage(OFF, 0, 0);
  ctx.restore();
}

// ---------- силуэты ----------

// Дракон смотрит вправо. o: { s, flip, wing (0..1 взмах), neck (подъём головы), nod }
function dragon(ctx, x, y, o) {
  const s = o.s || 1, w = o.wing ?? 0.5, nod = o.nod || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(o.flip ? -s : s, s);
  // тело
  ell(ctx, -60, 8, 95, 36, 0.06);
  // шея и голова
  const head = [70 + nod * 10, -120 + (o.neck || 0) + nod * 60];
  tubePath(ctx, curve([10, -10], [40 - nod * 10, -70], head), 46, 22);
  ell(ctx, head[0] + 14, head[1] + 4, 30, 15, 0.25 + nod * 0.6);
  // рога
  tubePath(ctx, curve([head[0] - 2, head[1] - 6], [head[0] - 30, head[1] - 34], [head[0] - 52, head[1] - 30]), 9, 1);
  tubePath(ctx, curve([head[0] + 6, head[1] - 10], [head[0] - 12, head[1] - 46], [head[0] - 30, head[1] - 56]), 8, 1);
  // хвост
  tubePath(ctx, curve3([-150, 10], [-230, 60], [-300, -10], [-370, -50], 26), 40, 2);
  // лапы
  tubePath(ctx, curve([-10, 30], [0, 60], [12, 78]), 20, 10);
  tubePath(ctx, curve([-120, 34], [-120, 66], [-104, 80]), 22, 10);
  // крыло: кость до запястья, пальцы, перепонка с вырезами
  const lift = lerp(-40, 70, w);
  const sh = [-50, -24];
  const wrist = [-90, -150 + lift * 0.4];
  const tips = [[-10, -250 + lift], [-120, -260 + lift * 1.1], [-210, -200 + lift], [-250, -110 + lift * 0.6]];
  tubePath(ctx, [sh, wrist], 20, 12);
  ctx.moveTo(sh[0], sh[1]);
  ctx.lineTo(wrist[0], wrist[1]);
  ctx.lineTo(tips[0][0], tips[0][1]);
  for (let i = 1; i < tips.length; i++) {
    const a = tips[i - 1], b = tips[i];
    ctx.quadraticCurveTo((a[0] + b[0]) / 2 + 14, (a[1] + b[1]) / 2 + 34, b[0], b[1]);
  }
  ctx.quadraticCurveTo(-200, -20, -130, -6);
  ctx.closePath();
  piece(ctx);
  for (const t of tips) tubePath(ctx, [wrist, t], 8, 2);
  ctx.restore();
}

// Ходячее существо-дерево первого круга: могучий ствол, крона-голова, руки-ветви, корни-ноги
function treeBeing(ctx, x, y, s, t, strike) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const sway = Math.sin(t * 2 + x) * 6;
  const hx = sway * 0.5;
  // ствол-тело, толстый у основания
  tubePath(ctx, curve3([0, 4], [sway * 0.2, -50], [sway, -100], [hx, -150]), 64, 34);
  // наплывы коры
  ell(ctx, -14, -60, 18, 26, 0.3);
  ell(ctx, 16, -100, 14, 20, -0.3);
  // крона-голова: шапка из листвы
  ell(ctx, hx, -178, 34, 30);
  ell(ctx, hx - 26, -164, 22, 18, 0.4);
  ell(ctx, hx + 26, -166, 22, 18, -0.4);
  ell(ctx, hx - 8, -206, 22, 18);
  ell(ctx, hx + 16, -200, 18, 15);
  // руки-ветви с сучьями
  const arm = strike ? Math.sin(t * 6 + x) * 40 : 0;
  const R = curve3([hx + 10, -125], [48, -140 - arm * 0.3], [70, -170 - arm], [92, -214 - arm]);
  const L = curve3([hx - 10, -125], [-46, -130 + arm * 0.2], [-66, -150 + arm * 0.5], [-90, -192 + arm * 0.5]);
  tubePath(ctx, R, 22, 6);
  tubePath(ctx, L, 22, 6);
  for (const [arr, sx] of [[R, 1], [L, -1]]) {
    const e = arr[arr.length - 1];
    tubePath(ctx, curve(e, [e[0] + sx * 18, e[1] - 6], [e[0] + sx * 30, e[1] + 4]), 6, 1);
    tubePath(ctx, curve(e, [e[0] + sx * 6, e[1] - 22], [e[0] + sx * 2, e[1] - 34]), 6, 1);
    const m = arr[Math.floor(arr.length / 2)];
    tubePath(ctx, curve(m, [m[0] + sx * 20, m[1] - 18], [m[0] + sx * 34, m[1] - 20]), 8, 1);
  }
  // корни-ноги
  tubePath(ctx, curve3([-10, 0], [-24, 14], [-40, 26], [-62, 36]), 26, 4);
  tubePath(ctx, curve3([10, 0], [24, 16], [40, 28], [60, 36]), 26, 4);
  tubePath(ctx, curve([0, 2], [-4, 22], [-12, 38]), 18, 3);
  ctx.restore();
}

// Ветвистое дерево (рекурсия), grow — 0..1
function branch(ctx, x, y, ang, len, wid, depth, grow, seed) {
  if (depth <= 0 || grow <= 0) return;
  const g = Math.min(1, grow * 1.6);
  const ex = x + Math.cos(ang) * len * g, ey = y + Math.sin(ang) * len * g;
  const mx = (x + ex) / 2 + Math.sin(seed * 3.1) * len * 0.12, my = (y + ey) / 2;
  tubePath(ctx, curve([x, y], [mx, my], [ex, ey], 10), wid, wid * 0.62);
  const next = grow - 0.18;
  branch(ctx, ex, ey, ang - 0.42 - Math.sin(seed) * 0.15, len * 0.74, wid * 0.62, depth - 1, next, seed * 1.7 + 1);
  branch(ctx, ex, ey, ang + 0.38 + Math.cos(seed) * 0.15, len * 0.7, wid * 0.6, depth - 1, next, seed * 2.3 + 2);
  if (depth > 3) branch(ctx, ex, ey, ang + Math.sin(seed * 5) * 0.2, len * 0.6, wid * 0.5, depth - 2, next, seed * 3.7 + 3);
}

function robedFigure(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // плащ: широкие плечи, складки, волнистый подол
  ctx.moveTo(-82, 0);
  ctx.quadraticCurveTo(-70, -90, -58, -170);
  ctx.quadraticCurveTo(-60, -214, -38, -226);
  ctx.quadraticCurveTo(-44, -266, -6, -294);
  ctx.quadraticCurveTo(30, -298, 40, -262);
  ctx.quadraticCurveTo(52, -232, 40, -224);
  ctx.quadraticCurveTo(64, -210, 60, -170);
  ctx.quadraticCurveTo(72, -90, 84, 0);
  for (let k = 0; k <= 8; k++) {
    const xx = 84 - k * 21;
    ctx.quadraticCurveTo(xx - 10, (k % 2 ? 14 : -6), xx - 21, 0);
  }
  ctx.closePath();
  piece(ctx);
  // рука-ветвь с посохом
  tubePath(ctx, curve3([44, -200], [80, -170], [96, -140], [104, -120]), 22, 12);
  tubePath(ctx, [[112, -330], [106, 4]], 9, 7);
  tubePath(ctx, curve3([112, -330], [96, -350], [128, -366], [118, -386]), 7, 2);
  ctx.restore();
}

function landLayer(ctx, baseY, amp, freq, seed, t = 0) {
  ctx.moveTo(-20, H + 20);
  for (let x = -20; x <= W + 20; x += 16) {
    const y = baseY - Math.abs(Math.sin(x * freq + seed)) * amp - Math.sin(x * freq * 2.7 + seed * 2) * amp * 0.3 - Math.sin(x * 0.0007 + t) * 6;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 20, H + 20);
  ctx.closePath();
}

function forest(ctx, baseY, seed, scale = 1) {
  for (let i = 0; i < 40; i++) {
    const x = (i / 40) * W + Math.sin(i * 12.9 + seed) * 20;
    const h = (40 + Math.abs(Math.sin(i * 7.3 + seed)) * 50) * scale;
    const y = baseY + Math.sin(i * 3.1) * 6;
    tubePath(ctx, [[x, y], [x, y - h * 0.5]], 6 * scale, 4 * scale);
    ctx.moveTo(x + h * 0.32, y - h * 0.62);
    ctx.ellipse(x, y - h * 0.62, h * 0.32, h * 0.42, 0, 0, Math.PI * 2);
  }
}

function waves(ctx, level, t, amp = 10) {
  ctx.moveTo(-20, H + 20);
  for (let x = -20; x <= W + 20; x += 12) ctx.lineTo(x, level + Math.sin(x * 0.012 + t * 1.6) * amp + Math.sin(x * 0.031 - t * 2.2) * amp * 0.35);
  ctx.lineTo(W + 20, H + 20);
  ctx.closePath();
}

function sky(ctx, top, bottom, mid) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  if (mid) g.addColorStop(0.62, mid);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function motes(ctx, t, color, n = 60, seed = 1) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = ((Math.sin(i * 91.7 + seed) * 0.5 + 0.5) * W + t * (8 + (i % 5) * 4)) % W;
    const y = ((Math.cos(i * 37.3 + seed) * 0.5 + 0.5) * H - t * (6 + (i % 7) * 3) + H) % H;
    ctx.globalAlpha = 0.25 + 0.35 * Math.sin(t * 2 + i);
    ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- сцены: f(ctx, t — секунды, p — доля 0..1) ----------
const SCENES = {
  spark(ctx, t, p) {
    sky(ctx, '#020203', '#050404');
    const r = 6 + ease(p) * 70 + Math.sin(t * 3) * 3;
    glow(ctx, W / 2, H / 2, r * 6, 'rgba(255,190,90,0.55)');
    glow(ctx, W / 2, H / 2, r, 'rgba(255,240,200,1)');
  },

  six(ctx, t, p) {
    sky(ctx, '#05060e', '#0c0a12', '#0a0d1c');
    const center = ease(clamp01(p * 1.3));
    glow(ctx, W / 2, H * 0.55, 140 + center * 520, 'rgba(255,200,120,0.6)', center);
    const cols = [COL.gold, COL.violet, COL.crimson, COL.white, COL.azure, COL.emerald];
    cols.forEach((c, i) => {
      const k = ease(clamp01(p * 1.6 - i * 0.08));
      const side = i < 3 ? -1 : 1;
      const j = i < 3 ? i : i - 3;
      const x = W / 2 + side * (180 + j * 190);
      const y = H + 120 - k * (360 + (2 - j) * 60);
      ink(ctx, c, 38, (ctx) => dragon(ctx, x, y, { s: 0.62 - j * 0.05, flip: side > 0, wing: 0.5 + Math.sin(t * 1.6 + i) * 0.45, neck: -20 }));
      glow(ctx, x + side * -40, y - 120, 90, c, 0.35 * k);
    });
    motes(ctx, t, '#ffd9a0', 50, 2);
  },

  world(ctx, t, p) {
    sky(ctx, '#0a2a3a', '#f3b36a', '#4f6f7a');
    glow(ctx, W / 2, H * 0.38, 420, 'rgba(255,220,150,0.55)');
    const k1 = ease(clamp01(p * 1.6)), k2 = ease(clamp01(p * 1.6 - 0.25)), k3 = ease(clamp01(p * 1.6 - 0.5));
    ink(ctx, '#6fb0d0', 20, (ctx) => landLayer(ctx, H * 0.62 + (1 - k1) * 400, 160, 0.004, 1.3, t * 0.05));
    ink(ctx, '#8ad09a', 18, (ctx) => { landLayer(ctx, H * 0.75 + (1 - k2) * 400, 70, 0.006, 4.1); forest(ctx, H * 0.7 + (1 - k2) * 400, 2, 0.9); });
    ink(ctx, '#8fd8ff', 16, (ctx) => waves(ctx, H * 0.86 + (1 - k3) * 300, t, 9));
    motes(ctx, t, '#fff0c8', 40, 3);
  },

  rootwar(ctx, t, p) {
    sky(ctx, '#0c1a12', '#2e1a0a', '#22301a');
    glow(ctx, W / 2, H * 0.6, 380, 'rgba(160,255,140,0.35)');
    ink(ctx, '#7bd87a', 16, (ctx) => landLayer(ctx, H * 0.84, 20, 0.005, 2));
    // огромный росток
    ink(ctx, '#b8ff9a', 30, (ctx) => {
      tubePath(ctx, curve3([W / 2, H * 0.84], [W / 2 - 30, H * 0.6], [W / 2 + 40, H * 0.4], [W / 2, H * 0.22]), 46, 14);
      ctx.moveTo(W / 2, H * 0.4);
      ctx.quadraticCurveTo(W / 2 + 160, H * 0.32, W / 2 + 220, H * 0.4);
      ctx.quadraticCurveTo(W / 2 + 120, H * 0.46, W / 2, H * 0.42);
      ctx.moveTo(W / 2, H * 0.5);
      ctx.quadraticCurveTo(W / 2 - 170, H * 0.42, W / 2 - 230, H * 0.52);
      ctx.quadraticCurveTo(W / 2 - 110, H * 0.56, W / 2, H * 0.53);
    });
    const xs = [260, 430, 580, 1020, 1170, 1340];
    xs.forEach((x, i) => ink(ctx, '#a8e08a', 14, (ctx) => treeBeing(ctx, x + Math.sin(t * 0.6 + i) * 20, H * 0.84, 1.15 - Math.abs(i - 2.5) * 0.05, t, true)));
    if (Math.sin(t * 6) > 0.6) glow(ctx, W / 2 + Math.sin(t * 3) * 300, H * 0.55, 60, 'rgba(255,240,180,0.9)', 0.8);
    motes(ctx, t, '#d6ffb0', 40, 4);
  },

  rooting(ctx, t, p) {
    sky(ctx, '#0b0f0a', '#2a1406', '#1c1a0e');
    const k = ease(p);
    glow(ctx, W / 2, H * 0.5, 300 + k * 300, 'rgba(255,170,80,0.4)');
    ink(ctx, '#e0a050', 16, (ctx) => landLayer(ctx, H * 0.84, 18, 0.005, 2));
    // остальные растворяются
    [300, 520, 1080, 1300].forEach((x, i) => ink(ctx, '#a8e08a', 10, (ctx) => treeBeing(ctx, x, H * 0.84, 1, t, false), 1 - k));
    // сильнейший врастает и становится Древом
    ink(ctx, COL.amber, 34, (ctx) => {
      treeBeing(ctx, W / 2, H * 0.84 + k * 60, 1.3 * (1 - k * 0.6), t, false);
      branch(ctx, W / 2, H * 0.84, -Math.PI / 2, 220, 70, 7, k, 1.3);
    });
    // корни уходят вниз и светятся
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,150,60,${0.6 * k})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      const pts = curve3([W / 2, H * 0.84], [W / 2 + (i - 4) * 60, H * 0.9], [W / 2 + (i - 4) * 160, H * 0.95], [W / 2 + (i - 4) * 220 * k, H + 20]);
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const q of pts) ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
    ctx.restore();
  },

  deal(ctx, t, p) {
    sky(ctx, '#0c0716', '#2a1a08', '#1a1024');
    glow(ctx, W * 0.66, H * 0.4, 500, 'rgba(255,190,100,0.45)');
    ink(ctx, '#d0a060', 10, (ctx) => landLayer(ctx, H * 0.86, 14, 0.004, 5));
    const nod = p > 0.55 ? Math.sin(clamp01((p - 0.55) / 0.25) * Math.PI) : 0;
    ink(ctx, COL.gold, 44, (ctx) => dragon(ctx, W * 0.7, H * 0.7, { s: 1.25, flip: true, wing: 0.25 + Math.sin(t * 0.7) * 0.1, neck: 30, nod }));
    ink(ctx, '#bfc4cc', 26, (ctx) => robedFigure(ctx, W * 0.3, H * 0.86, 1.25));
    // блик зеркальной маски
    glow(ctx, W * 0.3 + 8, H * 0.86 - 1.25 * 258, 22, 'rgba(230,240,255,0.95)', 0.55 + Math.sin(t * 2) * 0.2);
    motes(ctx, t, '#ffe0a0', 30, 6);
  },

  sinking(ctx, t, p) {
    sky(ctx, '#071422', '#16314a', '#0e2236');
    glow(ctx, W / 2, H * 0.3, 380, 'rgba(200,220,255,0.3)');
    const k = ease(p);
    ink(ctx, COL.pearl, 30, (ctx) => {
      const towers = [[380, 360], [560, 480], [760, 560], [960, 450], [1160, 380], [1290, 300]];
      for (const [x, h] of towers) {
        const base = H * 0.86;
        ctx.moveTo(x - 34, base);
        ctx.lineTo(x - 22, base - h);
        ctx.quadraticCurveTo(x - 46, base - h - 40, x, base - h - 90);
        ctx.quadraticCurveTo(x + 46, base - h - 40, x + 22, base - h);
        ctx.lineTo(x + 34, base);
        ctx.closePath();
        tubePath(ctx, [[x, base - h - 90], [x, base - h - 140]], 6, 1);
      }
    });
    const level = lerp(H * 0.9, H * 0.12, k);
    ctx.save();
    ctx.fillStyle = 'rgba(8,30,50,0.94)';
    ctx.beginPath(); waves(ctx, level, t, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(160,210,255,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 12) { const y = level + Math.sin(x * 0.012 + t * 1.6) * 12 + Math.sin(x * 0.031 - t * 2.2) * 4; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.restore();
  },

  city(ctx, t, p) {
    sky(ctx, '#0a0716', '#1a1a2a', '#141026');
    glow(ctx, W / 2, H * 0.75, 500, 'rgba(230,235,255,0.35)');
    // белый город: арки, купола
    ink(ctx, COL.white, 24, (ctx) => {
      const base = H * 0.88;
      ctx.rect(120, base - 120, W - 240, 120);
      for (let i = 0; i < 11; i++) {
        const x = 160 + i * 118;
        ctx.moveTo(x, base - 120);
        ctx.lineTo(x, base - 230);
        ctx.quadraticCurveTo(x + 50, base - 300, x + 100, base - 230);
        ctx.lineTo(x + 100, base - 120);
        ctx.closePath();
      }
      ctx.moveTo(W / 2 - 140, base - 240);
      ctx.ellipse(W / 2, base - 240, 140, 110, 0, Math.PI, 0);
      tubePath(ctx, [[W / 2, base - 350], [W / 2, base - 420]], 8, 2);
    });
    // души поднимаются к тёмной драконице
    const dx = W / 2 + Math.sin(t * 0.5) * 40, dy = H * 0.32;
    for (let i = 0; i < 26; i++) {
      const ph = (t * 0.25 + i / 26) % 1;
      const sx = 160 + (i * 53) % (W - 320);
      const x = lerp(sx, dx, ease(ph)), y = lerp(H * 0.8, dy, ease(ph));
      glow(ctx, x, y, 22, 'rgba(255,250,230,0.9)', 1 - ph * 0.6);
    }
    ink(ctx, COL.violet, 50, (ctx) => dragon(ctx, dx, dy + 60, { s: 1.15, wing: 0.85 + Math.sin(t * 1.2) * 0.15, neck: -10 }));
  },

  battle(ctx, t, p) {
    sky(ctx, '#0d0408', '#1a0a06', '#200a10');
    glow(ctx, W / 2, H * 0.45, 420, 'rgba(160,80,255,0.35)');
    ink(ctx, COL.violet, 56, (ctx) => dragon(ctx, W / 2, H * 0.48, { s: 1.0, wing: 0.5 + Math.sin(t * 3) * 0.5, neck: -30 }));
    // багровый падает и каменеет
    const f1 = ease(clamp01(p * 2.2));
    ctx.save(); ctx.translate(320, H * 0.35 + f1 * 360); ctx.rotate(f1 * 0.9);
    ink(ctx, COL.crimson, 34, (ctx) => dragon(ctx, 0, 0, { s: 0.7, wing: 0.2, flip: false }));
    ctx.restore();
    if (f1 > 0.95) ink(ctx, COL.crimson, 20, (ctx) => landLayer(ctx, H * 0.98, 120, 0.01, 7));
    // белая гаснет вспышкой
    const f2 = clamp01(p * 2.2 - 0.3);
    ink(ctx, COL.white, 40, (ctx) => dragon(ctx, 1250, H * 0.3, { s: 0.7, flip: true, wing: 0.7 + Math.sin(t * 2) * 0.3 }), 1 - f2);
    glow(ctx, 1250, H * 0.3, 260 * f2, 'rgba(240,245,255,0.8)', f2 * (1 - f2) * 3);
    // лазурная застывает кристаллом
    const f3 = clamp01(p * 2.2 - 0.6);
    ink(ctx, COL.azure, 30 + f3 * 40, (ctx) => dragon(ctx, 1150, H * 0.75, { s: 0.6, flip: true, wing: lerp(0.5 + Math.sin(t * 2) * 0.3, 0.9, f3) }));
    // изумрудный ложится на дно
    const f4 = ease(clamp01(p * 2.2 - 0.9));
    ctx.save(); ctx.translate(420, lerp(H * 0.72, H * 0.97, f4)); ctx.rotate(f4 * -0.25);
    ink(ctx, COL.emerald, 30, (ctx) => dragon(ctx, 0, 0, { s: 0.62, wing: lerp(0.5, 0.05, f4), neck: f4 * 60 }));
    ctx.restore();
  },

  heart(ctx, t, p) {
    sky(ctx, '#05040a', '#020203');
    const k = ease(p);
    // бездна
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(160,90,255,0.6)'; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = W * 0.3; x <= W * 0.7; x += 10) { const y = H * 0.92 + Math.sin(x * 0.05) * 6 + Math.sin(x * 0.17) * 4; x === W * 0.3 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.restore();
    const hx = W / 2, hy = lerp(H * 0.42, H * 0.9, ease(clamp01((p - 0.35) / 0.4)));
    ink(ctx, COL.gold, 50, (ctx) => dragon(ctx, W / 2 + 40, H * 0.5, { s: 1.1, flip: true, wing: 0.6, neck: -20 + k * 40, nod: k * 0.6 }), 1 - clamp01((p - 0.7) / 0.3));
    glow(ctx, hx, hy, 160, 'rgba(255,190,90,0.7)');
    glow(ctx, hx, hy, 34 + Math.sin(t * 6) * 6, 'rgba(255,245,220,1)');
    // вода накрывает всё
    const level = lerp(H * 1.1, H * 0.1, ease(clamp01((p - 0.6) / 0.4)));
    ctx.save(); ctx.fillStyle = 'rgba(4,14,24,0.96)'; ctx.beginPath(); waves(ctx, level, t, 14); ctx.fill(); ctx.restore();
  },

  ember(ctx, t, p) {
    sky(ctx, '#010102', '#020203');
    const r = 10 + Math.sin(t * 2.2) * 2;
    glow(ctx, W / 2, H * 0.55, 140, 'rgba(255,180,80,0.45)');
    glow(ctx, W / 2, H * 0.55, r, 'rgba(255,240,200,1)');
    motes(ctx, t, '#ffcf80', 18, 9);
  },
};

export class ShadowPlay {
  constructor(data) {
    this.data = data;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'shadow-play';
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.active = false;
    // зерно
    this.grain = document.createElement('canvas');
    this.grain.width = this.grain.height = 160;
    const g = this.grain.getContext('2d');
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 20; }
    g.putImageData(img, 0, 0);
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(innerWidth * dpr);
    this.canvas.height = Math.floor(innerHeight * dpr);
  }

  start(onText) {
    this.resize();
    this.active = true;
    this.t = 0;
    this.frame = -1;
    this.onText = onText;
    this.canvas.style.display = 'block';
    return new Promise((res) => (this.done = res));
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.canvas.style.display = 'none';
    this.onText?.(null);
    this.done?.();
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    // какой кадр сейчас
    let acc = 0, idx = -1, local = 0, dur = 1;
    for (let i = 0; i < this.data.frames.length; i++) {
      const f = this.data.frames[i];
      if (this.t < acc + f.dur) { idx = i; local = this.t - acc; dur = f.dur; break; }
      acc += f.dur;
    }
    if (idx < 0) { this.stop(); return; }
    if (idx !== this.frame) { this.frame = idx; this.onText?.(this.data.frames[idx].text); }
    const f = this.data.frames[idx];
    const ctx = this.ctx;
    const cw = this.canvas.width, ch = this.canvas.height;
    // вписываем полотно 1600×900 с обрезкой по краям (как обложку)
    const sc = Math.max(cw / W, ch / H);
    ctx.setTransform(sc, 0, 0, sc, (cw - W * sc) / 2, (ch - H * sc) / 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // лёгкий наезд камеры
    const zoom = 1 + (local / dur) * 0.04;
    ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);
    SCENES[f.scene](ctx, this.t, local / dur);
    // затемнение на стыке кадров
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const fade = Math.min(1, local / 0.7, (dur - local) / 0.7);
    ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
    ctx.fillRect(0, 0, cw, ch);
    // виньетка и зерно
    const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, cw, ch);
    ctx.globalAlpha = 1;
    const pat = ctx.createPattern(this.grain, 'repeat');
    ctx.save();
    ctx.translate((Math.random() * 160) | 0, (Math.random() * 160) | 0);
    ctx.fillStyle = pat; ctx.fillRect(-160, -160, cw + 320, ch + 320);
    ctx.restore();
  }
}
