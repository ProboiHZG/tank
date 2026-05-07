const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const livesEl = document.getElementById("lives");
const scoreEl = document.getElementById("score");
const waveEl = document.getElementById("wave");
const restartBtn = document.getElementById("restart");

const TILE = 32;
const COLS = canvas.width / TILE;
const ROWS = canvas.height / TILE;
const keys = new Set();

const LEVEL = [
  "##############################",
  "#............##............#.#",
  "#..BBBB..BB..##..BB..BBBB...#",
  "#..B..B..............B..B....#",
  "#............................#",
  "#....WW....SSSSSS....WW......#",
  "#....WW......##......WW......#",
  "#............##..............#",
  "#..BBBB..BB......BB..BBBB...#",
  "#............................#",
  "#......SS..BBBBBB..SS........#",
  "#............................#",
  "#..BBBB..BB......BB..BBBB...#",
  "#............WW..............#",
  "#............WW..............#",
  "#............................#",
  "#..B..B....BBBBBB....B..B...#",
  "#..BBBB......EE......BBBB...#",
  "#............EE..............#",
  "##############################",
];

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

let walls;
let player;
let enemies;
let bullets;
let sparks;
let spawns;
let score;
let lives;
let wave;
let spawnTimer;
let paused;
let ended;
let message;
let lastTime = performance.now();

function reset() {
  walls = [];
  bullets = [];
  sparks = [];
  enemies = [];
  spawns = [
    { x: TILE * 2 + 2, y: TILE + 2 },
    { x: TILE * 14 + 2, y: TILE + 2 },
    { x: TILE * 26 + 2, y: TILE + 2 },
  ];
  score = 0;
  lives = 3;
  wave = 1;
  spawnTimer = 0;
  paused = false;
  ended = false;
  message = "按方向键或 WASD 开始";

  for (let y = 0; y < LEVEL.length; y++) {
    for (let x = 0; x < LEVEL[y].length; x++) {
      const cell = LEVEL[y][x];
      if (cell !== "." && cell !== "E") {
        walls.push({
          x: x * TILE,
          y: y * TILE,
          w: TILE,
          h: TILE,
          type: cell,
          hp: cell === "B" ? 2 : 999,
        });
      }
    }
  }

  player = {
    x: TILE * 14,
    y: TILE * 17,
    w: 26,
    h: 26,
    dir: "up",
    speed: 150,
    cooldown: 0,
    invincible: 1.4,
  };

  updateHud();
}

function updateHud() {
  livesEl.textContent = `LIVES ${lives}`;
  scoreEl.textContent = `SCORE ${score}`;
  waveEl.textContent = `WAVE ${wave}`;
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function collidesWithWall(rect) {
  return walls.find((wall) => wall.type !== "S" && rectsOverlap(rect, wall));
}

function moveTank(tank, dt) {
  const dir = DIRS[tank.dir];
  const nextX = { ...tank, x: tank.x + dir.x * tank.speed * dt };
  if (!collidesWithWall(nextX) && insideArena(nextX)) tank.x = nextX.x;
  const nextY = { ...tank, y: tank.y + dir.y * tank.speed * dt };
  if (!collidesWithWall(nextY) && insideArena(nextY)) tank.y = nextY.y;
}

function insideArena(rect) {
  return rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= canvas.width && rect.y + rect.h <= canvas.height;
}

function shoot(owner) {
  if (owner.cooldown > 0) return;
  owner.cooldown = owner === player ? 0.34 : 0.8;
  const dir = DIRS[owner.dir];
  bullets.push({
    x: owner.x + owner.w / 2 - 4 + dir.x * 16,
    y: owner.y + owner.h / 2 - 4 + dir.y * 16,
    w: 8,
    h: 8,
    vx: dir.x * 330,
    vy: dir.y * 330,
    fromPlayer: owner === player,
  });
}

function damageWall(wall) {
  if (wall.type !== "B") return false;
  wall.hp -= 1;
  if (wall.hp <= 0) {
    walls = walls.filter((item) => item !== wall);
  }
  return true;
}

function respawnPlayer() {
  lives -= 1;
  player.x = TILE * 14;
  player.y = TILE * 17;
  player.dir = "up";
  player.invincible = 1.6;
  if (lives <= 0) {
    ended = true;
    message = "游戏结束";
  }
}

function spawnEnemy() {
  if (enemies.length >= 5) return;
  const spawn = spawns[Math.floor(Math.random() * spawns.length)];
  const rect = { x: spawn.x, y: spawn.y, w: 26, h: 26 };
  if (enemies.some((enemy) => rectsOverlap(rect, enemy))) return;
  enemies.push({
    ...rect,
    dir: "down",
    speed: 82 + wave * 6,
    cooldown: 1,
    turnTimer: 0.5,
    type: Math.random() < 0.2 + wave * 0.03 ? "fast" : "basic",
  });
}

function updatePlayer(dt) {
  player.cooldown = Math.max(0, player.cooldown - dt);
  player.invincible = Math.max(0, player.invincible - dt);

  if (keys.has("ArrowUp") || keys.has("KeyW")) player.dir = "up";
  else if (keys.has("ArrowDown") || keys.has("KeyS")) player.dir = "down";
  else if (keys.has("ArrowLeft") || keys.has("KeyA")) player.dir = "left";
  else if (keys.has("ArrowRight") || keys.has("KeyD")) player.dir = "right";
  else return;

  moveTank(player, dt);
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.turnTimer -= dt;
    if (enemy.turnTimer <= 0) {
      enemy.turnTimer = 0.45 + Math.random() * 0.9;
      enemy.dir = chooseEnemyDir(enemy);
    }

    const before = { x: enemy.x, y: enemy.y };
    moveTank(enemy, dt);
    if (before.x === enemy.x && before.y === enemy.y) {
      enemy.dir = randomDir();
      enemy.turnTimer = 0.2;
    }

    if (canSeePlayer(enemy) || Math.random() < 0.005 + wave * 0.002) shoot(enemy);
  }
}

