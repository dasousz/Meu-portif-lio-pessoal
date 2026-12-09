'use strict';
/* =========================================================
   FÚRIA ANCESTRAL — jogo de luta 2D em Canvas
   Arquivos: index.html · style.css · script.js
   ========================================================= */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960, H = 540, GROUND = 470, GRAVITY = 0.75;
const TITLE_FONT = '"Metal Mania", Impact, serif';
const HUD_FONT = '"Bebas Neue", Impact, sans-serif';

/* ---------------- Utilidades ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const $ = id => document.getElementById(id);

function shade(hex, amt) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const n = parseInt(c, 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map(v =>
    Math.round(clamp(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt, 0, 255)));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

/* ---------------- Som (sintetizado, sem arquivos) ---------------- */
const Sound = {
  ac: null, on: true, noise: null, voice: null,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try {
      this.ac = new (window.AudioContext || window.webkitAudioContext)();
      const len = this.ac.sampleRate * 1;
      const b = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    } catch (e) { this.ac = null; }
  },
  tone(freq, dur, type = 'square', vol = 0.15, slide = 0) {
    if (!this.on || !this.ac) return;
    const t = this.ac.currentTime, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ac.destination); o.start(t); o.stop(t + dur);
  },
  hiss(dur = 0.12, vol = 0.3, freq = 1200, type = 'lowpass') {
    if (!this.on || !this.ac) return;
    const t = this.ac.currentTime, s = this.ac.createBufferSource();
    s.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.ac.destination); s.start(t); s.stop(t + dur);
  },
  hit(heavy) { this.hiss(heavy ? 0.22 : 0.1, heavy ? 0.55 : 0.35, heavy ? 900 : 1800); this.tone(heavy ? 90 : 150, 0.14, 'sine', 0.35, -60); },
  block() { this.tone(900, 0.06, 'square', 0.07); this.hiss(0.06, 0.15, 4000, 'highpass'); },
  whoosh() { this.hiss(0.09, 0.07, 2600, 'bandpass'); },
  jump() { this.tone(220, 0.1, 'sine', 0.06, 200); },
  thud() { this.tone(70, 0.25, 'sine', 0.4, -30); this.hiss(0.2, 0.3, 300); },
  special(type) {
    if (type === 'fire') { this.hiss(0.45, 0.35, 700); this.tone(180, 0.4, 'sawtooth', 0.12, -100); }
    else if (type === 'ice') { this.tone(1400, 0.35, 'sine', 0.12, -900); this.hiss(0.3, 0.12, 5000, 'highpass'); }
    else if (type === 'bolt') { this.tone(900, 0.18, 'square', 0.12, -700); this.hiss(0.25, 0.3, 3000, 'highpass'); }
    else { this.tone(300, 0.25, 'sine', 0.15, 900); }
  },
  ko() { this.tone(110, 0.9, 'sawtooth', 0.22, -80); this.hiss(0.7, 0.45, 500); },
  zap() { this.tone(60, 1.3, 'sawtooth', 0.22, 30); this.hiss(1.2, 0.35, 2500, 'bandpass'); },
  select() { this.tone(520, 0.05, 'square', 0.05); },
  confirm() { this.tone(330, 0.12, 'square', 0.1, 330); },
  speak(text) {
    if (!this.on || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR'; u.pitch = 0.2; u.rate = 0.85; u.volume = 1;
      if (!this.voice) this.voice = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith('pt')) || null;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
    } catch (e) { /* sem voz disponível */ }
  }
};

/* ---------------- Lutadores (originais) ---------------- */
const ROSTER = [
  { id: 'brasa', name: 'BRASA', title: 'O Punho Flamejante', color: '#c8321a', alt: '#8a1c6a',
    accent: '#ffb02e', skin: '#c68642', top: null, style: 'headband', hair: '#2a1a10',
    special: 'fire', specialName: 'Bola de Fogo', speed: 4.2, power: 1.08 },
  { id: 'nevoa', name: 'NÉVOA', title: 'A Guardiã do Gelo', color: '#1d8fb0', alt: '#3b4fc4',
    accent: '#c9f6ff', skin: '#f1c9a5', top: '#126680', style: 'ponytail', hair: '#e8f7ff',
    special: 'ice', specialName: 'Lança de Gelo (congela)', speed: 4.4, power: 0.95 },
  { id: 'trovao', name: 'TROVÃO', title: 'O Filho da Tempestade', color: '#6d3fd6', alt: '#2e7d6b',
    accent: '#ffe95c', skin: '#8d5a3b', top: '#4a2a96', style: 'spiky', hair: '#f4f4ff',
    special: 'bolt', specialName: 'Raio Veloz', speed: 4.0, power: 1.02 },
  { id: 'sombra', name: 'SOMBRA', title: 'O Assassino Sem Rosto', color: '#34423a', alt: '#5a2f2f',
    accent: '#59ff8a', skin: '#5b4a3a', top: '#263026', style: 'hood', hair: '#1b221b',
    special: 'teleport', specialName: 'Teleporte + Chute', speed: 4.6, power: 0.95 },
];

/* Golpes: quadros de preparação / ativos / recuperação, dano e caixa de acerto */
const MOVES = {
  punch:    { startup: 4,  active: 4,  recovery: 9,  dmg: 5,  range: 72, hy: -132, kb: 3, hitstun: 16 },
  kick:     { startup: 7,  active: 5,  recovery: 13, dmg: 7,  range: 92, hy: -88,  kb: 5, hitstun: 18 },
  uppercut: { startup: 7,  active: 5,  recovery: 22, dmg: 13, range: 68, hy: -128, kb: 3, launch: -14, knock: true, heavy: true },
  sweep:    { startup: 8,  active: 6,  recovery: 18, dmg: 8,  range: 98, hy: -12,  kb: 2, launch: -5, knock: true, low: true },
  jumpkick: { startup: 3,  active: 16, recovery: 0,  dmg: 9,  range: 85, hy: -64,  kb: 6, hitstun: 20 },
  teleKick: { startup: 5,  active: 5,  recovery: 16, dmg: 10, range: 92, hy: -88,  kb: 7, launch: -8, knock: true, heavy: true },
  special:  { startup: 14, active: 1,  recovery: 18 },
};

/* Poses: [inclinação, coxaF, canelaF, coxaT, canelaT, braçoF, antebraçoF, braçoT, antebraçoT]
   Ângulos medidos a partir da vertical para baixo; positivo = para frente. */
const POSE = {
  idle:    [0.08, 0.35, 0.0, -0.3, -0.1, 0.9, 2.5, 0.5, 2.2],
  crouch:  [0.7, 1.3, -0.1, 0.75, -1.05, 1.0, 2.6, 0.7, 2.4],
  punch:   [0.18, 0.35, 0.0, -0.35, -0.1, 1.57, 1.6, 0.6, 2.3],
  kick:    [-0.25, 1.6, 1.6, -0.1, -0.05, 0.6, 2.2, -0.3, 1.0],
  upper:   [-0.1, 0.4, 0.0, -0.3, -0.1, 2.95, 3.1, 0.3, 0.6],
  sweep:   [0.9, 1.25, 1.3, 1.0, -1.3, 0.6, 0.3, 0.2, 0.9],
  jump:    [0.1, 1.2, -0.4, 0.6, -1.0, 1.0, 2.6, 0.6, 2.3],
  jkick:   [-0.2, 1.3, 1.35, 0.5, -0.9, 0.8, 2.4, -0.2, 1.2],
  block:   [-0.05, 0.35, 0.0, -0.3, -0.1, 0.5, 3.0, 0.4, 2.9],
  cblock:  [0.6, 1.3, -0.1, 0.75, -1.05, 0.5, 3.0, 0.4, 2.9],
  hit:     [-0.45, 0.25, 0.1, -0.35, -0.2, -0.4, 0.5, -0.7, 0.2],
  charge:  [-0.15, 0.45, 0.0, -0.4, -0.1, -0.7, 1.2, -0.9, 1.0],
  throw:   [0.22, 0.55, 0.0, -0.45, -0.1, 1.5, 1.55, 1.4, 1.6],
  victory: [0.02, 0.2, 0.0, -0.25, -0.05, 2.85, 3.05, -0.5, 0.9],
  fatal:   [-0.15, 0.35, 0.0, -0.35, 0.0, 2.6, 2.95, 3.6, 3.3],
};
const lerpPose = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

/* ---------------- Controles ---------------- */
const CONTROLS = [
  { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    punch: ['KeyF'], kick: ['KeyG'], special: ['KeyH'], block: ['KeyE'] },
  { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    punch: ['KeyK', 'Numpad1'], kick: ['KeyL', 'Numpad2'], special: ['Semicolon', 'Numpad3', 'Slash'], block: ['KeyI', 'Numpad0'] },
];
const keys = new Set(), pressed = new Set();
const NO_SCROLL = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Semicolon']);

