'use strict';
/* =========================================================
   QUEBRA-TIJOLOS NEON
   Arquivos: index.html · style.css · script.js
   ========================================================= */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 800, H = 600;
const FONT = 'Orbitron, "Segoe UI", sans-serif';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------------- Som (gerado pelo navegador) ---------------- */
const Sound = {
  ac: null,
  init() {
    if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  },
  beep(freq, dur = 0.08, type = 'square', vol = 0.08, slide = 0) {
    if (!this.ac) return;
    const t = this.ac.currentTime, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ac.destination); o.start(t); o.stop(t + dur);
  },
  paddle() { this.beep(220, 0.08, 'triangle', 0.15); },
  wall() { this.beep(330, 0.04, 'triangle', 0.06); },
  brick(combo) { this.beep(440 + Math.min(combo, 15) * 60, 0.07, 'square', 0.07); },
  hard() { this.beep(160, 0.06, 'sawtooth', 0.07); },
  power() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.beep(f, 0.09, 'triangle', 0.1), i * 60)); },
  lose() { this.beep(300, 0.6, 'sawtooth', 0.12, -250); },
  level() { [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.beep(f, 0.14, 'square', 0.08), i * 90)); },
};

/* ---------------- Recorde (salvo no navegador) ---------------- */
function loadBest() { try { return +localStorage.getItem('neonBest') || 0; } catch (e) { return 0; } }
function saveBest(v) { try { localStorage.setItem('neonBest', v); } catch (e) {} }

/* ---------------- Configuração ---------------- */
const COLS = 10, BW = 70, BH = 24, GAP = 6;
const OFFX = (W - (COLS * BW + (COLS - 1) * GAP)) / 2, OFFY = 80;
const COLORS = ['#00f0ff', '#ff2bd6', '#ffe600', '#39ff14', '#ff7b00', '#8a5cff', '#ff3860'];
const PADDLE_Y = H - 42, BALL_R = 8;

const POWERS = {
  wide:  { color: '#00f0ff', label: '⟷', time: 900 },
  multi: { color: '#ff2bd6', label: '●●', time: 0 },
  slow:  { color: '#39ff14', label: '⏱', time: 600 },
  life:  { color: '#ff3860', label: '♥', time: 0 },
  fire:  { color: '#ffa600', label: '🔥', time: 480 },
};

/* Desenhos das fases: cada função recebe (linha, coluna) e devolve a resistência do tijolo (0 = vazio) */
const LAYOUTS = [
  (r, c) => (r < 5 ? 1 : 0),
  (r, c) => (r < 7 && c >= r && c < COLS - r + 3 && Math.abs(c - 4.5) <= 7 - r ? (r < 2 ? 2 : 1) : 0),
  (r, c) => (r < 7 && (r + c) % 2 === 0 ? (r % 3 === 0 ? 2 : 1) : 0),
  (r, c) => (r < 8 && Math.abs(c - 4.5) + Math.abs(r - 3.5) <= 5 ? (Math.abs(c - 4.5) + Math.abs(r - 3.5) <= 2 ? 3 : 1) : 0),
  (r, c) => (r < 8 && (c === 0 || c === 9 || r === 0 || r === 7 || (r === 3 || r === 4) && c > 2 && c < 7) ? 2 : (r < 8 && r % 2 ? 1 : 0)),
  (r, c) => (r < 8 ? 1 + ((r + c) % 3 === 0 ? 2 : 0) : 0),
];

/* ---------------- Estado ---------------- */
const game = {
  state: 'menu', score: 0, best: loadBest(), lives: 3, level: 1,
  bricks: [], balls: [], drops: [], particles: [], texts: [],
  paddle: { x: W / 2, w: 110, targetW: 110 },
  timers: { wide: 0, slow: 0, fire: 0 },
  combo: 0, shake: 0, banner: null, frame: 0,
};

/* ---------------- Entrada ---------------- */
const keys = new Set();
let pointerX = null;