function chooseEnemyDir(enemy) {
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  if (Math.random() < 0.58) {
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  }
  return randomDir();
}

function randomDir() {
  return ["up", "down", "left", "right"][Math.floor(Math.random() * 4)];
}

function canSeePlayer(enemy) {
  const alignedX = Math.abs(enemy.x - player.x) < 16;
  const alignedY = Math.abs(enemy.y - player.y) < 16;
  if (!alignedX && !alignedY) return false;
  const ray = {
    x: enemy.x + enemy.w / 2 - 2,
    y: enemy.y + enemy.h / 2 - 2,
    w: 4,
    h: 4,
  };
  const dir = alignedX ? (player.y > enemy.y ? DIRS.down : DIRS.up) : player.x > enemy.x ? DIRS.right : DIRS.left;
  for (let i = 0; i < 18; i++) {
    ray.x += dir.x * TILE;
    ray.y += dir.y * TILE;
    if (collidesWithWall(ray)) return false;
    if (rectsOverlap(ray, player)) return true;
  }
  return false;
}

function updateBullets(dt) {
  for (const bullet of bullets) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;

    const wall = collidesWithWall(bullet);
    if (wall) {
      bullet.dead = true;
      damageWall(wall);
      addSparks(bullet.x, bullet.y, "#ffd16e");
      continue;
    }

    if (!insideArena(bullet)) {
      bullet.dead = true;
      continue;
    }

    if (bullet.fromPlayer) {
      const enemy = enemies.find((target) => rectsOverlap(bullet, target));
      if (enemy) {
        bullet.dead = true;
        enemies = enemies.filter((target) => target !== enemy);
        score += enemy.type === "fast" ? 180 : 120;
        addSparks(enemy.x + 13, enemy.y + 13, "#8fd16a");
      }
    } else if (player.invincible <= 0 && rectsOverlap(bullet, player)) {
      bullet.dead = true;
      addSparks(player.x + 13, player.y + 13, "#ff6259");
      respawnPlayer();
    }
  }
  bullets = bullets.filter((bullet) => !bullet.dead);
}

function addSparks(x, y, color) {
  for (let i = 0; i < 12; i++) {
    sparks.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 120,
      vy: (Math.random() - 0.5) * 120,
      life: 0.25 + Math.random() * 0.2,
      color,
    });
  }
}

function updateSparks(dt) {
  for (const spark of sparks) {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.life -= dt;
  }
  sparks = sparks.filter((spark) => spark.life > 0);
}