addEventListener('keydown', e => {
  if (NO_SCROLL.has(e.code) && game.mode !== 'menu') e.preventDefault();
  Sound.init();
  if (!keys.has(e.code)) { pressed.add(e.code); onKeyDown(e.code, e); }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const EMPTY = () => ({ left: false, right: false, up: false, down: false, block: false,
  punch: false, kick: false, special: false, upP: false, downP: false, leftP: false, rightP: false });

function readInput(i) {
  game.inputUsed = true;
  const maps = (game.vsCPU && i === 0) ? CONTROLS : [CONTROLS[i]];
  const held = a => maps.some(m => m[a].some(k => keys.has(k)));
  const tap = a => maps.some(m => m[a].some(k => pressed.has(k)));
  return { left: held('left'), right: held('right'), up: held('up'), down: held('down'), block: held('block'),
    punch: tap('punch'), kick: tap('kick'), special: tap('special'),
    upP: tap('up'), downP: tap('down'), leftP: tap('left'), rightP: tap('right') };
}

/* ---------------- Estado do jogo ---------------- */
const game = {
  mode: 'menu', phase: '', phaseT: 0, p: [], round: 1, timer: 99, timerF: 0,
  announce: null, hitstop: 0, slowmo: 0, shake: 0, particles: [], projectiles: [],
  vsCPU: true, difficulty: 1, paused: false, koWinner: null, koLoser: null,
  frame: 0, endShown: false, vicSet: false, fatalDone: false, inputUsed: false,
};

/* ---------------- Classe do lutador ---------------- */
class Fighter {
  constructor(def, side, cpu) {
    this.def = def; this.side = side; this.cpu = cpu; this.wins = 0;
    this.reset();
  }
  reset() {
    Object.assign(this, {
      x: this.side === 0 ? W * 0.3 : W * 0.7, y: GROUND, vx: 0, vy: 0,
      facing: this.side === 0 ? 1 : -1, hp: 100, dispHp: 100, state: 'idle', t: 0,
      move: null, hasHit: false, stun: 0, airHit: false, specialCd: 0, flash: 0, frozen: 0,
      combo: 0, comboT: 0, comboShow: null, crouchBlock: false, toDizzy: false, visible: true, buf: [],
      ai: { plan: null, cool: 40, defT: 0, defOn: false, jumpProj: false, finisher: null },
    });
  }
  get grounded() { return this.y >= GROUND - 0.01; }
  set(s) { this.state = s; this.t = 0; }
  go(s) { if (this.state !== s) this.set(s); }
  get invuln() { return this.state === 'knockdown' || this.state === 'getup' || !this.visible; }
  get crouching() { return this.state === 'crouch' || this.state === 'sweep' || (this.state === 'block' && this.crouchBlock); }
  hurtbox() { const h = this.crouching ? 105 : 160; return { x: this.x - 24, y: this.y - h, w: 48, h }; }
  attacking() { return !!this.move && this.state !== 'special'; }
  phase() {
    const m = this.move; if (!m) return 'none';
    if (this.t <= m.startup) return 'startup';
    if (this.t <= m.startup + m.active) return 'active';
    return 'recovery';
  }
  startMove(name) {
    this.set(name); this.move = MOVES[name]; this.hasHit = false;
    if (this.grounded) this.vx = 0;
    if (name !== 'special') Sound.whoosh();
  }

  update(inp, opp, canAct) {
    this.t++;
    if (this.specialCd > 0) this.specialCd--;
    if (this.flash > 0) this.flash--;
    if (this.comboT > 0 && --this.comboT === 0) this.combo = 0;
    if (this.comboShow && ++this.comboShow.t > 70) this.comboShow = null;
    this.dispHp = this.dispHp > this.hp ? Math.max(this.hp, this.dispHp - 0.5) : this.hp;

    // Memória de direções (para a fatalidade)
    const fwdP = this.facing === 1 ? inp.rightP : inp.leftP;
    if (inp.downP) this.buf.push({ d: 'down', f: game.frame });
    if (fwdP) this.buf.push({ d: 'fwd', f: game.frame });
    if (this.buf.length > 6) this.buf.shift();

    // Física
    if (this.y < GROUND || this.vy < 0) {
      this.vy += GRAVITY; this.y += this.vy;
      if (this.y >= GROUND) { this.y = GROUND; this.vy = 0; this.land(); }
    }
    this.x += this.vx;
    if (this.grounded && this.state !== 'walk') this.vx *= 0.78;
    this.x = clamp(this.x, 35, W - 35);

    const s = this.state;
    if (s === 'frozen') { if (--this.frozen <= 0) this.set('idle'); return; }
    if (s === 'hit') { if (this.grounded && !this.airHit && --this.stun <= 0) this.set('idle'); return; }
    if (s === 'knockdown') { if (this.t > 50 && (this.hp > 0 || this.toDizzy)) this.set('getup'); return; }
    if (s === 'getup') {
      if (this.t > 20) { if (this.toDizzy) { this.toDizzy = false; this.set('dizzy'); } else this.set('idle'); }
      return;
    }
    if (s === 'dizzy' || s === 'victory' || s === 'fatal') return;
    if (s === 'jump') { if (canAct && (inp.punch || inp.kick)) this.startMove('jumpkick'); return; }
    if (s === 'jumpkick') return;
    if (this.move && MOVES[s]) {
      const m = this.move;
      if (s === 'special' && this.t === m.startup) { this.doSpecial(opp); return; }
      if (this.t > m.startup + m.active + m.recovery) { this.move = null; this.set(inp.down && canAct ? 'crouch' : 'idle'); }
      return;
    }
    if (s === 'block' && (!inp.block || !canAct)) this.set('idle');

    if (!canAct) { if (this.grounded && this.state !== 'idle') this.go('idle'); return; }

    // Estados controláveis
    if (opp.x !== this.x) this.facing = opp.x > this.x ? 1 : -1;
    const fwd = this.facing === 1 ? inp.right : inp.left;
    const back = this.facing === 1 ? inp.left : inp.right;

    if (inp.block) { this.go('block'); this.crouchBlock = inp.down; this.vx = 0; return; }
    const projOut = this.def.special !== 'teleport' && game.projectiles.some(p => p.owner === this.side);
    if (inp.special && this.specialCd <= 0 && !projOut) { this.startMove('special'); this.specialCd = 75; return; }
    if (inp.punch) { this.startMove(inp.down ? 'uppercut' : 'punch'); return; }
    if (inp.kick) { this.startMove(inp.down ? 'sweep' : 'kick'); return; }
    if (inp.up && this.grounded) {
      this.set('jump'); this.vy = -15.5;
      this.vx = (fwd ? 1 : back ? -1 : 0) * this.def.speed * 1.15 * this.facing;
      Sound.jump(); return;
    }
    if (inp.down) { this.go('crouch'); this.vx = 0; return; }
    if (fwd || back) { this.go('walk'); this.vx = (fwd ? 1 : -0.75) * this.def.speed * this.facing; return; }
    this.go('idle'); this.vx = 0;
  }

  land() {
    if (this.state === 'jump' || this.state === 'jumpkick') { this.move = null; this.set('idle'); this.vx *= 0.3; }
    else if (this.state === 'hit' && this.airHit) {
      this.airHit = false; this.set('knockdown');
      game.shake = Math.max(game.shake, 6); Sound.thud(); spawnDust(this.x - this.facing * 60, GROUND);
    }
  }

  doSpecial(opp) {
    const d = this.def;
    Sound.special(d.special);
    if (d.special === 'teleport') {
      burst(this.x, this.y - 80, d.accent, 30);
      const dir = opp.x > this.x ? 1 : -1;
      let nx = opp.x + dir * 75;
      if (nx < 35 || nx > W - 35) nx = opp.x - dir * 75;
      this.x = clamp(nx, 35, W - 35);
      this.facing = opp.x > this.x ? 1 : -1;
      burst(this.x, this.y - 80, d.accent, 30);
      this.startMove('teleKick');
      return;
    }
    const cfg = { fire: { vx: 8.5, r: 18, dmg: 10 }, ice: { vx: 7, r: 15, dmg: 6, freeze: true }, bolt: { vx: 13, r: 12, dmg: 8 } }[d.special];
    game.projectiles.push({ x: this.x + this.facing * 55, y: this.y - 128, vx: cfg.vx * this.facing, r: cfg.r,
      dmg: cfg.dmg * d.power, freeze: !!cfg.freeze, type: d.special, owner: this.side, t: 0, color: d.accent, color2: d.color });
  }
}
const isActionable = f => ['idle', 'walk', 'crouch', 'block'].includes(f.state);

/* ---------------- IA da CPU ---------------- */
function cpuInput(me, opp) {
  const inp = EMPTY(), ai = me.ai, diff = game.difficulty;
  const dx = opp.x - me.x, dist = Math.abs(dx), dir = Math.sign(dx) || 1;
  const F = dir === 1 ? 'right' : 'left', B = dir === 1 ? 'left' : 'right';

  if (game.phase === 'finish') {
    if (game.koWinner !== me || game.phaseT < 70 || !isActionable(me)) return inp;
    if (!ai.finisher) ai.finisher = Math.random() < 0.8 ? 'fatal' : 'hit';
    if (dist > (ai.finisher === 'fatal' ? 150 : 70)) { inp[F] = true; return inp; }
    if (ai.finisher === 'fatal') startFatality(me, opp);
    else { inp.down = true; inp.punch = true; }
    return inp;
  }
  if (game.phase !== 'fight') return inp;

  if (me.state === 'jump') { if (dist < 130 && me.vy > -4) inp.kick = true; return inp; }

  // Defesa
  const threat = opp.attacking() && opp.phase() !== 'recovery' && dist < 150;
  const proj = game.projectiles.find(p => p.owner !== me.side && (me.x - p.x) * p.vx > 0 && Math.abs(me.x - p.x) < 240);
  if (threat || proj) {
    if (ai.defT <= 0) {
      ai.defT = 18;
      ai.defOn = Math.random() < [0.25, 0.55, 0.85][diff];
      ai.jumpProj = !!proj && Math.random() < 0.35;
    }
    ai.defT--;
    if (ai.defOn) {
      if (ai.jumpProj && proj) { inp.up = true; inp[F] = true; return inp; }
      inp.block = true; if (opp.state === 'sweep') inp.down = true;
      return inp;
    }
  } else ai.defT = 0;

  // Plano atual (andar, agachar, defender por alguns quadros)
  if (ai.plan && ai.plan.frames > 0) { ai.plan.frames--; Object.assign(inp, ai.plan.hold); return inp; }
  if (ai.cool > 0) { ai.cool--; return inp; }
  ai.cool = [26, 14, 7][diff] + Math.floor(Math.random() * [20, 12, 6][diff]);

  const r = Math.random();
  const plan = (hold, frames) => { ai.plan = { hold, frames }; Object.assign(inp, hold); };
  const canSpecial = me.specialCd <= 0;
  if (dist > 280) {
    if (r < 0.3 && canSpecial) inp.special = true;
    else if (r < 0.4) { inp.up = true; inp[F] = true; }
    else plan({ [F]: true }, 25);
  } else if (dist > 100) {
    if (r < 0.42) plan({ [F]: true }, 16);
    else if (r < 0.56 && canSpecial) inp.special = true;
    else if (r < 0.7) { inp.up = true; inp[F] = true; }
    else if (r < 0.82) plan({ [B]: true }, 14);
    else plan({ down: true }, 12);
  } else {
    if (r < 0.3) inp.punch = true;
    else if (r < 0.55) inp.kick = true;
    else if (r < 0.67) { inp.down = true; inp.punch = true; }
    else if (r < 0.79) { inp.down = true; inp.kick = true; }
    else if (r < 0.87) plan({ [B]: true }, 16);
    else if (r < 0.93) plan({ block: true }, 20);
    else if (canSpecial) inp.special = true;
  }
  return inp;
}

function getInput(i) {
  const f = game.p[i];
  return f.cpu ? cpuInput(f, game.p[1 - i]) : readInput(i);
}

/* ---------------- Partículas ---------------- */
function addP(o) {
  const p = Object.assign({ x: 0, y: 0, vx: 0, vy: 0, life: 30, size: 3, color: '#fff', grav: 0, type: 'dot', drag: 0.96 }, o);
  p.max = p.life; game.particles.push(p);
}
function spawnHit(x, y, dir, heavy) {
  for (let i = 0; i < (heavy ? 22 : 12); i++) {
    const a = rand(-1.1, 1.1) + (dir > 0 ? 0 : Math.PI), sp = rand(3, heavy ? 12 : 8);
    addP({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(10, 22), type: 'spark',
      color: Math.random() < 0.5 ? '#fff6c0' : '#ffb030', size: 2 });
  }
  for (let i = 0; i < (heavy ? 10 : 5); i++)
    addP({ x, y, vx: dir * rand(1, 6), vy: rand(-6, -1), life: rand(30, 60), type: 'drop', color: '#a8001a', size: rand(2, 4.5), grav: 0.35, drag: 0.99 });
  addP({ x, y, type: 'ring', life: 12, size: heavy ? 44 : 26, color: '#fff' });
}
function spawnBlock(x, y) {
  for (let i = 0; i < 8; i++) {
    const a = rand(0, Math.PI * 2);
    addP({ x, y, vx: Math.cos(a) * rand(2, 5), vy: Math.sin(a) * rand(2, 5), life: rand(8, 14), type: 'spark', color: '#9fd8ff', size: 2 });
  }
  addP({ x, y, type: 'ring', life: 10, size: 22, color: '#9fd8ff' });
}
function spawnDust(x, y) {
  for (let i = 0; i < 14; i++)
    addP({ x: x + rand(-50, 50), y: y - rand(0, 6), vx: rand(-1.5, 1.5), vy: rand(-1.2, -0.2), life: rand(25, 45), type: 'smoke', color: '#8a7466', size: rand(6, 12), drag: 0.95 });
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), sp = rand(1, 6);
    addP({ x: x + rand(-15, 15), y: y + rand(-60, 60), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(15, 30), type: 'glow', color, size: rand(3, 7) });
  }
}
function disintegrate(l, w) {
  const cols = [l.def.color, l.def.skin, l.def.top || l.def.skin, l.def.accent, w.def.accent];
  for (let i = 0; i < 200; i++)
    addP({ x: l.x + rand(-26, 26), y: l.y - rand(0, 165), vx: rand(-8, 8), vy: rand(-12, 2), life: rand(50, 110),
      type: 'dot', color: cols[i % cols.length], size: rand(2, 5.5), grav: 0.28, drag: 0.985 });
  for (let i = 0; i < 40; i++) {
    const a = rand(0, Math.PI * 2);
    addP({ x: l.x, y: l.y - 90, vx: Math.cos(a) * rand(4, 14), vy: Math.sin(a) * rand(4, 14), life: rand(15, 30), type: 'spark', color: w.def.accent, size: 3 });
  }
  addP({ x: l.x, y: l.y - 90, type: 'ring', life: 25, size: 160, color: w.def.accent });
}
function updateParticles() {
  for (const p of game.particles) {
    p.x += p.vx; p.y += p.vy; p.vy += p.grav; p.vx *= p.drag;
    if (p.type !== 'drop' && p.type !== 'dot') p.vy *= p.drag;
    if ((p.type === 'drop' || p.type === 'dot') && p.grav && p.y >= GROUND + 4) {
      p.y = GROUND + rand(0, 8); p.vx = 0; p.vy = 0; p.grav = 0; p.life = Math.min(p.life, 90);
    }
    p.life--;
  }
  game.particles = game.particles.filter(p => p.life > 0);
  if (game.particles.length > 700) game.particles.splice(0, game.particles.length - 700);
}