function toCanvasX(clientX) {
  const r = canvas.getBoundingClientRect();
  return (clientX - r.left) * (W / r.width);
}
canvas.addEventListener('mousemove', e => { pointerX = toCanvasX(e.clientX); });
canvas.addEventListener('mousedown', () => { Sound.init(); launch(); });
canvas.addEventListener('touchstart', e => { Sound.init(); pointerX = toCanvasX(e.touches[0].clientX); launch(); e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchmove', e => { pointerX = toCanvasX(e.touches[0].clientX); e.preventDefault(); }, { passive: false });

addEventListener('keydown', e => {
  keys.add(e.code);
  if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') pointerX = null;
  if (e.code === 'Space') { Sound.init(); if (game.state === 'menu') startGame(); else launch(); }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (game.state === 'play') togglePause(); });

/* ---------------- Telas ---------------- */
function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }

$('btnPlay').onclick = () => { Sound.init(); startGame(); };
$('btnAgain').onclick = () => { Sound.init(); startGame(); };
$('btnResume').onclick = () => togglePause();
$('btnQuit').onclick = () => toMenu();
$('btnMenu').onclick = () => toMenu();
$('bestMenu').textContent = game.best;

function toMenu() { game.state = 'menu'; $('bestMenu').textContent = game.best; show('menu'); }

function togglePause() {
  if (game.state === 'play') { game.state = 'pause'; show('pause'); }
  else if (game.state === 'pause') { game.state = 'play'; show(null); }
}

/* ---------------- Fluxo do jogo ---------------- */
function startGame() {
  Object.assign(game, { score: 0, lives: 3, level: 1, particles: [], texts: [] });
  buildLevel();
  game.state = 'play';
  show(null);
}

function buildLevel() {
  const layout = LAYOUTS[(game.level - 1) % LAYOUTS.length];
  const bonus = Math.floor((game.level - 1) / LAYOUTS.length);   // a cada volta, tijolos mais fortes
  game.bricks = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < COLS; c++) {
    const hp = layout(r, c);
    if (hp > 0) {
      const h = Math.min(4, hp + bonus);
      game.bricks.push({ x: OFFX + c * (BW + GAP), y: OFFY + r * (BH + GAP), w: BW, h: BH,
        hp: h, max: h, color: COLORS[(r + game.level) % COLORS.length], flash: 0 });
    }
  }
  game.drops = []; game.combo = 0;
  game.timers = { wide: 0, slow: 0, fire: 0 };
  game.paddle.targetW = 110;
  resetBall();
  game.banner = { text: 'FASE ' + game.level, t: 0 };
}

function baseSpeed() { return Math.min(6 + (game.level - 1) * 0.45, 10); }

function resetBall() {
  game.balls = [{ x: game.paddle.x, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0, stuck: true, trail: [] }];
}

function launch() {
  if (game.state !== 'play') return;
  for (const b of game.balls) if (b.stuck) {
    const a = rand(-0.35, 0.35), s = baseSpeed();
    b.vx = Math.sin(a) * s; b.vy = -Math.cos(a) * s; b.stuck = false;
    Sound.paddle();
  }
}

function loseLife() {
  game.lives--; game.combo = 0; game.shake = 14; Sound.lose();
  burst(game.paddle.x, PADDLE_Y, '#ff3860', 40);
  if (game.lives <= 0) return gameOver();
  game.timers = { wide: 0, slow: 0, fire: 0 }; game.paddle.targetW = 110; game.drops = [];
  resetBall();
}

function gameOver() {
  game.state = 'over';
  const record = game.score > game.best;
  if (record) { game.best = game.score; saveBest(game.best); }
  $('finalScore').textContent = game.score;
  $('newBest').textContent = record ? '★ NOVO RECORDE! ★' : 'Recorde: ' + game.best;
  $('overTitle').textContent = 'FIM DE JOGO';
  show('over');
}

/* ---------------- Efeitos ---------------- */
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(1, 6);
    game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(20, 45), max: 45, color, size: rand(2, 4) });
  }
}
function popText(x, y, text, color) { game.texts.push({ x, y, text, color, t: 0 }); }

/* ---------------- Power-ups ---------------- */
function maybeDrop(x, y) {
  if (Math.random() > 0.16) return;
  const types = Object.keys(POWERS);
  const weights = { wide: 3, multi: 3, slow: 2, life: 1, fire: 2 };
  let total = 0; types.forEach(t => total += weights[t]);
  let r = Math.random() * total, type = types[0];
  for (const t of types) { r -= weights[t]; if (r <= 0) { type = t; break; } }
  game.drops.push({ x, y, type, vy: 2.4 });
}

