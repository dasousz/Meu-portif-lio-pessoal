const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;

// Cores vêm do style.css
const css = getComputedStyle(document.documentElement);
const cor = (nome) => css.getPropertyValue(nome).trim();
const COR = {
  topo: cor("--ceu-topo"),
  base: cor("--ceu-base"),
  nuvem: cor("--nuvem"),
  aviao: cor("--aviao"),
  asa: cor("--asa"),
  inimigo: cor("--inimigo"),
  inimigoEscuro: cor("--inimigo-escuro"),
  tiro: cor("--tiro"),
  texto: cor("--texto"),
};

// Configurações
const VEL_JOGADOR = 360;
const VEL_TIRO = 720;
const INTERVALO_TIRO = 0.22;
const VIDAS_INICIAIS = 3;
const ABATES_POR_NIVEL = 10;

const TIPOS = {
  cacador: { w: 48, h: 24, vida: 1, pontos: 10 },
  zigue: { w: 48, h: 24, vida: 1, pontos: 20 },
  pesado: { w: 68, h: 34, vida: 3, pontos: 50 },
};

let estado = "pronto"; // pronto | jogando | pausado | fim
let jogador, tiros, inimigos, particulas;
let pontos, vidas, nivel, abates, recorde;
let tempoTiro, tempoSpawn, relogio;
let atirando = false;
const teclas = new Set();

try {
  recorde = Number(localStorage.getItem("aviao-recorde")) || 0;
} catch (e) {
  recorde = 0;
}

// Nuvens de fundo (paralaxe)
const nuvens = Array.from({ length: 7 }, () => ({
  x: Math.random() * W,
  y: 40 + Math.random() * (H - 140),
  w: 70 + Math.random() * 110,
  vel: 20 + Math.random() * 40,
}));