/* ---------------- Combate ---------------- */
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

function checkMelee(att, def) {
  if (!att.move || att.state === 'special' || att.hasHit || att.phase() !== 'active' || def.invuln) return;
  const m = att.move;
  const x1 = att.x + att.facing * 12, x2 = att.x + att.facing * m.range;
  const hb = { x: Math.min(x1, x2), y: att.y + m.hy - 18, w: Math.abs(x2 - x1), h: 36 };
  if (overlap(hb, def.hurtbox())) {
    att.hasHit = true;
    const hx = att.x + att.facing * clamp(Math.abs(def.x - att.x) - 18, 20, m.range);
    applyHit(att, def, m, hx, att.y + m.hy, att.facing);
  }
}

function applyHit(att, def, m, hx, hy, dir) {
  const blocking = def.state === 'block' && (!m.low || def.crouchBlock) && game.phase === 'fight';
  let dmg = m.dmg * (m.proj ? 1 : att.def.power);

  if (blocking) {
    if (def.hp > 1) def.hp = Math.max(1, def.hp - dmg * 0.15);
    def.vx = dir * 4; Sound.block(); spawnBlock(hx, hy); game.hitstop = 3;
    return;
  }
  if (def.state === 'hit' || def.airHit || def.state === 'frozen') att.combo++; else att.combo = 1;
  att.comboT = 70;
  if (att.combo >= 2) att.comboShow = { n: att.combo, t: 0 };
  dmg *= Math.max(0.45, 1 - (att.combo - 1) * 0.12);

  def.hp = Math.max(0, def.hp - dmg); def.flash = 8; def.move = null; def.frozen = 0;
  const heavy = m.heavy || m.knock || dmg >= 9;
  Sound.hit(heavy); game.hitstop = heavy ? 8 : 5; game.shake = Math.max(game.shake, heavy ? 10 : 5);
  spawnHit(hx, hy, dir, heavy);

  const launch = (vy, vx) => { def.set('hit'); def.airHit = true; def.vy = vy; def.vx = dir * vx; def.y = Math.min(def.y, GROUND - 1); };

  if (game.phase === 'finish') {           // golpe simples no "FINALIZE!"
    launch(-10, 6); game.phase = 'end'; game.phaseT = 0; Sound.ko(); return;
  }
  if (def.hp <= 0) { launch(-11, 6); onKO(att, def); return; }
  if (m.freeze && def.grounded) { def.set('frozen'); def.frozen = 80; return; }
  if (m.knock || !def.grounded) launch(m.launch || -7, (m.kb || 4) + 1);
  else { def.set('hit'); def.stun = m.hitstun || 16; def.vx = dir * m.kb; }
}

function updateProjectiles(active) {
  const P = game.projectiles;
  for (const p of P) {
    p.x += p.vx; p.t++;
    if (p.type === 'bolt') { if (p.t % 2 === 0) addP({ x: p.x, y: p.y + rand(-6, 6), vx: rand(-1, 1), vy: rand(-2, 2), life: 8, type: 'spark', color: p.color, size: 2 }); }
    else addP({ x: p.x - p.vx * 0.6 + rand(-4, 4), y: p.y + rand(-6, 6), vx: -p.vx * 0.12, vy: rand(-1, 0.6), life: rand(10, 20), type: 'glow', color: p.type === 'fire' ? '#ff6a10' : '#9fe8ff', size: p.r * 0.55 });
  }
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j];
    if (a.owner !== b.owner && Math.abs(a.x - b.x) < a.r + b.r && Math.abs(a.y - b.y) < a.r + b.r) {
      a.dead = b.dead = true; burst((a.x + b.x) / 2, a.y, '#ffffff', 25); Sound.hit(true);
    }
  }
  for (const p of P) {
    if (p.dead) continue;
    if (p.x < -60 || p.x > W + 60) { p.dead = true; continue; }
    if (!active) continue;
    const def = game.p[1 - p.owner];
    if (def.invuln) continue;
    const hb = def.hurtbox();
    if (p.x > hb.x - p.r && p.x < hb.x + hb.w + p.r && p.y > hb.y - p.r && p.y < hb.y + hb.h + p.r) {
      p.dead = true;
      applyHit(game.p[p.owner], def, { dmg: p.dmg, kb: 6, hitstun: 22, freeze: p.freeze, proj: true,
        heavy: p.type === 'fire', knock: p.type === 'fire', launch: -6 }, p.x, p.y, Math.sign(p.vx));
    }
  }
  game.projectiles = P.filter(p => !p.dead);
}