function applyPower(type) {
  const p = POWERS[type];
  Sound.power();
  const names = { wide: 'RAQUETE LARGA', multi: 'MULTIBOLA', slow: 'CÂMERA LENTA', life: '+1 VIDA', fire: 'BOLA DE FOGO' };
  popText(game.paddle.x, PADDLE_Y - 30, names[type], p.color);
  if (type === 'wide') { game.timers.wide = p.time; game.paddle.targetW = 170; }
  if (type === 'slow') game.timers.slow = p.time;
  if (type === 'fire') game.timers.fire = p.time;
  if (type === 'life') game.lives = Math.min(game.lives + 1, 6);
  if (type === 'multi') {
    const src = game.balls.find(b => !b.stuck) || game.balls[0];
    for (let i = 0; i < 2; i++) {
      const a = rand(-0.7, 0.7), s = baseSpeed();
      game.balls.push({ x: src.x, y: src.y, vx: Math.sin(a) * s, vy: -Math.abs(Math.cos(a) * s), stuck: false, trail: [] });
    }
  }
}

/* ---------------- Atualização ---------------- */
function update() {
  game.frame++;
  updateFX();
  if (game.state !== 'play') return;
  if (game.banner && ++game.banner.t > 110) game.banner = null;

  // Timers dos poderes
  for (const k in game.timers) if (game.timers[k] > 0 && --game.timers[k] === 0 && k === 'wide') game.paddle.targetW = 110;

  // Raquete
  const pd = game.paddle;
  pd.w += (pd.targetW - pd.w) * 0.15;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) pd.x -= 10;
  if (keys.has('ArrowRight') || keys.has('KeyD')) pd.x += 10;
  if (pointerX !== null) pd.x += (pointerX - pd.x) * 0.35;
  pd.x = clamp(pd.x, pd.w / 2, W - pd.w / 2);

  const speedMul = game.timers.slow > 0 ? 0.6 : 1;
  const fire = game.timers.fire > 0;

  for (const b of game.balls) {
    if (b.stuck) { b.x = pd.x; b.y = PADDLE_Y - BALL_R - 1; continue; }
    // passos menores evitam que a bola atravesse tijolos
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      b.x += (b.vx * speedMul) / steps;
      b.y += (b.vy * speedMul) / steps;
      // paredes
      if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); Sound.wall(); }
      if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx); Sound.wall(); }
      if (b.y < BALL_R + 50) { b.y = BALL_R + 50; b.vy = Math.abs(b.vy); Sound.wall(); }
      // raquete
      if (b.vy > 0 && b.y + BALL_R >= PADDLE_Y && b.y + BALL_R <= PADDLE_Y + 16 && Math.abs(b.x - pd.x) <= pd.w / 2 + BALL_R) {
        const off = clamp((b.x - pd.x) / (pd.w / 2), -1, 1);
        const ang = off * 1.05, sp = Math.min(Math.hypot(b.vx, b.vy) + 0.05, baseSpeed() + 2);
        b.vx = Math.sin(ang) * sp; b.vy = -Math.cos(ang) * sp;
        b.y = PADDLE_Y - BALL_R;
        game.combo = 0; Sound.paddle();
        burst(b.x, PADDLE_Y, '#00f0ff', 6);
      }
      // tijolos
      for (const br of game.bricks) {
        if (br.hp <= 0) continue;
        const cx = clamp(b.x, br.x, br.x + br.w), cy = clamp(b.y, br.y, br.y + br.h);
        const dx = b.x - cx, dy = b.y - cy;
        if (dx * dx + dy * dy > BALL_R * BALL_R) continue;
        hitBrick(br, fire);
        if (!fire) {
          // decide de que lado bateu
          const overX = Math.min(b.x + BALL_R - br.x, br.x + br.w - (b.x - BALL_R));
          const overY = Math.min(b.y + BALL_R - br.y, br.y + br.h - (b.y - BALL_R));
          if (overX < overY) { b.vx = b.x < br.x + br.w / 2 ? -Math.abs(b.vx) : Math.abs(b.vx); }
          else { b.vy = b.y < br.y + br.h / 2 ? -Math.abs(b.vy) : Math.abs(b.vy); }
          break;
        }
      }
    }
    // evita trajetórias quase horizontais
    if (Math.abs(b.vy) < 1.5) b.vy = b.vy < 0 ? -1.5 : 1.5;
    b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 10) b.trail.shift();
  }
  game.balls = game.balls.filter(b => b.y < H + 20);
  if (game.balls.length === 0) loseLife();

  // Power-ups caindo
  for (const d of game.drops) {
    d.y += d.vy;
    if (d.y + 10 >= PADDLE_Y && d.y - 10 <= PADDLE_Y + 14 && Math.abs(d.x - pd.x) <= pd.w / 2 + 14) { d.dead = true; applyPower(d.type); }
    if (d.y > H + 20) d.dead = true;
  }
  game.drops = game.drops.filter(d => !d.dead);

  // Fase concluída?
  if (game.bricks.every(b => b.hp <= 0)) {
    game.score += 500 * game.level;
    popText(W / 2, H / 2 + 40, '+' + 500 * game.level + ' BÔNUS', '#ffe600');
    Sound.level();
    game.level++;
    buildLevel();
  }
}