function update(dt) {
  if (paused || ended) return;
  message = "";
  updatePlayer(dt);
  updateEnemies(dt);
  updateBullets(dt);
  updateSparks(dt);

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTimer = Math.max(0.45, 1.5 - wave * 0.08);
    spawnEnemy();
  }

  if (score >= wave * 900) {
    wave += 1;
    player.invincible = 1.2;
  }

  updateHud();
}

function draw() {
  ctx.fillStyle = "#252919";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawGrid();
  drawBase();
  for (const wall of walls) drawWall(wall);
  for (const bullet of bullets) drawBullet(bullet);
  for (const enemy of enemies) drawTank(enemy, enemy.type === "fast" ? "#d9b84f" : "#7fbf5b", "#263d28");
  if (player.invincible <= 0 || Math.floor(performance.now() / 110) % 2 === 0) {
    drawTank(player, "#5fb4d9", "#1d3545");
  }
  drawSparks();

  if (paused || ended || message) drawOverlay();
}

function drawGrid() {
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += TILE) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += TILE) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
}

function drawWall(wall) {
  if (wall.type === "B") {
    ctx.fillStyle = wall.hp === 2 ? "#9b6945" : "#7c4e37";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(wall.x + 3, wall.y + 14, wall.w - 6, 4);
    ctx.fillRect(wall.x + 14, wall.y + 3, 4, wall.h - 6);
  } else if (wall.type === "W") {
    ctx.fillStyle = "#557887";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = "#6d9bab";
    ctx.fillRect(wall.x + 4, wall.y + 4, wall.w - 8, 6);
  } else if (wall.type === "S") {
    ctx.fillStyle = "rgba(108, 135, 92, 0.45)";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
  } else {
    ctx.fillStyle = "#74746b";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = "#55554f";
    ctx.fillRect(wall.x + 4, wall.y + 4, wall.w - 8, wall.h - 8);
  }
}

function drawBase() {
  ctx.fillStyle = "#d8d0ae";
  ctx.fillRect(TILE * 14, TILE * 17, TILE * 2, TILE * 2);
  ctx.fillStyle = "#c65044";
  ctx.fillRect(TILE * 14 + 14, TILE * 17 + 14, TILE * 36 / 2, TILE * 36 / 2);
}

function drawTank(tank, body, dark) {
  const x = Math.round(tank.x);
  const y = Math.round(tank.y);
  ctx.fillStyle = dark;
  ctx.fillRect(x, y + 4, tank.w, tank.h - 8);
  ctx.fillStyle = body;
  ctx.fillRect(x + 5, y + 5, tank.w - 10, tank.h - 10);
  ctx.fillStyle = "#1a1a16";
  ctx.fillRect(x + 9, y + 9, tank.w - 18, tank.h - 18);
  ctx.fillStyle = body;

  if (tank.dir === "up") ctx.fillRect(x + 11, y - 8, 4, 17);
  if (tank.dir === "down") ctx.fillRect(x + 11, y + 17, 4, 17);
  if (tank.dir === "left") ctx.fillRect(x - 8, y + 11, 17, 4);
  if (tank.dir === "right") ctx.fillRect(x + 17, y + 11, 17, 4);
}

function drawBullet(bullet) {
  ctx.fillStyle = bullet.fromPlayer ? "#ffd16e" : "#ff6259";
  ctx.fillRect(Math.round(bullet.x), Math.round(bullet.y), bullet.w, bullet.h);
}

function drawSparks() {
  for (const spark of sparks) {
    ctx.fillStyle = spark.color;
    ctx.fillRect(Math.round(spark.x), Math.round(spark.y), 4, 4);
  }
}

function drawOverlay() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffd16e";
  ctx.textAlign = "center";
  ctx.font = "800 42px Consolas";
  ctx.fillText(ended ? "GAME OVER" : paused ? "PAUSED" : message, canvas.width / 2, canvas.height / 2 - 12);
  ctx.font = "700 18px Consolas";
  ctx.fillStyle = "#f6ecd3";
  ctx.fillText("空格射击 · P 暂停 · 重新开始按钮重置", canvas.width / 2, canvas.height / 2 + 26);
}

function loop(now) {
  const dt = Math.min(0.04, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

document.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.code === "Space" || event.code === "KeyJ") shoot(player);
  if (event.code === "KeyP") paused = !paused;
});

document.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

restartBtn.addEventListener("click", reset);

reset();
requestAnimationFrame(loop);