function separate(a, b) {
  if (!a.visible || !b.visible || a.invuln || b.invuln) return;
  const dx = b.x - a.x, MIN = 46;
  if (Math.abs(dx) < MIN && Math.abs(a.y - b.y) < 110) {
    const s = dx === 0 ? (a.side === 0 ? 1 : -1) : Math.sign(dx);
    const push = (MIN - Math.abs(dx)) / 2;
    a.x = clamp(a.x - s * push, 35, W - 35);
    b.x = clamp(b.x + s * push, 35, W - 35);
    if (Math.abs(b.x - a.x) < MIN - 1) {           // um deles está na parede
      if (a.x <= 35 || a.x >= W - 35) b.x = clamp(a.x + s * MIN, 35, W - 35);
      else a.x = clamp(b.x - s * MIN, 35, W - 35);
    }
  }
}

/* ---------------- Fluxo da partida ---------------- */
function announce(text, o = {}) { game.announce = { text, t: 0, dur: o.dur || 70, size: o.size || 100, style: o.style || 'gold' }; }

function startMatch(defs) {
  let d2 = defs[1];
  if (defs[0] === defs[1]) d2 = Object.assign({}, defs[1], { color: defs[1].alt, top: defs[1].top ? shade(defs[1].alt, -0.35) : null });
  game.p = [new Fighter(defs[0], 0, false), new Fighter(d2, 1, game.vsCPU)];
  game.round = 1; game.mode = 'fight'; game.phase = 'vs'; game.phaseT = 0; game.paused = false;
  game.particles = []; game.projectiles = []; game.announce = null;
  show(null);
  Sound.speak(`${defs[0].name} contra ${d2.name}`);
}

function startRound() {
  game.p.forEach(f => f.reset());
  Object.assign(game, { projectiles: [], particles: [], timer: 99, timerF: 0, phase: 'intro', phaseT: 0, announce: null,
    vicSet: false, endShown: false, fatalDone: false, koWinner: null, koLoser: null, hitstop: 0, slowmo: 0 });
}

function onKO(w, l) {
  game.phase = 'ko'; game.phaseT = 0; w.wins++;
  game.koWinner = w; game.koLoser = l; game.slowmo = 45; game.projectiles = [];
  Sound.ko(); announce('NOCAUTE!', { dur: 75, size: 110, style: 'red' });
}

function timeUp() {
  const [a, b] = game.p;
  game.projectiles = []; game.phase = 'ko'; game.phaseT = 0;
  if (Math.abs(a.hp - b.hp) < 0.01) { game.koWinner = null; announce('EMPATE!', { dur: 90 }); return; }
  const w = a.hp > b.hp ? a : b;
  w.wins++; game.koWinner = w; game.koLoser = w === a ? b : a;
  announce('TEMPO ESGOTADO!', { dur: 75, size: 80 });
}

function koPhase() {
  const t = game.phaseT, w = game.koWinner, l = game.koLoser;
  if (w && !game.vicSet && t >= 60 && w.wins < 2 && w.grounded && isActionable(w)) { w.set('victory'); game.vicSet = true; }
  if (w && t === 80 && w.wins < 2)
    announce(w.hp >= 99.9 ? 'VITÓRIA PERFEITA!' : `${w.def.name} VENCE`, { dur: 75, size: 72 });
  if (t === 165) {
    if (w && w.wins >= 2) {
      w.move = null; w.set('idle'); w.vx = 0;
      if (l.state === 'knockdown') l.toDizzy = true;
      else { l.move = null; l.set('dizzy'); }
      game.phase = 'finish'; game.phaseT = 0;
      announce('FINALIZE!', { dur: 90, size: 120, style: 'red' }); Sound.speak('Finalize!');
    } else { game.round++; startRound(); }
  }
}

function checkFatal(f) {
  const b = f.buf, n = b.length;
  return n >= 2 && b[n - 2].d === 'down' && b[n - 1].d === 'fwd' &&
    b[n - 1].f - b[n - 2].f < 30 && game.frame - b[n - 1].f < 30;
}

function startFatality(w, l) {
  game.phase = 'fatality'; game.phaseT = 0; game.projectiles = [];
  w.move = null; w.vx = 0; w.facing = l.x > w.x ? 1 : -1; w.set('fatal');
  Sound.tone(80, 1.2, 'sawtooth', 0.15, 40);
}

function fatalityPhase() {
  const t = game.phaseT, w = game.koWinner, l = game.koLoser;
  if (t === 40) { Sound.zap(); game.shake = 14; }
  if (t > 40 && t < 105) {
    if (t % 6 === 0) l.flash = 3;
    if (t % 3 === 0) addP({ x: l.x + rand(-30, 30), y: l.y - rand(0, 160), vx: rand(-3, 3), vy: rand(-5, -1), life: 18, type: 'spark', color: w.def.accent, size: 2 });
    game.shake = Math.max(game.shake, 5);
  }
  if (t === 105) { disintegrate(l, w); l.visible = false; Sound.ko(); game.shake = 22; game.fatalDone = true; }
  if (t === 150) { announce('FATALIDADE!', { dur: 200, size: 112, style: 'red' }); Sound.speak('Fatalidade!'); }
  if (t === 300) { game.phase = 'end'; game.phaseT = 0; }
}

function endPhase() {
  const w = game.koWinner;
  if (!game.endShown && game.phaseT >= 50 && w.grounded && w.state !== 'hit') {
    w.move = null; w.vx = 0; w.set('victory'); game.endShown = true;
    announce(`${w.def.name} VENCE!`, { dur: 1e9, size: 84 });
    Sound.speak(`${w.def.name.toLowerCase()} vence`);
  }
}

function updateFight() {
  game.phaseT++;
  const [a, b] = game.p;
  if (game.announce && ++game.announce.t > game.announce.dur) game.announce = null;
  game.shake = game.shake > 0.3 ? game.shake * 0.88 : 0;

  if (game.phase === 'vs') { a.t++; b.t++; if (game.phaseT > 170) startRound(); return; }
  if (game.hitstop > 0) { game.hitstop--; return; }
  if (game.slowmo > 0) { game.slowmo--; if (game.slowmo % 3) return; }

  switch (game.phase) {
    case 'intro':
      if (game.phaseT === 1) { announce('ROUND ' + game.round, { dur: 65 }); Sound.speak('Round ' + game.round); }
      if (game.phaseT === 72) { announce('LUTEM!', { dur: 45, size: 125, style: 'red' }); Sound.speak('Lutem!'); Sound.confirm(); }
      if (game.phaseT >= 80) { game.phase = 'fight'; game.phaseT = 0; }
      break;
    case 'fight':
      if (++game.timerF >= 60) { game.timerF = 0; if (--game.timer <= 0) { game.timer = 0; timeUp(); } }
      break;
    case 'ko': koPhase(); break;
    case 'finish':
      if (game.phaseT > 480) {
        const l = game.koLoser;
        l.set('hit'); l.airHit = true; l.vy = -3; l.vx = 0; l.y = GROUND - 1;
        game.phase = 'end'; game.phaseT = 0;
      }
      break;
    case 'fatality': fatalityPhase(); break;
    case 'end': endPhase(); break;
  }

  const fightOn = game.phase === 'fight', fin = game.phase === 'finish';
  const inA = getInput(0), inB = getInput(1);

  if (fin) {
    const w = game.koWinner, l = game.koLoser, inp = w.side === 0 ? inA : inB;
    if (!w.cpu && inp.special && isActionable(w) && checkFatal(w) && Math.abs(w.x - l.x) < 230) {
      startFatality(w, l); inp.special = false;
    }
  }
  const finNow = game.phase === 'finish';
  a.update(inA, b, fightOn || (finNow && game.koWinner === a));
  b.update(inB, a, fightOn || (finNow && game.koWinner === b));
  separate(a, b);
  if (fightOn || finNow) { checkMelee(a, b); checkMelee(b, a); }
  updateProjectiles(game.phase === 'fight' || game.phase === 'finish');
}

/* ---------------- Laço principal ---------------- */
function update() {
  game.frame++;
  if (game.mode === 'fight' && !game.paused) updateFight();
  if (!game.paused) updateParticles();
  if (game.mode !== 'fight' || game.inputUsed || game.paused) pressed.clear();
  game.inputUsed = false;
}

let last = performance.now(), acc = 0;
const STEP = 1000 / 60;
function loop(now) {
  acc += Math.min(100, now - last); last = now;
  while (acc >= STEP) { update(); acc -= STEP; }
  render();
  requestAnimationFrame(loop);
}

/* =========================================================
   DESENHO
   ========================================================= */

/* ---------- Cenário pré-renderizado ---------- */
const bg = document.createElement('canvas');
bg.width = W; bg.height = H;