function hitBrick(br, fire) {
  br.hp -= fire ? br.hp : 1;
  br.flash = 8;
  const cx = br.x + br.w / 2, cy = br.y + br.h / 2;
  if (br.hp <= 0) {
    game.combo++;
    const pts = 10 * br.max * Math.min(game.combo, 10);
    game.score += pts;
    popText(cx, cy, (game.combo > 1 ? 'x' + Math.min(game.combo, 10) + ' ' : '') + '+' + pts, br.color);
    burst(cx, cy, br.color, 18);
    game.shake = Math.max(game.shake, 4);
    Sound.brick(game.combo);
    maybeDrop(cx, cy);
  } else {
    Sound.hard();
    burst(cx, cy, '#ffffff', 5);
  }
}

function updateFX() {
  for (const p of game.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.vx *= 0.97; p.life--; }
  game.particles = game.particles.filter(p => p.life > 0);
  for (const t of game.texts) { t.t++; t.y -= 0.8; }
  game.texts = game.texts.filter(t => t.t < 50);
  for (const b of game.bricks) if (b.flash > 0) b.flash--;
  game.shake = game.shake > 0.3 ? game.shake * 0.85 : 0;
}

/* ---------------- Desenho ---------------- */
const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: rand(0.2, 1), r: rand(0.5, 1.6) }));

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a0122'); g.addColorStop(0.6, '#14013a'); g.addColorStop(1, '#2a0040');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  for (const s of stars) {
    s.y += s.s * 0.3; if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
    ctx.globalAlpha = 0.3 + s.s * 0.5; ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  // grade em perspectiva
  ctx.save();
  ctx.strokeStyle = 'rgba(255,0,200,.22)'; ctx.lineWidth = 1;
  const hy = 420, off = (game.frame * 0.6) % 30;
  for (let i = 0; i < 8; i++) {
    const y = hy + Math.pow((i * 30 + off) / 210, 2) * 180;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  for (let x = -800; x <= W + 800; x += 80) { ctx.beginPath(); ctx.moveTo(W / 2 + (x - W / 2) * 0.15, hy); ctx.lineTo(x, H); ctx.stroke(); }
  ctx.restore();
}

function neonRect(x, y, w, h, color, r = 6, glow = 14) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = glow;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

function drawBricks() {
  for (const b of game.bricks) {
    if (b.hp <= 0) continue;
    const col = b.flash > 0 ? '#ffffff' : b.color;
    ctx.globalAlpha = 0.45 + 0.55 * (b.hp / b.max);
    neonRect(b.x, b.y, b.w, b.h, col, 5, 12);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(b.x + 5, b.y + 3, b.w - 10, 3);
    if (b.max > 1) {   // marcas de resistência
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      for (let i = 0; i < b.hp; i++) ctx.fillRect(b.x + b.w / 2 - (b.hp * 8) / 2 + i * 8 + 1, b.y + b.h - 9, 5, 5);
    }
  }
}

