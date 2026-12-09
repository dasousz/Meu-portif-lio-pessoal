const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const proximaCanvas = document.getElementById("next");
const pctx = proximaCanvas.getContext("2d");

const COLUNAS = 10;
const LINHAS = 20;
const TAM = canvas.width / COLUNAS; // 30px por bloco

// Cores vêm do style.css
const css = getComputedStyle(document.documentElement);
const cor = (nome) => css.getPropertyValue(nome).trim();
const COR = {
  grade: cor("--grade"),
  texto: cor("--texto"),
  fundo: cor("--fundo"),
  I: cor("--peca-i"),
  O: cor("--peca-o"),
  T: cor("--peca-t"),
  S: cor("--peca-s"),
  Z: cor("--peca-z"),
  J: cor("--peca-j"),
  L: cor("--peca-l"),
};

const FORMAS = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};

const PONTOS_LINHAS = [0, 100, 300, 500, 800];
const LINHAS_POR_NIVEL = 10;

let estado = "pronto"; // pronto | jogando | pausado | fim
let tabuleiro, peca, proxima, saco;
let pontos = 0, nivel = 1, linhas = 0, recorde = 0;
let acumulado = 0;

try {
  recorde = Number(localStorage.getItem("tetris-recorde")) || 0;
} catch (e) {
  recorde = 0;
}

const el = {
  pontos: document.getElementById("pontos"),
  nivel: document.getElementById("nivel"),
  linhas: document.getElementById("linhas"),
  recorde: document.getElementById("recorde"),
};

function criarTabuleiro() {
  return Array.from({ length: LINHAS }, () => Array(COLUNAS).fill(null));
}

// Sorteio em "sacos": as 7 peças saem todas antes de repetir
function sortearPeca() {
  if (!saco || saco.length === 0) {
    saco = Object.keys(FORMAS);
    for (let i = saco.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [saco[i], saco[j]] = [saco[j], saco[i]];
    }
  }
  return saco.pop();
}

function novaPeca(nome) {
  const forma = FORMAS[nome].map((l) => l.slice());
  return { nome, forma, x: Math.floor((COLUNAS - forma[0].length) / 2), y: 0 };
}

function colide(forma, x, y) {
  for (let r = 0; r < forma.length; r++) {
    for (let c = 0; c < forma[r].length; c++) {
      if (!forma[r][c]) continue;
      const nx = x + c;
      const ny = y + r;
      if (nx < 0 || nx >= COLUNAS || ny >= LINHAS) return true;
      if (ny >= 0 && tabuleiro[ny][nx]) return true;
    }
  }
  return false;
}

function atualizarPlacar() {
  el.pontos.textContent = pontos;
  el.nivel.textContent = nivel;
  el.linhas.textContent = linhas;
  el.recorde.textContent = recorde;
}

function iniciar() {
  tabuleiro = criarTabuleiro();
  saco = [];
  pontos = 0;
  nivel = 1;
  linhas = 0;
  acumulado = 0;
  proxima = sortearPeca();
  gerarPeca();
  estado = "jogando";
  atualizarPlacar();
}

function gerarPeca() {
  peca = novaPeca(proxima);
  proxima = sortearPeca();
  if (colide(peca.forma, peca.x, peca.y)) terminar();
}

function terminar() {
  estado = "fim";
  if (pontos > recorde) {
    recorde = pontos;
    try { localStorage.setItem("tetris-recorde", String(recorde)); } catch (e) {}
  }
  atualizarPlacar();
}

function intervaloQueda() {
  return Math.max(0.08, 0.8 - (nivel - 1) * 0.07);
}

function mover(dx, dy) {
  if (!colide(peca.forma, peca.x + dx, peca.y + dy)) {
    peca.x += dx;
    peca.y += dy;
    return true;
  }
  return false;
}

function girar(sentido) {
  const f = peca.forma;
  const girada = sentido > 0
    ? f[0].map((_, i) => f.map((linha) => linha[i]).reverse())
    : f[0].map((_, i) => f.map((linha) => linha[linha.length - 1 - i]));
  // Tenta deslocar para os lados se a peça girada bater na parede
  for (const dx of [0, -1, 1, -2, 2]) {
    if (!colide(girada, peca.x + dx, peca.y)) {
      peca.forma = girada;
      peca.x += dx;
      return;
    }
  }
}

function fixar() {
  peca.forma.forEach((linha, r) =>
    linha.forEach((v, c) => {
      if (v && peca.y + r >= 0) tabuleiro[peca.y + r][peca.x + c] = peca.nome;
    })
  );
  limparLinhas();
  gerarPeca();
}

function limparLinhas() {
  let removidas = 0;
  for (let r = LINHAS - 1; r >= 0; r--) {
    if (tabuleiro[r].every(Boolean)) {
      tabuleiro.splice(r, 1);
      tabuleiro.unshift(Array(COLUNAS).fill(null));
      removidas++;
      r++; // confere a mesma posição de novo
    }
  }
  if (removidas > 0) {
    pontos += PONTOS_LINHAS[removidas] * nivel;
    linhas += removidas;
    nivel = Math.floor(linhas / LINHAS_POR_NIVEL) + 1;
    atualizarPlacar();
  }
}

function descerUma(manual) {
  if (mover(0, 1)) {
    if (manual) pontos += 1;
  } else {
    fixar();
  }
  acumulado = 0;
  atualizarPlacar();
}

function soltar() {
  let celulas = 0;
  while (mover(0, 1)) celulas++;
  pontos += celulas * 2;
  fixar();
  acumulado = 0;
  atualizarPlacar();
}

function atualizar(dt) {
  acumulado += dt;
  if (acumulado >= intervaloQueda()) descerUma(false);
}