function buildBG() {
  const g = bg.getContext('2d'), R = mulberry32(1337);
  // céu
  const s = g.createLinearGradient(0, 0, 0, 400);
  s.addColorStop(0, '#07040d'); s.addColorStop(0.5, '#2a0a1c'); s.addColorStop(1, '#6e1d12');
  g.fillStyle = s; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(255,240,220,${R() * 0.7})`; g.fillRect(R() * W, R() * 260, R() * 1.8 + 0.4, R() * 1.8 + 0.4); }
  // lua
  const mx = 700, my = 120;
  const mg = g.createRadialGradient(mx, my, 40, mx, my, 190);
  mg.addColorStop(0, 'rgba(255,120,80,.4)'); mg.addColorStop(1, 'rgba(255,60,40,0)');
  g.fillStyle = mg; g.fillRect(0, 0, W, 420);
  g.fillStyle = '#f6c9a0'; g.beginPath(); g.arc(mx, my, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(190,110,80,.35)';
  [[-18, -10, 10], [14, 8, 13], [-6, 22, 7], [22, -20, 6]].forEach(([x, y, r]) => { g.beginPath(); g.arc(mx + x, my + y, r, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = 'rgba(20,5,15,.75)';
  [[640, 128, 120, 6], [720, 145, 90, 5], [600, 100, 70, 4]].forEach(([x, y, w, h]) => { g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill(); });
  // montanhas
  const mountain = (base, amp, color, step) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
    let i = 0;
    for (let x = -step; x <= W + step; x += step, i++) g.lineTo(x, base - (i % 2 ? R() * amp : R() * amp * 0.35));
    g.lineTo(W, H); g.closePath(); g.fill();
  };
  mountain(300, 110, '#2b0f1f', 55);
  // templo
  const cx = 300; let y = 398;
  g.fillStyle = '#14070d';
  g.fillRect(cx - 160, y - 18, 320, 18); g.fillRect(cx - 140, y - 30, 280, 12);
  y -= 30;
  [[220, 58], [170, 48], [120, 42]].forEach(([w, h], i) => {
    g.fillStyle = '#14070d'; g.fillRect(cx - w / 2 + 22, y - h, w - 44, h);
    g.fillStyle = 'rgba(255,120,40,.75)';
    for (let k = 0; k < 3 - i; k++) g.fillRect(cx - (3 - i - 1) * 18 + k * 36 - 5, y - h + 14, 10, 16);
    g.fillStyle = '#0e0509';
    g.beginPath();
    g.moveTo(cx - w / 2 - 28, y - h + 10);
    g.quadraticCurveTo(cx - w / 4, y - h - 2, cx, y - h - 26);
    g.quadraticCurveTo(cx + w / 4, y - h - 2, cx + w / 2 + 28, y - h + 10);
    g.lineTo(cx + w / 2 - 6, y - h + 2); g.lineTo(cx - w / 2 + 6, y - h + 2); g.closePath(); g.fill();
    y -= h + 18;
  });
  g.fillRect(cx - 3, y - 30, 6, 40);
  mountain(360, 60, '#1a0812', 40);
  // chão de pedra
  const fg = g.createLinearGradient(0, 398, 0, H);
  fg.addColorStop(0, '#3a2a24'); fg.addColorStop(1, '#120c0b');
  g.fillStyle = fg; g.fillRect(0, 398, W, H - 398);
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2;
  for (let i = 1; i <= 9; i++) { const yy = 398 + Math.pow(i / 9, 1.8) * 142; g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
  for (let x0 = -640; x0 <= W + 640; x0 += 90) {
    const xt = x0 + (480 - x0) * 0.5;
    g.beginPath(); g.moveTo(xt, 398); g.lineTo(x0, H); g.stroke();
  }
  g.fillStyle = 'rgba(255,170,110,.18)'; g.fillRect(0, 398, W, 2);
  for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(90,0,10,${0.15 + R() * 0.2})`; g.beginPath(); g.ellipse(R() * W, 430 + R() * 100, 8 + R() * 30, 3 + R() * 6, 0, 0, Math.PI * 2); g.fill(); }
  // suportes das tochas
  [120, 840].forEach(tx => {
    g.fillStyle = '#1a1210'; g.fillRect(tx - 4, 300, 8, 110);
    g.fillRect(tx - 14, 404, 28, 8);
    g.fillStyle = '#2d201a'; g.beginPath(); g.moveTo(tx - 20, 292); g.lineTo(tx + 20, 292); g.lineTo(tx + 10, 306); g.lineTo(tx - 10, 306); g.closePath(); g.fill();
  });
  // pilares com estandartes
  [[0, 62], [898, 62]].forEach(([px, pw]) => {
    const pg = g.createLinearGradient(px, 0, px + pw, 0);
    pg.addColorStop(0, '#1a1210'); pg.addColorStop(0.5, '#4a3a32'); pg.addColorStop(1, '#1a1210');
    g.fillStyle = pg; g.fillRect(px, 0, pw, H);
    g.fillStyle = 'rgba(0,0,0,.45)';
    for (let yy = 60; yy < H; yy += 120) g.fillRect(px, yy, pw, 8);
    g.fillStyle = '#6e0c0c'; g.fillRect(px + 9, 130, pw - 18, 170);
    g.beginPath(); g.moveTo(px + 9, 300); g.lineTo(px + pw / 2, 320); g.lineTo(px + pw - 9, 300); g.fill();
    g.strokeStyle = '#c99a3a'; g.lineWidth = 2; g.strokeRect(px + 12, 134, pw - 24, 162);
    g.beginPath(); g.arc(px + pw / 2, 200, 14, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(px + pw / 2, 188); g.quadraticCurveTo(px + pw / 2 + 9, 200, px + pw / 2, 212); g.quadraticCurveTo(px + pw / 2 - 9, 200, px + pw / 2, 188); g.stroke();
  });
}

const embers = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: rand(0.3, 1.2), r: rand(1, 2.5), o: Math.random() * 6 }));

