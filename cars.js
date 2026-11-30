// --- MENTÉS ÉS 5 PERCES IDŐZÍTŐ ---
const SAVE_KEY = 'kisauto_kezi_v1';
const DURATION_MS = 5 * 60 * 1000;

let saveData = {
  stars: 0,
  expiresAt: {
    spoiler: 0,
    turbo: 0,
    siren: 0,
    monster: 0,
    magnet: 0,
    rainbow: 0
  }
};

try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    if (typeof parsed.stars === 'number') saveData.stars = parsed.stars;
    if (parsed.expiresAt) saveData.expiresAt = { ...saveData.expiresAt, ...parsed.expiresAt };
  }
} catch (e) {}

function isUpgradeActive(id) {
  return (saveData.expiresAt[id] || 0) > Date.now();
}

function getRemainingSeconds(id) {
  const diff = (saveData.expiresAt[id] || 0) - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function persistSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
  } catch (e) {}
  document.getElementById('menuStars').textContent = saveData.stars;
  document.getElementById('hudStars').textContent = saveData.stars;
}

// --- SZÍNEK, MATRICÁK, EXTRÁK ---
const CAR_COLORS = [
  { name: 'Piros',     body: '#ef4444', dark: '#991b1b', accent: '#ffffff' },
  { name: 'Kék',       body: '#3b82f6', dark: '#1e40af', accent: '#fde047' },
  { name: 'Fekete',    body: '#1e293b', dark: '#020617', accent: '#ef4444' },
  { name: 'Rózsaszín', body: '#ec4899', dark: '#9d174d', accent: '#fef08a' },
  { name: 'Sárga',     body: '#facc15', dark: '#a16207', accent: '#0f172a' },
  { name: 'Zöld',      body: '#22c55e', dark: '#166534', accent: '#ffffff' },
  { name: 'Narancs',   body: '#f97316', dark: '#9a3412', accent: '#fef08a' },
  { name: 'Lila',      body: '#a855f7', dark: '#6b21a8', accent: '#38bdf8' },
  { name: 'Türkiz',    body: '#06b6d4', dark: '#155e75', accent: '#f43f5e' },
  { name: 'Fehér',     body: '#f8fafc', dark: '#94a3b8', accent: '#3b82f6' }
];

const CAR_DECALS = [
  { id: 'stripes', name: 'Versenycsík' },
  { id: 'flames',  name: 'Lángnyelves' },
  { id: 'bolts',   name: 'Villámos' },
  { id: 'stars',   name: 'Csillagos' },
  { id: 'polka',   name: 'Tarka pöttyös' },
  { id: 'tiger',   name: 'Tigriscsíkos' }
];

const UPGRADES = [
  { id: 'spoiler', icon: '🏎️', label: 'Szárny',    cost: 5 },
  { id: 'turbo',   icon: '🔥', label: 'Turbó',     cost: 10 },
  { id: 'siren',   icon: '🚨', label: 'Villogó',   cost: 15 },
  { id: 'monster', icon: '🛞', label: 'Nagy kerék',cost: 20 },
  { id: 'magnet',  icon: '🧲', label: 'Mágnes',    cost: 25 },
  { id: 'rainbow', icon: '🌈', label: 'Szivárvány',cost: 30 }
];

const TRAFFIC_COLORS = [
  { body: '#e2e8f0', dark: '#94a3b8', accent: null },
  { body: '#38bdf8', dark: '#0284c7', accent: null },
  { body: '#fb7185', dark: '#e11d48', accent: null },
  { body: '#34d399', dark: '#059669', accent: null },
  { body: '#fbbf24', dark: '#d97706', accent: null }
];

let selectedColor = CAR_COLORS[0];
let selectedDecal = 'flames';
let sirenSwitchOn = false;
let frameTick = 0;