function limitar(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function colide(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function novoJogo() {
  jogador = { x: 80, y: H / 2 - 14, w: 56, h: 28, invencivel: 0 };
  tiros = [];
  inimigos = [];
  particulas = [];
  pontos = 0;
  vidas = VIDAS_INICIAIS;
  nivel = 1;
  abates = 0;
  tempoTiro = 0;
  tempoSpawn = 1;
  relogio = 0;
  estado = "jogando";
}

function gerarInimigo() {
  const sorteio = Math.random();
  let tipo = "cacador";
  if (nivel >= 2 && sorteio > 0.85) tipo = "pesado";
  else if (sorteio > 0.6) tipo = "zigue";

  const t = TIPOS[tipo];
  const y = 30 + Math.random() * (H - 60 - t.h);
  inimigos.push({
    tipo,
    x: W + 20,
    y,
    baseY: y,
    w: t.w,
    h: t.h,
    vida: t.vida,
    vel: (tipo === "pesado" ? 120 : 170) + nivel * 14 + Math.random() * 60,
    fase: Math.random() * Math.PI * 2,
    flash: 0,
  });
}

function explodir(x, y, quantidade, cores) {
  for (let i = 0; i < quantidade; i++) {
    const ang = Math.random() * Math.PI * 2;
    const vel = 60 + Math.random() * 220;
    particulas.push({
      x, y,
      vx: Math.cos(ang) * vel,
      vy: Math.sin(ang) * vel,
      vida: 0.4 + Math.random() * 0.4,
      total: 0.8,
      r: 2 + Math.random() * 3,
      cor: cores[Math.floor(Math.random() * cores.length)],
    });
  }
}

function perderVida() {
  vidas--;
  explodir(jogador.x + jogador.w / 2, jogador.y + jogador.h / 2, 28, [COR.aviao, COR.tiro, COR.inimigo]);
  jogador.invencivel = 1.6;
  if (vidas <= 0) {
    estado = "fim";
    if (pontos > recorde) {
      recorde = pontos;
      try { localStorage.setItem("aviao-recorde", String(recorde)); } catch (e) {}
    }
  }
}

function atualizar(dt) {
  relogio += dt;

  // Jogador: só sobe e desce
  let dir = 0;
  if (teclas.has("arrowup") || teclas.has("w")) dir -= 1;
  if (teclas.has("arrowdown") || teclas.has("s")) dir += 1;
  jogador.y = limitar(jogador.y + dir * VEL_JOGADOR * dt, 0, H - jogador.h);
  if (jogador.invencivel > 0) jogador.invencivel -= dt;

  // Tiros do jogador
  tempoTiro -= dt;
  if ((teclas.has(" ") || atirando) && tempoTiro <= 0) {
    tiros.push({ x: jogador.x + jogador.w - 4, y: jogador.y + jogador.h / 2 - 2, w: 16, h: 4 });
    tempoTiro = INTERVALO_TIRO;
  }
  tiros.forEach((t) => (t.x += VEL_TIRO * dt));
  tiros = tiros.filter((t) => t.x < W + 20);

  // Surgimento de inimigos
  tempoSpawn -= dt;
  if (tempoSpawn <= 0) {
    gerarInimigo();
    tempoSpawn = Math.max(0.4, 1.4 - nivel * 0.1) * (0.7 + Math.random() * 0.6);
  }

  // Inimigos
  for (const e of inimigos) {
    e.x -= e.vel * dt;
    if (e.tipo === "zigue") {
      e.y = limitar(e.baseY + Math.sin(relogio * 3 + e.fase) * 70, 0, H - e.h);
    }
    if (e.flash > 0) e.flash -= dt;

    // Tiro acerta inimigo
    for (const t of tiros) {
      if (!t.usado && colide(t, e)) {
        t.usado = true;
        e.vida--;
        e.flash = 0.08;
        if (e.vida <= 0) {
          e.morto = true;
          pontos += TIPOS[e.tipo].pontos;
          abates++;
          explodir(e.x + e.w / 2, e.y + e.h / 2, 18, [COR.tiro, COR.inimigo, COR.nuvem]);
          if (abates % ABATES_POR_NIVEL === 0) nivel++;
        }
        break;
      }
    }

    // Inimigo bate no jogador
    if (!e.morto && jogador.invencivel <= 0 && colide(jogador, e)) {
      e.morto = true;
      explodir(e.x + e.w / 2, e.y + e.h / 2, 14, [COR.inimigo, COR.tiro]);
      perderVida();
    }
  }
  tiros = tiros.filter((t) => !t.usado);
  inimigos = inimigos.filter((e) => !e.morto && e.x + e.w > -20);

  // Partículas
  particulas.forEach((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vida -= dt;
  });
  particulas = particulas.filter((p) => p.vida > 0);
}

// Desenho
function desenharAviao(x, y, w, h, corCorpo, corAsa, virado) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (virado) ctx.scale(-1, 1);

  // Cauda
  ctx.fillStyle = corAsa;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, -h / 6);
  ctx.lineTo(-w / 2, -h / 2);
  ctx.lineTo(-w / 4, -h / 6);
  ctx.closePath();
  ctx.fill();

  // Corpo
  ctx.fillStyle = corCorpo;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 6, -h / 4);
  ctx.lineTo(-w / 2, -h / 6);
  ctx.lineTo(-w / 2, h / 6);
  ctx.lineTo(w / 6, h / 4);
  ctx.closePath();
  ctx.fill();

  // Asa
  ctx.fillStyle = corAsa;
  ctx.beginPath();
  ctx.moveTo(w / 8, h / 8);
  ctx.lineTo(-w / 5, h / 2);
  ctx.lineTo(-w / 3, h / 2);
  ctx.lineTo(-w / 6, h / 8);
  ctx.closePath();
  ctx.fill();

  // Cabine
  ctx.fillStyle = "rgba(20, 20, 43, 0.55)";
  ctx.beginPath();
  ctx.ellipse(w / 6, -h / 12, w / 10, h / 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function desenharFundo() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, COR.topo);
  g.addColorStop(1, COR.base);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = COR.nuvem;
  ctx.globalAlpha = 0.35;
  for (const n of nuvens) {
    ctx.beginPath();
    ctx.ellipse(n.x, n.y, n.w / 2, n.w / 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function moverNuvens(dt) {
  for (const n of nuvens) {
    n.x -= n.vel * dt;
    if (n.x + n.w < 0) {
      n.x = W + n.w;
      n.y = 40 + Math.random() * (H - 140);
    }
  }
}

function texto(msg, x, y, tamanho, alinhamento = "center", cortexto = COR.texto) {
  ctx.fillStyle = cortexto;
  ctx.font = `${tamanho}px Georgia, serif`;
  ctx.textAlign = alinhamento;
  ctx.fillText(msg, x, y);
}

function desenhar() {
  desenharFundo();
  if (!jogador) novoJogoVazio();

  // Tiros
  ctx.fillStyle = COR.tiro;
  tiros.forEach((t) => ctx.fillRect(t.x, t.y, t.w, t.h));

  // Inimigos
  for (const e of inimigos) {
    const corpo = e.flash > 0 ? "#ffffff" : e.tipo === "pesado" ? COR.inimigoEscuro : COR.inimigo;
    desenharAviao(e.x, e.y, e.w, e.h, corpo, COR.inimigoEscuro, true);
  }

  // Jogador (pisca quando invencível)
  const visivel = jogador.invencivel <= 0 || Math.floor(jogador.invencivel * 10) % 2 === 0;
  if (visivel && vidas > 0) desenharAviao(jogador.x, jogador.y, jogador.w, jogador.h, COR.aviao, COR.asa, false);

  // Partículas
  for (const p of particulas) {
    ctx.globalAlpha = Math.max(0, p.vida / p.total);
    ctx.fillStyle = p.cor;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Painel
  texto(`Pontos ${pontos}`, 16, 30, 22, "left");
  texto(`Nível ${nivel}`, W / 2, 30, 22, "center");
  texto(`Recorde ${recorde}`, W - 16, 30, 22, "right");
  for (let i = 0; i < vidas; i++) {
    desenharAviao(16 + i * 34, 42, 26, 13, COR.aviao, COR.asa, false);
  }

  // Mensagens
  if (estado !== "jogando") {
    ctx.fillStyle = "rgba(20, 20, 43, 0.7)";
    ctx.fillRect(0, 0, W, H);
  }
  if (estado === "pronto") {
    texto("Caça no Entardecer", W / 2, H / 2 - 20, 54);
    texto("Pressione Espaço ou toque para decolar", W / 2, H / 2 + 28, 22);
  } else if (estado === "pausado") {
    texto("Pausado", W / 2, H / 2 - 10, 48);
    texto("Pressione P para continuar", W / 2, H / 2 + 32, 22);
  } else if (estado === "fim") {
    texto("Avião abatido", W / 2, H / 2 - 40, 50);
    texto(`Você fez ${pontos} pontos${pontos >= recorde && pontos > 0 ? " — novo recorde!" : ""}`, W / 2, H / 2, 24);
    texto("Pressione Espaço ou toque para tentar de novo", W / 2, H / 2 + 44, 22);
  }
}

// Estado inicial só para desenhar a tela de abertura
function novoJogoVazio() {
  jogador = { x: 80, y: H / 2 - 14, w: 56, h: 28, invencivel: 0 };
  tiros = [];
  inimigos = [];
  particulas = [];
  pontos = 0;
  vidas = VIDAS_INICIAIS;
  nivel = 1;
}

// Entrada
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === " ") {
    e.preventDefault();
    if (estado === "pronto" || estado === "fim") novoJogo();
    teclas.add(" ");
    return;
  }
  if (k === "p" && !e.repeat) {
    if (estado === "jogando") estado = "pausado";
    else if (estado === "pausado") estado = "jogando";
    return;
  }
  if (["arrowup", "arrowdown", "w", "s"].includes(k)) {
    e.preventDefault();
    teclas.add(k);
  }
});
window.addEventListener("keyup", (e) => teclas.delete(e.key.toLowerCase()));

function moverComPonteiro(e) {
  if (estado !== "jogando") return;
  const r = canvas.getBoundingClientRect();
  const y = ((e.clientY - r.top) / r.height) * H;
  jogador.y = limitar(y - jogador.h / 2, 0, H - jogador.h);
}
canvas.addEventListener("pointermove", moverComPonteiro);
canvas.addEventListener("pointerdown", (e) => {
  if (estado === "pronto" || estado === "fim") {
    novoJogo();
    return;
  }
  if (estado === "pausado") {
    estado = "jogando";
    return;
  }
  atirando = true;
  moverComPonteiro(e);
});
window.addEventListener("pointerup", () => (atirando = false));

document.addEventListener("visibilitychange", () => {
  if (document.hidden && estado === "jogando") estado = "pausado";
});

// Laço principal
let ultimo = performance.now();
function laco(agora) {
  const dt = Math.min((agora - ultimo) / 1000, 0.05);
  ultimo = agora;
  moverNuvens(dt);
  if (estado === "jogando") atualizar(dt);
  desenhar();
  requestAnimationFrame(laco);
}
requestAnimationFrame(laco);