function drawStageFX() {
  const t = game.frame;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const tx of [120, 840]) {
    const ty = 292, fl = Math.sin(t * 0.3 + tx) * 0.5 + Math.sin(t * 0.17 + tx * 2) * 0.5;
    const g = ctx.createRadialGradient(tx, ty, 5, tx, ty, 170 + fl * 12);
    g.addColorStop(0, 'rgba(255,140,40,.33)'); g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g; ctx.fillRect(tx - 190, ty - 190, 380, 380);
    ['#ff3a00', '#ff7a10', '#ffc030', '#fff2b0'].forEach((c, i) => {
      const w = 16 - i * 3.2, h = 42 - i * 7 + fl * 5;
      ctx.globalAlpha = 0.85; ctx.fillStyle = c; ctx.beginPath();
      ctx.moveTo(tx - w, ty);
      ctx.quadraticCurveTo(tx - w * 0.8, ty - h * 0.6, tx + Math.sin(t * 0.2 + i) * 4, ty - h);
      ctx.quadraticCurveTo(tx + w * 0.8, ty - h * 0.6, tx + w, ty);
      ctx.closePath(); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  for (const e of embers) {
    e.y -= e.s; e.x += Math.sin((t + e.o * 50) * 0.02) * 0.4;
    if (e.y < -10) { e.y = H + 10; e.x = Math.random() * W; }
    ctx.fillStyle = `rgba(255,${(120 + e.r * 40) | 0},40,${0.35 + 0.3 * Math.sin(t * 0.1 + e.o)})`;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // névoa
  for (let i = 0; i < 2; i++) {
    const x = ((t * (0.25 + i * 0.15) + i * 520) % (W + 800)) - 400;
    ctx.save(); ctx.translate(x, 440 + i * 30); ctx.scale(3, 0.45);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120);
    g.addColorStop(0, 'rgba(200,100,90,.12)'); g.addColorStop(1, 'rgba(200,100,90,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/* ---------- Animação do lutador ---------- */
function atk(from, to, f) {
  const m = f.move; if (!m) return from;
  const t = f.t; let k;
  if (t <= m.startup) k = ease(t / m.startup);
  else if (t <= m.startup + m.active) k = 1;
  else k = 1 - ease(clamp((t - m.startup - m.active) / Math.max(1, m.recovery), 0, 1));
  return lerpPose(from, to, k);
}

function getPose(f) {
  const s = f.state, t = f.t, tt = t + f.side * 17;
  let p, rot = 0;
  switch (s) {
    case 'idle':
      p = POSE.idle.slice(); p[0] += Math.sin(tt * 0.09) * 0.04; p[5] += Math.sin(tt * 0.09) * 0.07; break;
    case 'walk': {
      const ph = t * 0.22 * (f.vx * f.facing >= 0 ? 1 : -1);
      p = POSE.idle.slice();
      p[1] = 0.05 + Math.sin(ph) * 0.45; p[2] = p[1] - 0.5 * Math.max(0, Math.cos(ph));
      p[3] = 0.05 - Math.sin(ph) * 0.45; p[4] = p[3] - 0.5 * Math.max(0, -Math.cos(ph));
      break;
    }
    case 'crouch': p = POSE.crouch; break;
    case 'block': p = f.crouchBlock ? POSE.cblock : POSE.block; break;
    case 'jump': p = POSE.jump; break;
    case 'jumpkick': p = lerpPose(POSE.jump, POSE.jkick, ease(clamp(t / 3, 0, 1))); break;
    case 'punch': p = atk(POSE.idle, POSE.punch, f); break;
    case 'kick': case 'teleKick': p = atk(POSE.idle, POSE.kick, f); break;
    case 'sweep': p = atk(POSE.crouch, POSE.sweep, f); break;
    case 'uppercut': {
      const m = f.move || MOVES.uppercut;
      if (t <= m.startup) p = lerpPose(POSE.idle, POSE.crouch, ease(t / m.startup));
      else if (t <= m.startup + m.active) p = lerpPose(POSE.crouch, POSE.upper, ease(clamp((t - m.startup) / 3, 0, 1)));
      else p = lerpPose(POSE.upper, POSE.idle, ease(clamp((t - m.startup - m.active) / m.recovery, 0, 1)));
      break;
    }
    case 'special': {
      const m = f.move || MOVES.special;
      p = t <= m.startup ? lerpPose(POSE.idle, POSE.charge, ease(t / m.startup))
        : lerpPose(POSE.throw, POSE.idle, ease(clamp((t - m.startup) / m.recovery, 0, 1)));
      break;
    }
    case 'hit': p = POSE.hit; if (f.airHit) rot = -0.6; break;
    case 'frozen': p = POSE.hit; break;
    case 'knockdown': p = POSE.hit; rot = lerp(-0.6, -Math.PI / 2, ease(clamp(t / 8, 0, 1))); break;
    case 'getup':
      p = lerpPose(POSE.crouch, POSE.idle, ease(clamp((t - 10) / 10, 0, 1)));
      rot = lerp(-Math.PI / 2, 0, ease(clamp(t / 12, 0, 1)));
      break;
    case 'dizzy':
      p = POSE.idle.slice(); p[0] = Math.sin(t * 0.07) * 0.25;
      p[5] = 0.15 + Math.sin(t * 0.07) * 0.2; p[6] = 0.1; p[7] = -0.1; p[8] = 0;
      break;
    case 'victory': p = lerpPose(POSE.idle, POSE.victory, ease(clamp(t / 15, 0, 1))); break;
    case 'fatal': p = lerpPose(POSE.idle, POSE.fatal, ease(clamp(t / 20, 0, 1))); break;
    default: p = POSE.idle;
  }
  return { p, rot };
}

function drawFighter(c, f, x = f.x, y = f.y, scale = 1, facing = f.facing) {
  if (!f.visible) return;
  const d = f.def, { p, rot } = getPose(f);
  const [lean, fTh, fSh, bTh, bSh, fUp, fFo, bUp, bFo] = p;
  const white = f.flash > 0 && f.flash % 4 < 2;
  const col = cc => (white ? '#ffffff' : cc);

  c.save();
  c.translate(x, y); c.scale(scale * facing, scale);
  if (rot) { c.translate(0, -14 * Math.abs(Math.sin(rot))); c.rotate(rot); }
  if (f.state === 'special' && d.special === 'teleport' && f.move) c.globalAlpha = clamp(1 - f.t / f.move.startup, 0.05, 1);
  if (f.state === 'special' || f.state === 'fatal') { c.shadowColor = d.accent; c.shadowBlur = 25; }

  const LEG = 40, ARM = 28, TOR = 50;
  const seg = (pt, a, l) => ({ x: pt.x + Math.sin(a) * l, y: pt.y + Math.cos(a) * l });
  const hip = { x: 0, y: 0 };
  const fk = seg(hip, fTh, LEG), ff = seg(fk, fSh, LEG), bk = seg(hip, bTh, LEG), bf = seg(bk, bSh, LEG);
  c.translate(0, -Math.max(ff.y, bf.y));                     // pés no chão
  const sh = { x: Math.sin(lean) * TOR, y: -Math.cos(lean) * TOR };
  const hd = { x: sh.x + Math.sin(lean) * 17, y: sh.y - Math.cos(lean) * 17 };
  const fe = seg(sh, fUp, ARM), fh = seg(fe, fFo, ARM), be = seg(sh, bUp, ARM), bh = seg(be, bFo, ARM);

  const limb = (pts, w, color) => {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.strokeStyle = '#0a0508'; c.lineWidth = w + 5; c.stroke();
    c.strokeStyle = color; c.lineWidth = w; c.stroke();
  };
  const fist = (pt, color) => { c.fillStyle = color; c.strokeStyle = '#0a0508'; c.lineWidth = 2.5; c.beginPath(); c.arc(pt.x, pt.y, 6.5, 0, Math.PI * 2); c.fill(); c.stroke(); };
  const foot = (pt, a) => limb([pt, seg(pt, a + Math.PI / 2, 11)], 7, col('#1a1010'));

  // braço de trás
  limb([sh, be, bh], 10, col(shade(d.skin, -0.25))); fist(bh, col(shade(d.accent, -0.3)));
  // perna de trás
  limb([hip, bk, bf], 13, col(shade(d.color, -0.35))); foot(bf, bSh);
  // tronco
  limb([hip, sh], 22, col(d.top || d.skin));
  if (!d.top) { c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(sh.x * 0.55 + 6, sh.y * 0.55); c.lineTo(sh.x * 0.8 + 6, sh.y * 0.8); c.stroke(); }
  // faixa da cintura
  const tick = game.frame + f.side * 30;
  c.strokeStyle = col(d.accent); c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(Math.sin(lean) * 6 - 2, -Math.cos(lean) * 6);
  c.quadraticCurveTo(-14, 4, -20, 16 + Math.sin(tick * 0.15) * 3); c.stroke();
  c.fillStyle = col(d.accent); c.beginPath(); c.ellipse(Math.sin(lean) * 6, -Math.cos(lean) * 6, 12, 5, lean, 0, Math.PI * 2); c.fill();
  // perna da frente
  limb([hip, fk, ff], 14, col(d.color)); foot(ff, fSh);
  // cabeça
  drawHead(c, f, hd, col, tick);
  // braço da frente
  limb([sh, fe, fh], 11, col(d.skin)); fist(fh, col(d.accent));
  c.restore();

  if (f.state === 'frozen') {
    c.save(); c.translate(x, y);
    c.fillStyle = 'rgba(170,230,255,.42)'; c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-42, 0); c.lineTo(-38, -172); c.lineTo(36, -178); c.lineTo(44, 0); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-20, -150); c.lineTo(-8, -100); c.moveTo(18, -160); c.lineTo(24, -120); c.stroke();
    c.restore();
  }
}

function drawHead(c, f, h, col, tick) {
  const d = f.def, R = 13;
  c.lineCap = 'round';
  if (d.style === 'ponytail') {
    c.strokeStyle = '#0a0508'; c.lineWidth = 11;
    const tail = () => { c.beginPath(); c.moveTo(h.x - 8, h.y - 6); c.quadraticCurveTo(h.x - 26, h.y - 4 + Math.sin(tick * 0.1) * 3, h.x - 22, h.y + 20 + Math.sin(tick * 0.12) * 4); c.stroke(); };
    tail(); c.strokeStyle = col(d.hair); c.lineWidth = 7; tail();
  }
  if (d.style === 'headband') {
    c.strokeStyle = col(d.accent); c.lineWidth = 4;
    c.beginPath(); c.moveTo(h.x - 10, h.y - 5); c.quadraticCurveTo(h.x - 22, h.y - 6, h.x - 32, h.y - 1 + Math.sin(tick * 0.2) * 5); c.stroke();
    c.beginPath(); c.moveTo(h.x - 10, h.y - 4); c.quadraticCurveTo(h.x - 20, h.y + 2, h.x - 28, h.y + 8 + Math.sin(tick * 0.18 + 1) * 4); c.stroke();
  }
  c.fillStyle = col(d.skin); c.strokeStyle = '#0a0508'; c.lineWidth = 3;
  c.beginPath(); c.arc(h.x, h.y, R, 0, Math.PI * 2); c.fill(); c.stroke();

  switch (d.style) {
    case 'headband':
      c.fillStyle = col(d.hair); c.beginPath(); c.arc(h.x, h.y, R + 1, Math.PI * 1.05, Math.PI * 2); c.fill();
      c.fillStyle = col(d.accent); c.fillRect(h.x - R, h.y - 7, R * 2, 5);
      break;
    case 'ponytail':
      c.fillStyle = col(d.hair); c.beginPath(); c.arc(h.x, h.y, R + 1.5, Math.PI * 0.95, Math.PI * 2.08); c.fill();
      break;
    case 'spiky':
      c.fillStyle = col(d.hair); c.strokeStyle = '#0a0508'; c.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * (0.95 + i * 0.16);
        c.beginPath();
        c.moveTo(h.x + Math.cos(a - 0.22) * R, h.y + Math.sin(a - 0.22) * R);
        c.lineTo(h.x + Math.cos(a - 0.35) * (R + 15), h.y + Math.sin(a - 0.35) * (R + 15));
        c.lineTo(h.x + Math.cos(a + 0.22) * R, h.y + Math.sin(a + 0.22) * R);
        c.closePath(); c.fill(); c.stroke();
      }
      c.beginPath(); c.arc(h.x, h.y, R + 1, Math.PI * 1.0, Math.PI * 1.95); c.fill();
      break;
    case 'hood':
      c.fillStyle = col(d.top); c.strokeStyle = '#0a0508'; c.lineWidth = 3;
      c.beginPath(); c.arc(h.x - 2, h.y - 1, R + 4, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(h.x - 14, h.y + 4); c.lineTo(h.x - 26, h.y + 22); c.lineTo(h.x - 8, h.y + 12); c.fill();
      c.fillStyle = '#050505'; c.beginPath(); c.ellipse(h.x + 5, h.y + 1, 8, 10, 0, 0, Math.PI * 2); c.fill();
      c.save(); c.shadowColor = d.accent; c.shadowBlur = 10; c.fillStyle = col(d.accent);
      c.fillRect(h.x + 4, h.y - 2, 3.5, 2.5); c.fillRect(h.x + 9, h.y - 2, 3.5, 2.5); c.restore();
      break;
  }
  if (d.style !== 'hood') {
    c.fillStyle = '#fff'; c.fillRect(h.x + 5, h.y - 3, 6, 3);
    c.fillStyle = '#000'; c.fillRect(h.x + 8.5, h.y - 3, 2.5, 3);
    c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(h.x + 4, h.y - 6); c.lineTo(h.x + 12, h.y - 5); c.stroke();
  }
  if (f.state === 'dizzy') {
    for (let i = 0; i < 3; i++) {
      const a = tick * 0.08 + i * (Math.PI * 2 / 3);
      c.fillStyle = '#ffe95c';
      drawStar(c, h.x + Math.cos(a) * 20, h.y - 26 + Math.sin(a) * 5, 5);
    }
  }
}
function drawStar(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}

/* ---------- Efeitos ---------- */
function drawShadow(f) {
  if (!f.visible) return;
  const k = clamp(1 - (GROUND - f.y) / 300, 0.4, 1);
  const lying = f.state === 'knockdown' || (f.state === 'getup' && f.t < 8);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.beginPath();
  ctx.ellipse(lying ? f.x - f.facing * 70 : f.x, GROUND + 3, (lying ? 90 : 36) * k, 8 * k, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawProjectiles() {
  for (const p of game.projectiles) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(Math.sign(p.vx), 1);
    ctx.globalCompositeOperation = 'lighter';
    if (p.type === 'fire') {
      const r = p.r + Math.sin(p.t * 0.6) * 2;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.9);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#ffd040'); g.addColorStop(0.6, '#ff5a10'); g.addColorStop(1, 'rgba(255,40,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'ice') {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34);
      g.addColorStop(0, 'rgba(200,245,255,.7)'); g.addColorStop(1, 'rgba(80,180,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bdf3ff'; ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(0, -10); ctx.lineTo(-28, 0); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-20, 0); ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
      g.addColorStop(0, 'rgba(255,255,220,.9)'); g.addColorStop(1, 'rgba(255,230,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fffbd0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(14, 0);
      for (let x = 10; x > -60; x -= 10) ctx.lineTo(x, rand(-9, 9));
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const a = clamp(p.life / p.max, 0, 1);
    ctx.globalAlpha = a;
    switch (p.type) {
      case 'spark':
        ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2); ctx.stroke(); break;
      case 'dot': case 'drop':
        ctx.fillStyle = p.color; ctx.beginPath();
        if (p.type === 'drop' && !p.grav) ctx.ellipse(p.x, p.y, p.size * 1.8, p.size * 0.6, 0, 0, Math.PI * 2);
        else ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill(); break;
      case 'glow':
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over'; break;
      case 'ring':
        ctx.strokeStyle = p.color; ctx.lineWidth = 3 * a + 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - a) + 4, 0, Math.PI * 2); ctx.stroke(); break;
      case 'smoke':
        ctx.globalAlpha = a * 0.35; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (2 - a), 0, Math.PI * 2); ctx.fill(); break;
    }
  }
  ctx.globalAlpha = 1;
}

function drawBeam() {
  const t = game.phaseT, l = game.koLoser, w = game.koWinner;
  if (t < 40 || t > 112) return;
  const k = t < 50 ? (t - 40) / 10 : t > 102 ? (112 - t) / 10 : 1;
  const bw = (60 + Math.sin(t * 0.8) * 10) * k;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(l.x - bw, 0, l.x + bw, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, w.def.accent); g.addColorStop(0.5, '#ffffff');
  g.addColorStop(0.7, w.def.accent); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.globalAlpha = 0.85; ctx.fillRect(l.x - bw, 0, bw * 2, GROUND + 5);
  const rg = ctx.createRadialGradient(l.x, GROUND, 0, l.x, GROUND, 140 * k);
  rg.addColorStop(0, w.def.accent); rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(l.x, GROUND, 140 * k, 30 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------- Textos e HUD ---------- */
function bigText(text, x, y, size, style = 'gold', align = 'center', font = TITLE_FONT) {
  ctx.save();
  ctx.font = `${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  const g = ctx.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
  if (style === 'red') { g.addColorStop(0, '#ffd0b0'); g.addColorStop(0.45, '#ff3a1a'); g.addColorStop(1, '#6a0000'); }
  else { g.addColorStop(0, '#fff6c2'); g.addColorStop(0.5, '#ffb82e'); g.addColorStop(1, '#9a2a00'); }
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size / 9); ctx.strokeStyle = '#000';
  ctx.strokeText(text, x, y);
  ctx.shadowColor = style === 'red' ? 'rgba(255,0,0,.65)' : 'rgba(255,140,0,.55)'; ctx.shadowBlur = size / 4;
  ctx.fillStyle = g; ctx.fillText(text, x, y);
  ctx.restore();
}

function hudText(text, x, y, size, color = '#ffe9b0', align = 'center') {
  ctx.save(); ctx.font = `${size}px ${HUD_FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000'; ctx.fillText(text, x + 2, y + 2); ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.restore();
}

function drawBar(f, x, y, w, right) {
  const h = 22;
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = '#2a0606'; ctx.fillRect(x, y, w, h);
  const dw = w * f.dispHp / 100, hw = w * Math.max(0, f.hp) / 100;
  ctx.fillStyle = '#ffde59'; ctx.fillRect(right ? x + w - dw : x, y, dw, h);
  const low = f.hp < 30, g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, low ? '#ff8a6a' : '#8dff6a'); g.addColorStop(0.5, low ? '#e0200a' : '#1fb51f'); g.addColorStop(1, low ? '#7a0a00' : '#0c5a0c');
  ctx.fillStyle = g; ctx.fillRect(right ? x + w - hw : x, y, hw, h);
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y + 2, w, 4);
  ctx.strokeStyle = '#c99a3a'; ctx.lineWidth = 2; ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);

  // nome + rótulo
  ctx.font = `28px ${HUD_FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = right ? 'right' : 'left';
  const nx = right ? x + w : x;
  ctx.fillStyle = '#000'; ctx.fillText(f.def.name, nx + 2, y + h + 9);
  ctx.fillStyle = '#ffd36b'; ctx.fillText(f.def.name, nx, y + h + 7);
  const nw = ctx.measureText(f.def.name).width;
  ctx.font = `18px ${HUD_FONT}`;
  ctx.fillStyle = f.side === 0 ? '#ff6b5a' : '#6bb8ff';
  ctx.fillText(f.cpu ? 'CPU' : f.side === 0 ? 'P1' : 'P2', right ? nx - nw - 8 : nx + nw + 8, y + h + 14);
  // vitórias
  for (let i = 0; i < 2; i++) {
    const cx = right ? x + w - 12 - i * 26 : x + 12 + i * 26, cy = y + h + 54;
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = f.wins > i ? '#ffc23a' : 'rgba(0,0,0,.6)'; ctx.fill();
    ctx.strokeStyle = '#c99a3a'; ctx.lineWidth = 2; ctx.stroke();
    if (f.wins > i) { ctx.fillStyle = '#8a3a00'; drawStar(ctx, cx, cy, 5); }
  }
  ctx.restore();
}

function drawHUD() {
  const [a, b] = game.p;
  drawBar(a, 34, 22, 380, false);
  drawBar(b, W - 34 - 380, 22, 380, true);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.75)'; roundRect(ctx, W / 2 - 40, 12, 80, 60, 8); ctx.fill();
  ctx.strokeStyle = '#a3741c'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  hudText(String(game.timer).padStart(2, '0'), W / 2, 44, 52, game.timer <= 10 && game.timer % 2 === 0 ? '#ff4a3a' : '#ffe9b0');
  hudText('ROUND ' + game.round, W / 2, 86, 18, '#c9a46a');

  for (const f of game.p) {
    if (!f.comboShow) continue;
    const k = f.comboShow.t, s = 1 + Math.max(0, (8 - k) / 8) * 0.4;
    ctx.save(); ctx.globalAlpha = clamp((70 - k) / 15, 0, 1);
    const x = f.side === 0 ? 40 : W - 40;
    ctx.translate(x, 150); ctx.scale(s, s);
    bigText(`${f.comboShow.n} GOLPES!`, 0, 0, 40, 'gold', f.side === 0 ? 'left' : 'right');
    ctx.restore();
  }

  const blink = Math.floor(game.frame / 25) % 2 === 0;
  if (game.phase === 'finish' && !game.koWinner.cpu && blink)
    hudText('FATALIDADE:  ↓  →  + ESPECIAL   (perto do oponente)', W / 2, H - 30, 26, '#ff6a4a');
  if (game.phase === 'end' && game.phaseT > 130 && blink)
    hudText('ENTER — REVANCHE     ·     ESC — MENU', W / 2, H - 34, 30);
  const help = game.round === 1 && (game.phase === 'intro' || (game.phase === 'fight' && game.timer > 94));
  if (help) {
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, H - (game.vsCPU ? 34 : 58), W, 60); ctx.restore();
    hudText('P1:  A/D mover · W pular · S agachar · F soco · G chute · H especial · E defesa', W / 2, H - (game.vsCPU ? 17 : 41), 20, '#ffb3a8');
    if (!game.vsCPU) hudText('P2:  ←/→ mover · ↑ pular · ↓ agachar · K soco · L chute · Ç especial · I defesa', W / 2, H - 17, 20, '#a8d4ff');
  }
}

function drawAnnounce() {
  const a = game.announce; if (!a) return;
  const k = Math.min(1, a.t / 10), s = lerp(2.2, 1, ease(k));
  const fade = a.t > a.dur - 12 ? (a.dur - a.t) / 12 : 1;
  ctx.save(); ctx.globalAlpha = clamp(fade * k * 1.6, 0, 1);
  ctx.translate(W / 2, H / 2 - 50); ctx.scale(s, s);
  bigText(a.text, 0, 0, a.size, a.style);
  ctx.restore();
}

function drawVS() {
  const t = game.phaseT, [a, b] = game.p, k = ease(clamp(t / 35, 0, 1));
  ctx.drawImage(bg, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.5;
  ctx.fillStyle = a.def.color; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(540 * k, 0); ctx.lineTo(420 * k, H); ctx.lineTo(0, H); ctx.fill();
  ctx.fillStyle = b.def.color; ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 420 * k, 0); ctx.lineTo(W - 540 * k, H); ctx.lineTo(W, H); ctx.fill();
  ctx.restore();
  drawFighter(ctx, a, lerp(-200, 230, k), 510, 2.3, 1);
  drawFighter(ctx, b, lerp(W + 200, W - 230, k), 510, 2.3, -1);
  ctx.save(); ctx.globalAlpha = k;
  bigText(a.def.name, 230, 64, 60); hudText(a.def.title, 230, 108, 24, '#e8c9a0');
  bigText(b.def.name, W - 230, 64, 60); hudText(b.def.title, W - 230, 108, 24, '#e8c9a0');
  ctx.restore();
  if (t > 30) {
    const s = 1 + Math.max(0, (45 - t) / 15) * 1.5 + Math.sin(t * 0.15) * 0.04;
    ctx.save(); ctx.translate(W / 2, H / 2 + 10); ctx.scale(s, s); bigText('VS', 0, 0, 140, 'red'); ctx.restore();
  }
}

/* ---------- Render principal ---------- */
function render() {
  if (game.mode === 'fight' && game.phase === 'vs') { drawVS(); return; }

  ctx.save();
  if (game.mode === 'fight' && game.shake > 0.5) ctx.translate(rand(-1, 1) * game.shake, rand(-1, 1) * game.shake);
  ctx.drawImage(bg, 0, 0);
  drawStageFX();

  if (game.mode === 'fight') {
    const [a, b] = game.p;
    if (game.phase === 'fatality' || game.fatalDone) {
      const k = game.phase === 'fatality' ? clamp(game.phaseT / 40, 0, 1) : 1;
      ctx.fillStyle = `rgba(10,0,0,${0.65 * k})`; ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    drawShadow(a); drawShadow(b);
    const order = b.attacking() && !a.attacking() ? [a, b] : [b, a];
    order.forEach(f => drawFighter(ctx, f));
    drawProjectiles();
    if (game.phase === 'fatality') drawBeam();
    drawParticles();
  }
  ctx.restore();

  if (game.mode === 'fight') { drawHUD(); drawAnnounce(); }
  else {
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    if (game.mode === 'select') drawPortraits();
  }
}

/* =========================================================
   MENUS E SELEÇÃO
   ========================================================= */
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

const sel = { idx: [0, 1], done: [false, false], rolling: false, timer: null };
const cards = [];

function buildRoster() {
  const el = $('roster');
  ROSTER.forEach((d, i) => {
    const card = document.createElement('div');
    card.className = 'card';
    const spd = Math.round(((d.speed - 3.7) / 1.0) * 100), pow = Math.round(((d.power - 0.85) / 0.27) * 100);
    card.innerHTML = `
      <span class="tagp t1">P1</span><span class="tagp t2">P2</span>
      <canvas width="180" height="200"></canvas>
      <div class="cname">${d.name}</div>
      <div class="cdesc">${d.title}</div>
      <div class="cspec">✦ ${d.specialName}</div>
      <div class="stat"><span>VELOC.</span><i><b style="width:${clamp(spd, 10, 100)}%"></b></i></div>
      <div class="stat"><span>FORÇA</span><i><b style="width:${clamp(pow, 10, 100)}%"></b></i></div>`;
    const cv = card.querySelector('canvas');
    const fake = { def: d, side: i % 2, state: 'idle', t: i * 13, x: 0, y: GROUND, facing: 1, flash: 0, visible: true,
      move: null, crouchBlock: false, vx: 0, vy: 0, airHit: false };
    card.addEventListener('mouseenter', () => {
      const w = currentPicker(); if (w >= 0 && sel.idx[w] !== i) { sel.idx[w] = i; Sound.select(); updateSelectUI(); }
    });
    card.addEventListener('click', () => {
      Sound.init();
      const w = currentPicker(); if (w < 0) return;
      sel.idx[w] = i; confirmPick(w);
    });
    el.appendChild(card);
    cards.push({ el: card, ctx: cv.getContext('2d'), fake });
  });
}

function currentPicker() {
  if (!sel.done[0]) return 0;
  if (!game.vsCPU && !sel.done[1]) return 1;
  return -1;
}

function drawPortraits() {
  cards.forEach((c, i) => {
    const g = c.ctx, d = ROSTER[i], f = c.fake;
    const locked = (sel.done[0] && sel.idx[0] === i) || (sel.done[1] && sel.idx[1] === i);
    const want = locked ? 'victory' : 'idle';
    if (f.state !== want) { f.state = want; f.t = 0; }
    f.t++;
    const gr = g.createLinearGradient(0, 0, 0, 200);
    gr.addColorStop(0, shade(d.color, -0.55)); gr.addColorStop(1, '#0a0404');
    g.fillStyle = gr; g.fillRect(0, 0, 180, 200);
    g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.arc(90, 80, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.ellipse(90, 188, 40, 7, 0, 0, Math.PI * 2); g.fill();
    drawFighter(g, f, 90, 186, 1.02, 1);
  });
}

function updateSelectUI() {
  const showP2 = !game.vsCPU || sel.done[0] || sel.rolling;
  cards.forEach((c, i) => {
    c.el.classList.toggle('p1', sel.idx[0] === i);
    c.el.classList.toggle('p2', showP2 && sel.idx[1] === i);
    c.el.classList.toggle('lock1', sel.done[0] && sel.idx[0] === i);
    c.el.classList.toggle('lock2', sel.done[1] && sel.idx[1] === i);
    c.el.querySelector('.t2').textContent = game.vsCPU ? 'CPU' : 'P2';
  });
  $('p1pick').innerHTML = `<b class="c1">P1</b>${ROSTER[sel.idx[0]].name}${sel.done[0] ? ' ✔' : ''}`;
  $('p2pick').innerHTML = `<b class="c2">${game.vsCPU ? 'CPU' : 'P2'}</b>${showP2 ? ROSTER[sel.idx[1]].name : '???'}${sel.done[1] ? ' ✔' : ''}`;
  $('selectHint').textContent = game.vsCPU
    ? 'A/D ou ←/→ para escolher · F ou ENTER para confirmar · ESC para voltar'
    : 'P1: A/D + F   ·   P2: ←/→ + K   ·   ESC para voltar';
}

function openSelect(vsCPU) {
  game.vsCPU = vsCPU; game.mode = 'select';
  clearInterval(sel.timer);
  Object.assign(sel, { idx: [0, vsCPU ? 0 : 1], done: [false, false], rolling: false });
  show('select'); updateSelectUI();
}

function confirmPick(w) {
  if (sel.done[w]) return;
  sel.done[w] = true; Sound.confirm(); Sound.speak(ROSTER[sel.idx[w]].name.toLowerCase());
  if (w === 0 && game.vsCPU) {
    sel.rolling = true; let n = 0;
    sel.timer = setInterval(() => {
      sel.idx[1] = (sel.idx[1] + 1) % ROSTER.length; Sound.select(); n++;
      if (n > 10 + Math.floor(Math.random() * 6)) {
        clearInterval(sel.timer); sel.rolling = false; sel.done[1] = true; Sound.confirm(); checkReady();
      }
      updateSelectUI();
    }, 90);
  }
  updateSelectUI(); checkReady();
}

function checkReady() {
  if (sel.done[0] && sel.done[1]) setTimeout(() => {
    if (game.mode === 'select') startMatch([ROSTER[sel.idx[0]], ROSTER[sel.idx[1]]]);
  }, 750);
}

function goMenu() {
  clearInterval(sel.timer);
  game.mode = 'menu'; game.paused = false; game.p = [];
  if (window.speechSynthesis) speechSynthesis.cancel();
  show('menu');
}

function togglePause() {
  game.paused = !game.paused; pressed.clear();
  show(game.paused ? 'pause' : null);
}

function onKeyDown(code) {
  if (game.mode === 'menu') {
    if ($('controls').classList.contains('active')) { if (code === 'Escape') show('menu'); return; }
    if (code === 'Digit1' || code === 'Numpad1') openSelect(true);
    if (code === 'Digit2' || code === 'Numpad2') openSelect(false);
    return;
  }
  if (game.mode === 'select') {
    const n = ROSTER.length;
    const mv = (w, dl) => { if (!sel.done[w]) { sel.idx[w] = (sel.idx[w] + dl + n) % n; Sound.select(); updateSelectUI(); } };
    if (code === 'Escape') {
      if (sel.rolling) return;
      if (sel.done[1] && !game.vsCPU) { sel.done[1] = false; updateSelectUI(); }
      else if (sel.done[0]) { sel.done = [false, false]; updateSelectUI(); }
      else goMenu();
      return;
    }
    if (code === 'KeyA') mv(0, -1);
    if (code === 'KeyD') mv(0, 1);
    if (code === 'KeyF') confirmPick(0);
    if (game.vsCPU) {
      if (code === 'ArrowLeft') mv(0, -1);
      if (code === 'ArrowRight') mv(0, 1);
      if (code === 'Enter' || code === 'Space' || code === 'KeyK') confirmPick(0);
    } else {
      if (code === 'ArrowLeft') mv(1, -1);
      if (code === 'ArrowRight') mv(1, 1);
      if (code === 'KeyK' || code === 'Numpad1') confirmPick(1);
      if (code === 'Enter') { const w = currentPicker(); if (w >= 0) confirmPick(w); }
    }
    return;
  }
  if (game.mode === 'fight') {
    if (game.phase === 'end' && game.phaseT > 130) {
      if (code === 'Enter') { startMatch(game.p.map(f => ROSTER.find(r => r.id === f.def.id))); return; }
      if (code === 'Escape') { goMenu(); return; }
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (game.paused) togglePause();
      else if (game.phase !== 'vs' && game.phase !== 'end') togglePause();
    }
    if (game.paused && code === 'Enter') togglePause();
  }
}

/* ---------- Botões ---------- */
const DIFF = ['FÁCIL', 'NORMAL', 'DIFÍCIL'];
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { Sound.init(); openSelect(b.dataset.mode === 'cpu'); }));
$('btnControls').onclick = () => show('controls');
$('btnBack').onclick = () => show('menu');
$('btnDiff').onclick = () => { game.difficulty = (game.difficulty + 1) % 3; $('btnDiff').textContent = 'CPU: ' + DIFF[game.difficulty]; };
$('btnSound').onclick = () => {
  Sound.on = !Sound.on; $('btnSound').textContent = 'SOM: ' + (Sound.on ? 'LIGADO' : 'DESLIGADO');
  if (!Sound.on && window.speechSynthesis) speechSynthesis.cancel();
};
$('btnResume').onclick = () => togglePause();
$('btnQuit').onclick = () => goMenu();

/* ---------- Início ---------- */
buildBG();
buildRoster();
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { Sound.voice = null; };
requestAnimationFrame(loop);