// --- HANGGENERÁTOR ---
let audioCtx = null;
let engineOsc = null;
let engineGain = null;
let sirenOsc = null;
let sirenGain = null;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContext();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  if (!engineOsc) {
    engineOsc = audioCtx.createOscillator();
    engineGain = audioCtx.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 45;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 175;

    engineGain.gain.value = 0.0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(audioCtx.destination);
    engineOsc.start();

    sirenOsc = audioCtx.createOscillator();
    sirenGain = audioCtx.createGain();
    sirenOsc.type = 'triangle';
    sirenOsc.frequency.value = 620;
    sirenGain.gain.value = 0.0;

    sirenOsc.connect(sirenGain);
    sirenGain.connect(audioCtx.destination);
    sirenOsc.start();
  }
}

function updateSounds(isRunning, speedRatio) {
  if (!audioCtx || !engineOsc || !engineGain) return;
  const now = audioCtx.currentTime;

  if (isRunning && speedRatio > 0.02) {
    const pitchBoost = isUpgradeActive('turbo') ? 95 : 75;
    engineOsc.frequency.setTargetAtTime(45 + speedRatio * pitchBoost, now, 0.08);
    engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.06, now, 0.08);
  } else {
    engineGain.gain.setTargetAtTime(0.0, now, 0.1);
  }

  if (isRunning && sirenSwitchOn && sirenOsc && sirenGain) {
    const highPhase = Math.floor(frameTick / 22) % 2 === 0;
    sirenOsc.frequency.setTargetAtTime(highPhase ? 760 : 540, now, 0.04);
    sirenGain.gain.setTargetAtTime(0.11, now, 0.05);
  } else if (sirenGain) {
    sirenGain.gain.setTargetAtTime(0.0, now, 0.05);
  }
}

function playHorn() {
  initAudio();
  const now = audioCtx.currentTime;
  [440, 554.37].forEach(freq => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  });
}

function playStarSound() {
  initAudio();
  const now = audioCtx.currentTime;
  [880, 1174.66].forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.06);
    gain.gain.setValueAtTime(0.14, now + i * 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + i * 0.06);
    osc.stop(now + i * 0.06 + 0.23);
  });
}

function playCrashSound() {
  initAudio();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.35);
  gain.gain.setValueAtTime(0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.37);
}

// --- RAJZOLÓ SEGÉDEK ---
function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawStarShape(ctx, cx, cy, spikes, outerRadius, innerRadius) {
  let rot = Math.PI / 2 * 3;
  let x = cx;
  let y = cy;
  const step = Math.PI / spikes;

  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    x = cx + Math.cos(rot) * outerRadius;
    y = cy + Math.sin(rot) * outerRadius;
    ctx.lineTo(x, y);
    rot += step;

    x = cx + Math.cos(rot) * innerRadius;
    y = cy + Math.sin(rot) * innerRadius;
    ctx.lineTo(x, y);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerRadius);
  ctx.closePath();
}

