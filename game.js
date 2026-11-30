// --- QR-KÓD ABLAK ---
const qrModal = document.getElementById('qrModal');
const qrImage = document.getElementById('qrImage');
const qrUrlText = document.getElementById('qrUrlText');

document.getElementById('qrOpenBtn').addEventListener('click', () => {
  const currentUrl = window.location.href;
  qrUrlText.textContent = currentUrl;
  qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(currentUrl)}`;
  qrModal.style.display = 'flex';
});

document.getElementById('qrCloseBtn').addEventListener('click', () => {
  qrModal.style.display = 'none';
});

qrModal.addEventListener('click', (e) => {
  if (e.target === qrModal) qrModal.style.display = 'none';
});

// --- MENÜ ÉPÍTÉSE ---
const colorGrid = document.getElementById('colorGrid');
const decalGrid = document.getElementById('decalGrid');
const upgradeGrid = document.getElementById('upgradeGrid');
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas.getContext('2d');

let gameRunning = false;

function renderPreview() {
  previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  drawCar(previewCtx, 52, 66, 54, 96, selectedColor, true, 0.85, selectedDecal);
}

function renderDecalButtons() {
  decalGrid.innerHTML = '';
  CAR_DECALS.forEach(dec => {
    const btn = document.createElement('button');
    btn.className = 'decal-btn' + (selectedDecal === dec.id ? ' selected' : '');

    const miniCanvas = document.createElement('canvas');
    miniCanvas.width = 48;
    miniCanvas.height = 54;
    const mCtx = miniCanvas.getContext('2d');
    drawCar(mCtx, 24, 27, 24, 42, selectedColor, false, 0, dec.id);

    const label = document.createElement('span');
    label.textContent = dec.name;

    btn.appendChild(miniCanvas);
    btn.appendChild(label);

    btn.addEventListener('click', () => {
      selectedDecal = dec.id;
      renderDecalButtons();
      renderPreview();
      playHorn();
    });

    decalGrid.appendChild(btn);
  });
}

function renderUpgrades() {
  upgradeGrid.innerHTML = '';
  UPGRADES.forEach(upg => {
    const active = isUpgradeActive(upg.id);
    const remSec = getRemainingSeconds(upg.id);
    const canAfford = saveData.stars >= upg.cost;

    const btn = document.createElement('button');
    btn.className = 'upgrade-btn' + (active ? ' active' : (!canAfford ? ' locked' : ''));

    btn.innerHTML = `
      <span class="upgrade-icon">${upg.icon}</span>
      <span class="upgrade-label">${upg.label}</span>
      <span class="upgrade-cost">${active ? '⏱ ' + formatTime(remSec) : '⭐ ' + upg.cost}</span>
    `;

    btn.addEventListener('click', () => {
      initAudio();
      if (!active && canAfford) {
        saveData.stars -= upg.cost;
        saveData.expiresAt[upg.id] = Date.now() + DURATION_MS;
        persistSave();
        playStarSound();
        renderUpgrades();
        renderPreview();
      } else if (active) {
        playHorn();
      }
    });

    upgradeGrid.appendChild(btn);
  });
}

CAR_COLORS.forEach((col, index) => {
  const btn = document.createElement('button');
  btn.className = 'color-btn' + (index === 0 ? ' selected' : '');
  btn.style.backgroundColor = col.body;
  btn.addEventListener('click', () => {
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    selectedColor = col;
    renderDecalButtons();
    renderPreview();
    playHorn();
  });
  colorGrid.appendChild(btn);
});

persistSave();
renderDecalButtons();
renderUpgrades();

setInterval(() => {
  if (!gameRunning) {
    renderUpgrades();
  } else {
    updateActiveTimersHUD();
  }
}, 1000);

setInterval(() => {
  if (!gameRunning) {
    frameTick++;
    renderPreview();
  }
}, 50);

// --- JÁTÉK MOTOR ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const menuScreen = document.getElementById('menuScreen');
const hud = document.getElementById('hud');
const sirenToggleBtn = document.getElementById('sirenToggleBtn');
const activeTimersBar = document.getElementById('activeTimersBar');
const heartsDisplay = document.getElementById('heartsDisplay');
const gasPedalBtn = document.getElementById('gasPedalBtn');

function updateActiveTimersHUD() {
  activeTimersBar.innerHTML = '';
  UPGRADES.forEach(upg => {
    const rem = getRemainingSeconds(upg.id);
    if (rem > 0) {
      const pill = document.createElement('div');
      pill.className = 'timer-pill';
      pill.textContent = `${upg.icon} ${formatTime(rem)}`;
      activeTimersBar.appendChild(pill);
    }
  });
}

let width = window.innerWidth;
let height = window.innerHeight;
const LANE_COUNT = 4;

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = width;
  canvas.height = height;
}
window.addEventListener('resize', resize);
resize();

const player = {
  lane: 1,
  x: 0,
  y: 0,
  targetX: 0,
  speed: 0,
  width: 54,
  height: 98,
  tilt: 0,
  lives: 3,
  invulnerableTimer: 0
};

let isGasPressed = false;
let distanceDriven = 0;
let roadOffset = 0;
let traffic = [];
let starsOnRoad = [];
let particles = [];
let rainbowTrail = [];
let trees = [];
let spawnDistCounter = 0;
let starDistCounter = 0;

function updateHeartsHUD() {
  const full = '❤️'.repeat(Math.max(0, player.lives));
  const empty = '🖤'.repeat(Math.max(0, 3 - player.lives));
  heartsDisplay.textContent = full + empty;
}

function getRoadGeometry() {
  const roadWidth = Math.min(width * 0.88, 460);
  const roadLeft = (width - roadWidth) / 2;
  const laneWidth = roadWidth / LANE_COUNT;
  return { roadWidth, roadLeft, laneWidth };
}

function getLaneCenterX(laneIndex) {
  const { roadLeft, laneWidth } = getRoadGeometry();
  return roadLeft + laneWidth * (laneIndex + 0.5);
}

function resetRun() {
  const { laneWidth } = getRoadGeometry();
  player.width = Math.min(laneWidth * 0.62, 56);
  player.height = player.width * 1.78;
  player.lane = 1;
  player.x = getLaneCenterX(player.lane);
  player.targetX = player.x;
  player.y = height * 0.68; // Kicsit feljebb, hogy alul kényelmesen elférjenek a gombok
  player.speed = 0;
  player.tilt = 0;
  player.lives = 3;
  player.invulnerableTimer = 0;

  distanceDriven = 0;
  traffic = [];
  starsOnRoad = [];
  particles = [];
  rainbowTrail = [];
  trees = [];
  spawnDistCounter = 0;
  starDistCounter = 0;

  for (let i = 0; i < 14; i++) {
    trees.push({
      side: i % 2 === 0 ? 'left' : 'right',
      y: Math.random() * height,
      size: 20 + Math.random() * 14
    });
  }
  updateHeartsHUD();
  updateActiveTimersHUD();
}

// --- KÉZI VEZÉRLÉS (GÁZPEDÁL + BALRA/JOBBRA GOMBOK + BILLENTYŰZET) ---
function setGas(pressed) {
  if (!gameRunning) return;
  initAudio();
  isGasPressed = pressed;
  gasPedalBtn.classList.toggle('pressed', pressed);
}

gasPedalBtn.addEventListener('touchstart', (e) => { e.preventDefault(); setGas(true); }, { passive: false });
gasPedalBtn.addEventListener('touchend', (e) => { e.preventDefault(); setGas(false); });
gasPedalBtn.addEventListener('touchcancel', () => setGas(false));
gasPedalBtn.addEventListener('mousedown', () => setGas(true));
window.addEventListener('mouseup', () => { if (isGasPressed) setGas(false); });

function steerLeft() {
  if (!gameRunning) return;
  initAudio();
  if (player.lane > 0) {
    player.lane -= 1;
  }
}

function steerRight() {
  if (!gameRunning) return;
  initAudio();
  if (player.lane < LANE_COUNT - 1) {
    player.lane += 1;
  }
}

document.getElementById('leftBtn').addEventListener('touchstart', (e) => { e.preventDefault(); steerLeft(); }, { passive: false });
document.getElementById('leftBtn').addEventListener('mousedown', steerLeft);

document.getElementById('rightBtn').addEventListener('touchstart', (e) => { e.preventDefault(); steerRight(); }, { passive: false });
document.getElementById('rightBtn').addEventListener('mousedown', steerRight);

// Billentyűzet támogatás asztali teszthez
window.addEventListener('keydown', (e) => {
  if (!gameRunning) return;
  if (e.key === 'ArrowLeft' || e.key === 'a') steerLeft();
  if (e.key === 'ArrowRight' || e.key === 'd') steerRight();
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ') setGas(true);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ') setGas(false);
});

// Menü és HUD gombok
document.getElementById('startBtn').addEventListener('click', () => {
  initAudio();
  playHorn();
  resetRun();
  menuScreen.style.display = 'none';
  hud.style.display = 'block';
  gameRunning = true;
  isGasPressed = false;
  gasPedalBtn.classList.remove('pressed');
});

document.getElementById('backBtn').addEventListener('click', () => {
  gameRunning = false;
  isGasPressed = false;
  gasPedalBtn.classList.remove('pressed');
  sirenSwitchOn = false;
  sirenToggleBtn.classList.remove('on');
  updateSounds(false, 0);
  hud.style.display = 'none';
  menuScreen.style.display = 'flex';
  renderUpgrades();
  renderPreview();
});

sirenToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  initAudio();
  sirenSwitchOn = !sirenSwitchOn;
  sirenToggleBtn.classList.toggle('on', sirenSwitchOn);
});

document.getElementById('hornBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  playHorn();
});

// --- RITKÁBB, BARÁTSÁGOS FORGALOM GENERÁLÁSA ---
function spawnTrafficCar() {
  const { laneWidth } = getRoadGeometry();
  const carW = Math.min(laneWidth * 0.6, 54);
  const carH = carW * 1.78;
  // Nagy függőleges távolság, hogy bőven legyen hely sávot váltani
  const minVerticalGap = carH * 4.5;

  const blockedLanes = new Set();
  for (const c of traffic) {
    if (c.y < minVerticalGap) {
      blockedLanes.add(c.lane);
    }
  }

  // Egyszerre max 2 sávban lehet autó egy magasságban, így mindig van 2 szabad sáv
  if (blockedLanes.size >= 2) return;

  const availableLanes = [];
  for (let i = 0; i < LANE_COUNT; i++) {
    if (!blockedLanes.has(i)) availableLanes.push(i);
  }

  const lane = availableLanes[Math.floor(Math.random() * availableLanes.length)];
  const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];

  traffic.push({
    lane,
    x: getLaneCenterX(lane),
    y: -carH * 1.3,
    width: carW,
    height: carH,
    baseSpeed: 3.2 + Math.random() * 1.4,
    speed: 3.8,
    color
  });
}

function spawnStar() {
  const lane = Math.floor(Math.random() * LANE_COUNT);
  for (const c of traffic) {
    if (c.lane === lane && Math.abs(c.y - (-60)) < c.height * 2.2) {
      return;
    }
  }
  starsOnRoad.push({
    lane,
    x: getLaneCenterX(lane),
    y: -60,
    radius: 17
  });
}

// --- FŐ JÁTÉKCIKLUS ---
function update() {
  if (!gameRunning) return;
  frameTick++;

  if (player.invulnerableTimer > 0) {
    player.invulnerableTimer--;
  }

  // Lassú indulás, és a megtett távolsággal fokozatosan emelkedő, de kontrollált végsebesség
  const progressionBonus = Math.min(4.2, distanceDriven / 6000);
  const turboBonus = isUpgradeActive('turbo') ? 1.8 : 0;
  const currentMaxSpeed = 6.2 + progressionBonus + turboBonus;

  if (isGasPressed) {
    // Lassú, fokozatos gyorsítás
    player.speed += (currentMaxSpeed - player.speed) * 0.032;
  } else {
    player.speed *= 0.93;
    if (player.speed < 0.05) player.speed = 0;
  }

  distanceDriven += player.speed;
  const speedRatio = player.speed / 12.2;
  updateSounds(gameRunning, speedRatio);

  roadOffset = (roadOffset + player.speed) % 80;

  for (const tree of trees) {
    tree.y += player.speed * 0.95;
    if (tree.y > height + 40) tree.y = -40;
  }

  // Kézi sávváltás simított mozgással
  player.targetX = getLaneCenterX(player.lane);
  const dx = player.targetX - player.x;
  player.x += dx * 0.18;
  player.tilt = Math.max(-0.22, Math.min(0.22, dx * 0.005));

  // Szivárvány csík
  if (isUpgradeActive('rainbow') && player.speed > 1.2) {
    rainbowTrail.push({
      x: player.x,
      y: player.y + player.height * 0.45,
      w: player.width * 0.65,
      alpha: 0.85
    });
  }
  for (let i = rainbowTrail.length - 1; i >= 0; i--) {
    const r = rainbowTrail[i];
    r.y += player.speed;
    r.alpha -= 0.025;
    if (r.alpha <= 0 || r.y > height + 50) rainbowTrail.splice(i, 1);
  }

  // Kipufogó füst
  if (player.speed > 1.5 && Math.random() < 0.4) {
    particles.push({
      x: player.x + (Math.random() - 0.5) * 14,
      y: player.y + player.height * 0.5,
      size: 5 + Math.random() * 5,
      alpha: 0.5
    });
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.y += player.speed * 0.4 + 1.5;
    p.size += 0.35;
    p.alpha -= 0.025;
    if (p.alpha <= 0) particles.splice(i, 1);
  }

  // Ritkább forgalom generálása (nagyobb távolságonként)
  if (player.speed > 0.8) {
    spawnDistCounter += player.speed;
    if (spawnDistCounter > 390) {
      spawnTrafficCar();
      spawnDistCounter = 0;
    }

    starDistCounter += player.speed;
    if (starDistCounter > 340) {
      spawnStar();
      starDistCounter = 0;
    }
  }

  // Forgalom mozgatása és ütközés ellenőrzése
  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    let desiredSpeed = car.baseSpeed;

    for (let j = 0; j < traffic.length; j++) {
      if (i === j) continue;
      const other = traffic[j];
      if (other.lane === car.lane && other.y < car.y) {
        const gap = car.y - other.y;
        if (gap < car.height * 1.8) {
          desiredSpeed = Math.min(desiredSpeed, other.speed * 0.85);
        }
      }
    }
    car.speed = desiredSpeed;

    if (player.speed > 0.4) {
      car.y += (player.speed - car.speed);
    } else {
      car.y -= car.speed * 0.65;
    }

    // Ütközés vizsgálata (2 ütközést elnéz, a 3.-nál újrakezdődik)
    const hitX = Math.abs(player.x - car.x) < (player.width * 0.38 + car.width * 0.38);
    const hitY = Math.abs(player.y - car.y) < (player.height * 0.42 + car.height * 0.42);

    if (hitX && hitY) {
      traffic.splice(i, 1); // Eltávolítjuk a nekikoccant autót
      if (player.invulnerableTimer === 0) {
        playCrashSound();
        player.lives -= 1;
        player.speed *= 0.4;
        updateHeartsHUD();

        if (player.lives <= 0) {
          // Harmadik ütközés: a menet indul elölről (csillagok és tuningok megmaradnak)
          resetRun();
          return;
        } else {
          // 1. vagy 2. ütközés: elnézzük, és adunk 1.5 mp villogó védelmet
          player.invulnerableTimer = 90;
        }
      }
      continue;
    }

    if (car.y > height + 220 || car.y < -350) {
      traffic.splice(i, 1);
    }
  }

  // Csillagok mozgatása és gyűjtése
  const hasMagnet = isUpgradeActive('magnet');
  for (let i = starsOnRoad.length - 1; i >= 0; i--) {
    const s = starsOnRoad[i];
    s.y += player.speed;

    if (hasMagnet && s.y > 0 && s.y < player.y + 80) {
      s.x += (player.x - s.x) * 0.14;
      s.y += (player.y - s.y) * 0.14;
    }

    const dist = Math.hypot(player.x - s.x, player.y - s.y);
    if (dist < player.width * 0.9) {
      saveData.stars += 1;
      persistSave();
      playStarSound();
      starsOnRoad.splice(i, 1);
      continue;
    }

    if (s.y > height + 100) {
      starsOnRoad.splice(i, 1);
    }
  }
}

function draw() {
  if (!gameRunning) return;

  const { roadWidth, roadLeft, laneWidth } = getRoadGeometry();

  // Fű
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 0, width, height);

  // Fák
  for (const tree of trees) {
    const tx = tree.side === 'left'
      ? roadLeft * 0.45
      : roadLeft + roadWidth + (width - (roadLeft + roadWidth)) * 0.55;
    if (roadLeft > 20) {
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(tx, tree.y + 4, tree.size, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(tx, tree.y, tree.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Aszfalt
  ctx.fillStyle = '#334155';
  ctx.fillRect(roadLeft, 0, roadWidth, height);

  // Rázókő
  const curbW = 10;
  for (let y = -80 + roadOffset; y < height + 80; y += 40) {
    const isRed = Math.floor((y - roadOffset) / 40) % 2 === 0;
    ctx.fillStyle = isRed ? '#ef4444' : '#f8fafc';
    ctx.fillRect(roadLeft - curbW, y, curbW, 40);
    ctx.fillRect(roadLeft + roadWidth, y, curbW, 40);
  }

  // Sávelválasztók
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 4;
  ctx.setLineDash([40, 40]);
  ctx.lineDashOffset = -roadOffset;
  for (let i = 1; i < LANE_COUNT; i++) {
    const lx = roadLeft + laneWidth * i;
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, height);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Szivárvány csík
  const rainbowColors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
  for (const r of rainbowTrail) {
    const stripeW = r.w / rainbowColors.length;
    ctx.globalAlpha = r.alpha;
    rainbowColors.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.fillRect(r.x - r.w / 2 + idx * stripeW, r.y, stripeW + 1, 18);
    });
  }
  ctx.globalAlpha = 1;

  // Csillagok
  for (const s of starsOnRoad) {
    ctx.save();
    ctx.translate(s.x, s.y);
    const pulseScale = 1 + Math.sin(frameTick * 0.12) * 0.12;
    ctx.scale(pulseScale, pulseScale);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, s.radius * 1.35, 0, Math.PI * 2);
    ctx.fill();

    drawStarShape(ctx, 0, 0, 5, s.radius, s.radius * 0.48);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Kipufogó füst
  for (const p of particles) {
    ctx.fillStyle = `rgba(226, 232, 240, ${p.alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Forgalom
  for (const car of traffic) {
    drawCar(ctx, car.x, car.y, car.width, car.height, car.color, false, 0, null);
  }

  // Játékos autója (ütközés után villog, amíg él a védelem)
  const visible = player.invulnerableTimer === 0 || Math.floor(player.invulnerableTimer / 6) % 2 === 0;
  if (visible) {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);
    drawCar(ctx, 0, 0, player.width, player.height, selectedColor, true, player.speed / 12.2, selectedDecal);
    ctx.restore();
  }
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

loop();