// Desenho
function desenharBloco(c, x, y, nome, alfa = 1) {
  const px = x * TAM;
  const py = y * TAM;
  c.globalAlpha = alfa;
  c.fillStyle = COR[nome];
  c.fillRect(px + 1, py + 1, TAM - 2, TAM - 2);
  c.fillStyle = "rgba(255, 255, 255, 0.28)";
  c.fillRect(px + 1, py + 1, TAM - 2, 4);
  c.fillRect(px + 1, py + 1, 4, TAM - 2);
  c.fillStyle = "rgba(0, 0, 0, 0.25)";
  c.fillRect(px + 1, py + TAM - 5, TAM - 2, 4);
  c.fillRect(px + TAM - 5, py + 1, 4, TAM - 2);
  c.globalAlpha = 1;
}

function desenharGrade() {
  ctx.strokeStyle = COR.grade;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < COLUNAS; c++) {
    ctx.moveTo(c * TAM + 0.5, 0);
    ctx.lineTo(c * TAM + 0.5, canvas.height);
  }
  for (let r = 1; r < LINHAS; r++) {
    ctx.moveTo(0, r * TAM + 0.5);
    ctx.lineTo(canvas.width, r * TAM + 0.5);
  }
  ctx.stroke();
}

function desenharProxima() {
  pctx.clearRect(0, 0, proximaCanvas.width, proximaCanvas.height);
  if (!proxima) return;
  const forma = FORMAS[proxima];
  const tam = 24;
  const largura = forma[0].length * tam;
  const altura = forma.length * tam;
  const ox = (proximaCanvas.width - largura) / 2;
  const oy = (proximaCanvas.height - altura) / 2;
  pctx.fillStyle = COR[proxima];
  forma.forEach((linha, r) =>
    linha.forEach((v, c) => {
      if (v) pctx.fillRect(ox + c * tam + 1, oy + r * tam + 1, tam - 2, tam - 2);
    })
  );
}

function texto(msg, y, tamanho) {
  ctx.fillStyle = COR.texto;
  ctx.font = `${tamanho}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText(msg, canvas.width / 2, y);
}

function desenhar() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  desenharGrade();

  if (tabuleiro) {
    tabuleiro.forEach((linha, r) =>
      linha.forEach((nome, c) => {
        if (nome) desenharBloco(ctx, c, r, nome);
      })
    );
  }

  if (peca && estado !== "fim") {
    // Sombra mostrando onde a peça vai cair
    let sombraY = peca.y;
    while (!colide(peca.forma, peca.x, sombraY + 1)) sombraY++;
    peca.forma.forEach((linha, r) =>
      linha.forEach((v, c) => {
        if (v) desenharBloco(ctx, peca.x + c, sombraY + r, peca.nome, 0.22);
      })
    );
    peca.forma.forEach((linha, r) =>
      linha.forEach((v, c) => {
        if (v && peca.y + r >= 0) desenharBloco(ctx, peca.x + c, peca.y + r, peca.nome);
      })
    );
  }

  desenharProxima();

  if (estado !== "jogando") {
    ctx.fillStyle = "rgba(21, 15, 34, 0.78)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (estado === "pronto") {
    texto("Tetris", 280, 48);
    texto("Pressione Enter", 322, 20);
    texto("ou toque aqui", 348, 20);
  } else if (estado === "pausado") {
    texto("Pausado", 290, 42);
    texto("Pressione P", 330, 20);
  } else if (estado === "fim") {
    texto("Fim de jogo", 270, 40);
    texto(`${pontos} pontos`, 312, 24);
    texto("Enter ou toque para recomeçar", 352, 17);
  }
}

// Ações (usadas pelo teclado e pelos botões de toque)
function executar(acao) {
  if (estado !== "jogando") return;
  if (acao === "esquerda") mover(-1, 0);
  else if (acao === "direita") mover(1, 0);
  else if (acao === "girar") girar(1);
  else if (acao === "girarContra") girar(-1);
  else if (acao === "descer") descerUma(true);
  else if (acao === "soltar") soltar();
}

function alternarPausa() {
  if (estado === "jogando") estado = "pausado";
  else if (estado === "pausado") estado = "jogando";
}

const TECLAS = {
  arrowleft: "esquerda",
  arrowright: "direita",
  arrowdown: "descer",
  arrowup: "girar",
  x: "girar",
  z: "girarContra",
  " ": "soltar",
};

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "enter" || (k === " " && (estado === "pronto" || estado === "fim"))) {
    e.preventDefault();
    if (estado === "pronto" || estado === "fim") iniciar();
    return;
  }
  if (k === "p") {
    if (!e.repeat) alternarPausa();
    return;
  }
  const acao = TECLAS[k];
  if (acao) {
    e.preventDefault();
    // Girar e soltar não repetem ao segurar a tecla
    if (e.repeat && (acao === "girar" || acao === "girarContra" || acao === "soltar")) return;
    executar(acao);
  }
});

canvas.addEventListener("pointerdown", () => {
  if (estado === "pronto" || estado === "fim") iniciar();
  else alternarPausa();
});

document.querySelectorAll(".botoes button").forEach((botao) => {
  botao.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (estado === "pronto" || estado === "fim") {
      iniciar();
      return;
    }
    executar(botao.dataset.acao);
  });
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && estado === "jogando") estado = "pausado";
});

// Laço principal
atualizarPlacar();
let ultimo = performance.now();
function laco(agora) {
  const dt = Math.min((agora - ultimo) / 1000, 0.1);
  ultimo = agora;
  if (estado === "jogando") atualizar(dt);
  desenhar();
  requestAnimationFrame(laco);
}
requestAnimationFrame(laco);