function drawDecalPattern(ctx, w, h, colorObj, decalType) {
  ctx.save();
  roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.28);
  ctx.clip();

  if (decalType === 'stripes') {
    ctx.fillStyle = colorObj.accent || '#ffffff';
    ctx.fillRect(-w * 0.14, -h * 0.5, w * 0.1, h);
    ctx.fillRect(w * 0.04, -h * 0.5, w * 0.1, h);
  } else if (decalType === 'flames') {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-w * 0.45, -h * 0.48);
    ctx.lineTo(-w * 0.32, -h * 0.1);
    ctx.lineTo(-w * 0.18, -h * 0.32);
    ctx.lineTo(0, -h * 0.02);
    ctx.lineTo(w * 0.18, -h * 0.32);
    ctx.lineTo(w * 0.32, -h * 0.1);
    ctx.lineTo(w * 0.45, -h * 0.48);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-w * 0.36, -h * 0.48);
    ctx.lineTo(-w * 0.24, -h * 0.2);
    ctx.lineTo(-w * 0.12, -h * 0.38);
    ctx.lineTo(0, -h * 0.15);
    ctx.lineTo(w * 0.12, -h * 0.38);
    ctx.lineTo(w * 0.24, -h * 0.2);
    ctx.lineTo(w * 0.36, -h * 0.48);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.15);
    ctx.lineTo(-w * 0.34, h * 0.12);
    ctx.lineTo(-w * 0.5, h * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.5, -h * 0.15);
    ctx.lineTo(w * 0.34, h * 0.12);
    ctx.lineTo(w * 0.5, h * 0.35);
    ctx.closePath();
    ctx.fill();
  } else if (decalType === 'bolts') {
    ctx.fillStyle = '#fde047';
    [-w * 0.24, w * 0.24].forEach(bx => {
      ctx.beginPath();
      ctx.moveTo(bx + w * 0.06, -h * 0.42);
      ctx.lineTo(bx - w * 0.08, -h * 0.24);
      ctx.lineTo(bx + w * 0.02, -h * 0.24);
      ctx.lineTo(bx - w * 0.06, -h * 0.06);
      ctx.lineTo(bx + w * 0.09, -h * 0.27);
      ctx.lineTo(bx - w * 0.01, -h * 0.27);
      ctx.closePath();
      ctx.fill();
    });
  } else if (decalType === 'stars') {
    const starSpots = [
      { x: 0, y: -h * 0.33, r: w * 0.14, c: '#fde047' },
      { x: -w * 0.26, y: -h * 0.24, r: w * 0.09, c: '#38bdf8' },
      { x: w * 0.26, y: -h * 0.24, r: w * 0.09, c: '#38bdf8' },
      { x: -w * 0.25, y: h * 0.36, r: w * 0.09, c: '#fde047' },
      { x: w * 0.25, y: h * 0.36, r: w * 0.09, c: '#fde047' }
    ];
    starSpots.forEach(st => {
      drawStarShape(ctx, st.x, st.y, 5, st.r, st.r * 0.45);
      ctx.fillStyle = st.c;
      ctx.fill();
    });
  } else if (decalType === 'polka') {
    const dots = [
      { x: -w * 0.24, y: -h * 0.34, c: '#facc15' },
      { x: w * 0.22,  y: -h * 0.32, c: '#38bdf8' },
      { x: 0,         y: -h * 0.28, c: '#f43f5e' },
      { x: -w * 0.35, y: h * 0.05,  c: '#4ade80' },
      { x: w * 0.35,  y: h * 0.05,  c: '#facc15' },
      { x: -w * 0.2,  y: h * 0.38,  c: '#38bdf8' },
      { x: w * 0.2,   y: h * 0.38,  c: '#f43f5e' }
    ];
    dots.forEach(d => {
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(d.x, d.y, w * 0.1, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (decalType === 'tiger') {
    ctx.fillStyle = colorObj.body === '#1e293b' ? '#f97316' : '#0f172a';
    for (let ty = -h * 0.44; ty < h * 0.46; ty += h * 0.13) {
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, ty);
      ctx.lineTo(-w * 0.15, ty + h * 0.04);
      ctx.lineTo(-w * 0.5, ty + h * 0.07);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w * 0.5, ty + h * 0.03);
      ctx.lineTo(w * 0.15, ty + h * 0.07);
      ctx.lineTo(w * 0.5, ty + h * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawCar(ctx, x, y, w, h, colorObj, isPlayer = false, speedRatio = 0, customDecal = null) {
  ctx.save();
  ctx.translate(x, y);

  const activeDecal = customDecal || (isPlayer ? selectedDecal : null);
  const hasMonster = isPlayer && isUpgradeActive('monster');
  const hasTurbo = isPlayer && isUpgradeActive('turbo');
  const hasSpoiler = isPlayer && isUpgradeActive('spoiler');
  const hasSirenLight = isPlayer && (isUpgradeActive('siren') || sirenSwitchOn);
  const hasMagnet = isPlayer && isUpgradeActive('magnet');

  if (hasMagnet) {
    const pulse = 1 + Math.sin(frameTick * 0.15) * 0.08;
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, w * 1.15 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (hasTurbo && speedRatio > 0.15) {
    const flameLen = h * (0.28 + Math.random() * 0.22) * speedRatio;
    [-w * 0.2, w * 0.2].forEach(fx => {
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.09, h * 0.48);
      ctx.lineTo(fx, h * 0.48 + flameLen * 1.15);
      ctx.lineTo(fx + w * 0.09, h * 0.48);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.06, h * 0.48);
      ctx.lineTo(fx, h * 0.48 + flameLen * 0.8);
      ctx.lineTo(fx + w * 0.06, h * 0.48);
      ctx.closePath();
      ctx.fill();
    });
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  roundRect(ctx, -w / 2 + 4, -h / 2 + 6, w, h, w * 0.28);
  ctx.fill();

  ctx.fillStyle = '#090d16';
  const wheelW = hasMonster ? w * 0.26 : w * 0.16;
  const wheelH = hasMonster ? h * 0.28 : h * 0.22;
  const wheelOffset = hasMonster ? wheelW * 0.65 : wheelW * 0.4;

  ctx.fillRect(-w / 2 - wheelOffset, -h * 0.34, wheelW, wheelH);
  ctx.fillRect(w / 2 - wheelW + wheelOffset, -h * 0.34, wheelW, wheelH);
  ctx.fillRect(-w / 2 - wheelOffset, h * 0.1, wheelW, wheelH);
  ctx.fillRect(w / 2 - wheelW + wheelOffset, h * 0.1, wheelW, wheelH);

  ctx.fillStyle = colorObj.body;
  roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.28);
  ctx.fill();

  if (activeDecal) {
    drawDecalPattern(ctx, w, h, colorObj, activeDecal);
  }

  ctx.strokeStyle = colorObj.body === '#1e293b' ? '#64748b' : colorObj.dark;
  ctx.lineWidth = 2.5;
  roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.28);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  roundRect(ctx, -w * 0.36, -h * 0.22, w * 0.72, h * 0.2, 7);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  roundRect(ctx, -w * 0.32, h * 0.18, w * 0.64, h * 0.14, 5);
  ctx.fill();

  ctx.fillStyle = colorObj.body;
  roundRect(ctx, -w * 0.32, -h * 0.01, w * 0.64, h * 0.18, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (hasSpoiler) {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, -w * 0.56, h * 0.36, w * 1.12, h * 0.1, 4);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (hasSirenLight) {
    const blink = Math.floor(frameTick / 10) % 2 === 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.26, h * 0.04, w * 0.52, h * 0.07);

    ctx.fillStyle = blink ? '#ef4444' : '#3b82f6';
    ctx.beginPath();
    ctx.arc(-w * 0.13, h * 0.075, w * 0.11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = blink ? '#3b82f6' : '#ef4444';
    ctx.beginPath();
    ctx.arc(w * 0.13, h * 0.075, w * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.ellipse(-w * 0.3, -h * 0.46, w * 0.1, h * 0.035, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.3, -h * 0.46, w * 0.1, h * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isPlayer && speedRatio > 0.1) {
    const grad = ctx.createLinearGradient(0, -h * 0.48, 0, -h * 1.4);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.35)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.38, -h * 0.48);
    ctx.lineTo(-w * 0.65, -h * 1.4);
    ctx.lineTo(w * 0.65, -h * 1.4);
    ctx.lineTo(w * 0.38, -h * 0.48);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-w * 0.36, h * 0.46, w * 0.22, h * 0.03);
  ctx.fillRect(w * 0.14, h * 0.46, w * 0.22, h * 0.03);

  ctx.restore();
}
