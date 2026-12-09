const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;

// Cores vêm do style.css
const css = getComputedStyle(document.documentElement);
const COR = {
  linhas: css.getPropertyValue("--linhas").trim(),
  raquete: css.getPropertyValue("--raquete").trim(),
  bola: css.getPropertyValue("--bola").trim(),
  texto: css.getPropertyValue("--texto").trim(),
};

// Configurações
const PONTOS_PARA_VENCER = 7;
const RAQUETE_L = 12;
const RAQUETE_A = 90;
const MARGEM = 28;
const RAIO = 8;
const VEL_RAQUETE = 480;
const VEL_CPU = 320;
const VEL_BOLA_INICIAL = 380;
const VEL_BOLA_MAX = 820;

const jogador = { x: MARGEM, y: H / 2 - RAQUETE_A / 2, pontos: 0 };
const cpu = { x: W - MARGEM - RAQUETE_L, y: H / 2 - RAQUETE_A / 2, pontos: 0 };
const bola = { x: W / 2, y: H / 2, vx: 0, vy: 0, vel: VEL_BOLA_INICIAL, espera: 0 };

let estado = "pronto"; // pronto | jogando | pausado | fim
const teclas = new Set();

function limitar(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function sacar(direcao) {
  bola.x = W / 2;
  bola.y = H / 2;
  bola.vel = VEL_BOLA_INICIAL;
  const angulo = (Math.random() - 0.5) * 0.8;
  bola.vx = direcao * bola.vel * Math.cos(angulo);
  bola.vy = bola.vel * Math.sin(angulo);
  bola.espera = 0.8;
}

function reiniciar() {
  jogador.pontos = 0;
  cpu.pontos = 0;
  jogador.y = cpu.y = H / 2 - RAQUETE_A / 2;
  sacar(Math.random() < 0.5 ? 1 : -1);
  estado = "jogando";
}

function rebater(raquete, direcao) {
  const relativo = (bola.y - (raquete.y + RAQUETE_A / 2)) / (RAQUETE_A / 2);
  const angulo = limitar(relativo, -1, 1) * (Math.PI / 3);
  bola.vel = Math.min(bola.vel * 1.05, VEL_BOLA_MAX);
  bola.vx = direcao * bola.vel * Math.cos(angulo);
  bola.vy = bola.vel * Math.sin(angulo);
}

function atualizar(dt) {
  // Jogador (teclado)
  let dir = 0;
  if (teclas.has("arrowup") || teclas.has("w")) dir -= 1;
  if (teclas.has("arrowdown") || teclas.has("s")) dir += 1;
  jogador.y = limitar(jogador.y + dir * VEL_RAQUETE * dt, 0, H - RAQUETE_A);

  // Computador
  const alvo = bola.vx > 0 ? bola.y - RAQUETE_A / 2 : H / 2 - RAQUETE_A / 2;
  const diff = alvo - cpu.y;
  if (Math.abs(diff) > 12) {
    cpu.y += Math.sign(diff) * Math.min(Math.abs(diff), VEL_CPU * dt);
  }
  cpu.y = limitar(cpu.y, 0, H - RAQUETE_A);

  // Bola
  if (bola.espera > 0) {
    bola.espera -= dt;
    return;
  }
  bola.x += bola.vx * dt;
  bola.y += bola.vy * dt;

  if (bola.y - RAIO < 0) { bola.y = RAIO; bola.vy = Math.abs(bola.vy); }
  if (bola.y + RAIO > H) { bola.y = H - RAIO; bola.vy = -Math.abs(bola.vy); }

  const dentroJ = bola.y > jogador.y - RAIO && bola.y < jogador.y + RAQUETE_A + RAIO;
  if (bola.vx < 0 && dentroJ && bola.x - RAIO <= jogador.x + RAQUETE_L && bola.x > jogador.x) {
    bola.x = jogador.x + RAQUETE_L + RAIO;
    rebater(jogador, 1);
  }

  const dentroC = bola.y > cpu.y - RAIO && bola.y < cpu.y + RAQUETE_A + RAIO;
  if (bola.vx > 0 && dentroC && bola.x + RAIO >= cpu.x && bola.x < cpu.x + RAQUETE_L) {
    bola.x = cpu.x - RAIO;
    rebater(cpu, -1);
  }

  // Pontos
  if (bola.x < -RAIO) {
    cpu.pontos++;
    pontuou(1);
  } else if (bola.x > W + RAIO) {
    jogador.pontos++;
    pontuou(-1);
  }
}

function pontuou(direcaoSaque) {
  if (jogador.pontos >= PONTOS_PARA_VENCER || cpu.pontos >= PONTOS_PARA_VENCER) {
    estado = "fim";
    bola.vx = bola.vy = 0;
    bola.x = W / 2;
    bola.y = H / 2;
  } else {
    // O saque vai em direção a quem levou o ponto
    sacar(direcaoSaque === 1 ? -1 : 1);
  }
}

function texto(msg, y, tamanho, cor = COR.texto) {
  ctx.fillStyle = cor;
  ctx.font = `${tamanho}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText(msg, W / 2, y);
}

function desenhar() {
  ctx.clearRect(0, 0, W, H);

  // Linha central
  ctx.strokeStyle = COR.linhas;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 14]);
  ctx.beginPath();
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Placar
  ctx.fillStyle = COR.linhas;
  ctx.font = "64px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(jogador.pontos, W / 2 - 80, 80);
  ctx.fillText(cpu.pontos, W / 2 + 80, 80);

  // Raquetes e bola
  ctx.fillStyle = COR.raquete;
  ctx.fillRect(jogador.x, jogador.y, RAQUETE_L, RAQUETE_A);
  ctx.fillRect(cpu.x, cpu.y, RAQUETE_L, RAQUETE_A);
  ctx.fillStyle = COR.bola;
  ctx.beginPath();
  ctx.arc(bola.x, bola.y, RAIO, 0, Math.PI * 2);
  ctx.fill();

  // Mensagens
  if (estado !== "jogando") {
    ctx.fillStyle = "rgba(15, 34, 48, 0.72)";
    ctx.fillRect(0, 0, W, H);
  }
  if (estado === "pronto") {
    texto("Pong", H / 2 - 10, 56);
    texto("Pressione espaço ou toque para começar", H / 2 + 36, 22);
  } else if (estado === "pausado") {
    texto("Pausado", H / 2 - 10, 48);
    texto("Pressione espaço para continuar", H / 2 + 34, 22);
  } else if (estado === "fim") {
    texto(jogador.pontos > cpu.pontos ? "Você venceu!" : "O computador venceu", H / 2 - 10, 48);
    texto("Pressione espaço ou toque para jogar de novo", H / 2 + 34, 22);
  }
}

function alternar() {
  if (estado === "pronto" || estado === "fim") reiniciar();
  else if (estado === "jogando") estado = "pausado";
  else if (estado === "pausado") estado = "jogando";
}

// Entrada
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === " " || k === "enter") {
    e.preventDefault();
    if (!e.repeat) alternar();
    return;
  }
  if (["arrowup", "arrowdown", "w", "s"].includes(k)) {
    e.preventDefault();
    teclas.add(k);
  }
});
window.addEventListener("keyup", (e) => teclas.delete(e.key.toLowerCase()));

canvas.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  const y = ((e.clientY - r.top) / r.height) * H;
  jogador.y = limitar(y - RAQUETE_A / 2, 0, H - RAQUETE_A);
});
canvas.addEventListener("pointerdown", (e) => {
  if (estado === "pronto" || estado === "fim") alternar();
});

// Pausa automática ao trocar de aba
document.addEventListener("visibilitychange", () => {
  if (document.hidden && estado === "jogando") estado = "pausado";
});

// Laço principal
let ultimo = performance.now();
function laco(agora) {
  const dt = Math.min((agora - ultimo) / 1000, 0.05);
  ultimo = agora;
  if (estado === "jogando") atualizar(dt);
  desenhar();
  requestAnimationFrame(laco);
}
requestAnimationFrame(laco);