function drawPaddle() {
  const pd = game.paddle;
  const col = game.timers.fire > 0 ? '#ffa600' : '#00f0ff';
  neonRect(pd.x - pd.w / 2, PADDLE_Y, pd.w, 14, col, 7, 22);
  ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(pd.x - pd.w / 2 + 8, PADDLE_Y + 3, pd.w - 16, 2);
}

function drawBalls() {
  const fire = game.timers.fire > 0;
  for (const b of game.balls) {
    b.trail.forEach((p, i) => {
      ctx.globalAlpha = (i / b.trail.length) * 0.4;
      ctx.fillStyle = fire ? '#ff6a00' : '#ff2bd6';
      ctx.beginPath(); ctx.arc(p.x, p.y, BALL_R * (i / b.trail.length), 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.shadowColor = fire ? '#ff6a00' : '#ff2bd6'; ctx.shadowBlur = 20;
    ctx.fillStyle = fire ? '#ffd27a' : '#ffffff';
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawDrops() {
  for (const d of game.drops) {
    const p = POWERS[d.type];
    neonRect(d.x - 22, d.y - 11, 44, 22, p.color, 11, 16);
    ctx.fillStyle = '#05010f'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.label, d.x, d.y + 1);
  }
}

function drawFX() {
  for (const p of game.particles) {
    ctx.globalAlpha = p.life / p.max; ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of game.texts) {
    ctx.globalAlpha = 1 - t.t / 50; ctx.fillStyle = t.color; ctx.font = `bold 15px ${FONT}`;
    ctx.shadowColor = t.color; ctx.shadowBlur = 8; ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
}

function drawHUD() {
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, 48);
  ctx.strokeStyle = 'rgba(0,240,255,.4)'; ctx.beginPath(); ctx.moveTo(0, 48); ctx.lineTo(W, 48); ctx.stroke();
  ctx.textBaseline = 'middle'; ctx.font = `bold 18px ${FONT}`;
  ctx.shadowBlur = 10;
  ctx.textAlign = 'left'; ctx.fillStyle = '#00f0ff'; ctx.shadowColor = '#00f0ff';
  ctx.fillText('PONTOS ' + game.score, 18, 25);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffe600'; ctx.shadowColor = '#ffa600';
  ctx.fillText('FASE ' + game.level, W / 2, 25);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ff3860'; ctx.shadowColor = '#ff3860';
  ctx.fillText('♥'.repeat(Math.max(0, game.lives)), W - 18, 25);
  ctx.shadowBlur = 0;

  // barras dos poderes ativos
  let i = 0;
  for (const k of ['wide', 'slow', 'fire']) {
    if (game.timers[k] <= 0) continue;
    const p = POWERS[k], x = 18 + i * 130, y = H - 14;
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x, y, 110, 6);
    ctx.fillStyle = p.color; ctx.fillRect(x, y, 110 * game.timers[k] / p.time, 6);
    i++;
  }

  if (game.balls.some(b => b.stuck) && game.state === 'play' && Math.floor(game.frame / 30) % 2 === 0) {
    ctx.font = `bold 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
    ctx.fillText('CLIQUE, TOQUE OU ESPAÇO PARA LANÇAR', W / 2, PADDLE_Y - 60);
  }
  if (game.banner) {
    const t = game.banner.t, a = t < 15 ? t / 15 : t > 90 ? (110 - t) / 20 : 1;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.font = `800 54px ${FONT}`; ctx.textAlign = 'center';
    ctx.shadowColor = '#ff2bd6'; ctx.shadowBlur = 30; ctx.fillStyle = '#ffffff';
    ctx.fillText(game.banner.text, W / 2, H / 2 + 40);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
}

function render() {
  ctx.save();
  if (game.shake) ctx.translate(rand(-1, 1) * game.shake, rand(-1, 1) * game.shake);
  drawBackground();
  if (game.state !== 'menu') {
    drawBricks(); drawDrops(); drawPaddle(); drawBalls(); drawFX();
  }
  ctx.restore();
  if (game.state !== 'menu') drawHUD();
}

/* ---------------- Laço principal (60 atualizações por segundo) ---------------- */
let last = performance.now(), acc = 0;
const STEP = 1000 / 60;
function loop(now) {
  acc += Math.min(100, now - last); last = now;
  while (acc >= STEP) { update(); acc -= STEP; }
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);