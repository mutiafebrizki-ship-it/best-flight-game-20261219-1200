// Cinder Coast Patrol — a dusk patrol flight over a curving coast.
// Chase view, Canvas 2D, no libraries, no network. Fly the glowing rings in
// order, mind the balloons and survey drones, watch the fuel, and finish each
// mission with a low pass over the lit runway. Screenshot scenes are pinned
// with ?shot=cover|title|ring|landing&seed=N so renders are deterministic.

const cv = document.getElementById('sky');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
const q = new URLSearchParams(location.search);
const SHOT = q.get('shot') || '';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function mulberry(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash1 = (n) => {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

const S = {
  mode: 'title', t: 0, frozen: false, seed: 19,
  dist: 0, x: 0, alt: 280, heading: 38, speed: 150, throttle: 0.62,
  pitch: 0, roll: 0, vs: 0, fuel: 100, hull: 100, score: 0, combo: 0,
  mission: 1, ringAt: 0, rings: [], hazards: [], runway: null,
  msg: '', msgT: 0, shake: 0, muted: false, gear: false, landed: 0,
  best: 0, flash: 0, banner: '', bannerT: 0,
};
try { S.best = Number(localStorage.getItem('ccp-best') || 0) || 0; } catch { /* offline file */ }

const MISSIONS = [
  { name: 'Ember Bay Circuit', rings: 5, wind: 0 },
  { name: 'Lantern Town Run', rings: 6, wind: 6 },
  { name: 'Snowline Crossing', rings: 7, wind: 11 },
  { name: 'Cinder Storm Patrol', rings: 8, wind: 16 },
];

function buildMission(m, startDist) {
  const rng = mulberry(S.seed * 7919 + m * 104729);
  const spec = MISSIONS[(m - 1) % MISSIONS.length];
  S.rings = []; S.hazards = []; S.ringAt = 0;
  let d = startDist + 950, x = S.x, alt = 290;
  for (let i = 0; i < spec.rings; i++) {
    x = clamp(x + (rng() - 0.5) * 560, -520, 620);
    alt = clamp(alt + (rng() - 0.5) * 300, 130, 470);
    S.rings.push({ dist: d, x, alt, r: 58 - Math.min(14, m * 2), done: false, hit: false });
    if (i > 0 && rng() < 0.85) {
      S.hazards.push({
        kind: rng() < 0.55 ? 'balloon' : 'drone',
        dist: d - 420 - rng() * 260,
        x: clamp(x + (rng() < 0.5 ? -1 : 1) * (150 + rng() * 220), -650, 750),
        alt: clamp(alt + (rng() - 0.5) * 160, 110, 520),
        phase: rng() * TAU, passed: false,
      });
    }
    d += 1050 + rng() * 450;
  }
  S.runway = { dist: d + 500, x: clamp(x * 0.4, -160, 260), len: 760, done: false };
}

function resetRun() {
  S.dist = 0; S.x = -60; S.alt = 285; S.heading = 38; S.speed = 148;
  S.throttle = 0.62; S.pitch = 0; S.roll = 0; S.vs = 0;
  S.fuel = 100; S.hull = 100; S.score = 0; S.combo = 0; S.mission = 1;
  S.landed = 0; S.gear = false; S.shake = 0; S.banner = ''; S.bannerT = 0;
  buildMission(1, 0);
  say('MISSION 1 — EMBER BAY CIRCUIT');
}
function say(text, secs = 3.2) { S.msg = text; S.msgT = secs; }

// ------------------------------------------------------------------- audio
let AC = null, engineOsc = null, engineGain = null;
function audio() {
  if (AC || S.muted) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineGain = AC.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(lp).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  } catch { AC = null; }
}
function beep(freq, dur = 0.14, type = 'sine', vol = 0.12, slide = 0) {
  if (!AC || S.muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const chime = () => { beep(880, 0.16, 'sine', 0.14); setTimeout(() => beep(1318, 0.22, 'sine', 0.12), 90); };
const thud = () => beep(90, 0.35, 'triangle', 0.3, -50);

// ------------------------------------------------------------------- input
const keys = new Set();
let mouse = null;
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  audio();
  if (k === 'm') { S.muted = !S.muted; if (engineGain) engineGain.gain.value = 0; say(S.muted ? 'SOUND OFF' : 'SOUND ON', 1.4); }
  if (k === 'enter' || k === ' ') {
    if (S.mode === 'title' || S.mode === 'over') { resetRun(); S.mode = 'play'; }
    else if (S.mode === 'pause') S.mode = 'play';
  }
  if (k === 'p' || k === 'escape') {
    if (S.mode === 'play') S.mode = 'pause';
    else if (S.mode === 'pause') S.mode = 'play';
  }
  if (k === 'g' && S.mode === 'play') { S.gear = !S.gear; say(S.gear ? 'GEAR DOWN — READY FOR THE RUNWAY PASS' : 'GEAR UP', 1.8); beep(240, 0.12, 'square', 0.06); }
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect();
  mouse = { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
});
cv.addEventListener('pointerdown', () => {
  audio();
  if (S.mode === 'title' || S.mode === 'over') { resetRun(); S.mode = 'play'; }
});

// ------------------------------------------------------------------ update
function target() {
  if (S.ringAt < S.rings.length) return { ...S.rings[S.ringAt], kind: 'ring' };
  if (S.runway && !S.runway.done) return { dist: S.runway.dist + 240, x: S.runway.x, alt: 70, kind: 'runway' };
  return null;
}

function gameOver(why) {
  S.mode = 'over'; S.overWhy = why; thud();
  if (S.score > S.best) {
    S.best = S.score;
    try { localStorage.setItem('ccp-best', String(S.best)); } catch { /* ignore */ }
  }
  if (engineGain) engineGain.gain.value = 0;
}

function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.flash > 0) S.flash -= dt * 2.2;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.4);
  if (S.mode !== 'play') return;

  const spec = MISSIONS[(S.mission - 1) % MISSIONS.length];
  let pitchIn = 0, rollIn = 0;
  if (keys.has('arrowup') || keys.has('w')) pitchIn += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitchIn -= 1;
  if (keys.has('arrowleft') || keys.has('a')) rollIn -= 1;
  if (keys.has('arrowright') || keys.has('d')) rollIn += 1;
  if (mouse && pitchIn === 0 && rollIn === 0) {
    rollIn = clamp((mouse.x - W / 2) / 340, -1, 1);
    pitchIn = clamp((H * 0.52 - mouse.y) / 260, -1, 1);
    if (Math.abs(rollIn) < 0.08) rollIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  if (keys.has('shift') || keys.has('r') || keys.has('+') || keys.has('=')) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.has('control') || keys.has('f') || keys.has('-')) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);

  S.pitch = lerp(S.pitch, pitchIn, 1 - Math.exp(-dt * 3.4));
  S.roll = lerp(S.roll, rollIn, 1 - Math.exp(-dt * 3.0));
  const targetSpeed = S.fuel > 0 ? 66 + S.throttle * 168 - Math.max(0, S.pitch) * 26 + Math.max(0, -S.pitch) * 30 : 74;
  S.speed = lerp(S.speed, targetSpeed, 1 - Math.exp(-dt * 0.55));
  const ms = S.speed * 0.514;
  const prevDist = S.dist;
  S.dist += ms * dt;
  S.x += (Math.sin(S.roll * 0.85) * ms * 0.62 + spec.wind * Math.sin(S.t * 0.35)) * dt;
  S.x = clamp(S.x, -980, 1080);
  S.heading = (S.heading + S.roll * dt * 17 + 360) % 360;
  S.vs = S.pitch * ms * 0.42 - (S.speed < 82 ? (82 - S.speed) * 0.55 : 0);
  S.alt += S.vs * dt;
  if (S.alt > 920) { S.alt = 920; S.vs = Math.min(S.vs, 0); }
  S.fuel = Math.max(0, S.fuel - dt * (0.32 + S.throttle * 0.85));
  S.score += dt * S.speed * 0.06;

  if (engineOsc && !S.muted) {
    engineOsc.frequency.value = 52 + S.throttle * 66 + S.speed * 0.08;
    engineGain.gain.value = 0.028 + S.throttle * 0.03;
  }

  // Rings: judged as the nose crosses their plane.
  const ring = S.rings[S.ringAt];
  if (ring && prevDist < ring.dist && S.dist >= ring.dist) {
    const off = Math.hypot(S.x - ring.x, S.alt - ring.alt);
    ring.done = true;
    if (off <= ring.r) {
      ring.hit = true; S.combo += 1;
      const pts = 400 + S.combo * 75 + Math.round(clamp(1 - off / ring.r, 0, 1) * 250);
      S.score += pts; S.flash = 1; chime();
      say(off < ring.r * 0.35 ? `DEAD CENTER  +${pts}` : `RING ${S.ringAt + 1} CLEAR  +${pts}`);
    } else {
      S.combo = 0; beep(196, 0.25, 'square', 0.08);
      say(`MISSED RING ${S.ringAt + 1} — COMBO LOST`);
    }
    S.ringAt += 1;
    if (S.ringAt >= S.rings.length) say('ALL RINGS DONE — LOW PASS OVER THE RUNWAY, GEAR DOWN [G]', 4.5);
  }

  // Hazards.
  for (const hz of S.hazards) {
    if (hz.passed) continue;
    if (Math.abs(S.dist - hz.dist) < 26 && Math.hypot(S.x - hz.x, S.alt - hz.alt) < (hz.kind === 'balloon' ? 52 : 38)) {
      hz.passed = true; S.hull -= hz.kind === 'balloon' ? 22 : 30; S.combo = 0; S.shake = 1; thud();
      say(hz.kind === 'balloon' ? 'CLIPPED A BALLOON — HULL DAMAGED' : 'DRONE STRIKE — HULL DAMAGED');
      if (S.hull <= 0) return gameOver('The airframe gave up over the coast.');
    } else if (S.dist > hz.dist + 60) {
      hz.passed = true;
      if (Math.hypot(S.x - hz.x, S.alt - hz.alt) < 130) { S.score += 120; say('CLOSE PASS  +120', 1.6); }
    }
  }

  // Runway finish: cross the strip low, slow-ish, gear down.
  const rw = S.runway;
  if (rw && !rw.done && S.ringAt >= S.rings.length && prevDist < rw.dist + 240 && S.dist >= rw.dist + 240) {
    const aligned = Math.abs(S.x - rw.x) < 95;
    if (aligned && S.alt < 150 && S.gear) {
      rw.done = true; S.landed += 1;
      const pts = 900 + Math.round(S.fuel) * 6 + Math.round(S.hull) * 4;
      S.score += pts; S.fuel = Math.min(100, S.fuel + 42); S.hull = Math.min(100, S.hull + 30);
      S.banner = `MISSION ${S.mission} COMPLETE  +${pts}`; S.bannerT = 3.6; chime();
      S.mission += 1;
      buildMission(S.mission, S.dist + 400);
      say(`MISSION ${S.mission} — ${MISSIONS[(S.mission - 1) % MISSIONS.length].name.toUpperCase()}`, 4);
    } else {
      say(!aligned ? 'RUNWAY PASS OFF LINE — CIRCLE BACK IN YOUR HEAD, NEXT STRIP AHEAD'
        : !S.gear ? 'GEAR WAS UP — PASS DOES NOT COUNT, NEXT STRIP AHEAD'
        : 'TOO HIGH OVER THE STRIP — NEXT STRIP AHEAD', 4);
      S.runway = { dist: S.dist + 2600, x: clamp(S.x * 0.5, -160, 260), len: 760, done: false };
    }
  }

  if (S.alt <= 16) {
    const onStrip = rw && S.dist > rw.dist && S.dist < rw.dist + rw.len && Math.abs(S.x - rw.x) < 60;
    if (onStrip && S.gear && S.speed < 125) { S.alt = 16; S.vs = 0; }
    else return gameOver(onStrip ? 'You touched down far too fast.' : 'The cinder shore came up to meet you.');
  }
  if (S.fuel <= 0 && S.alt < 60) return gameOver('Tanks dry and nowhere left to glide.');
}

// ------------------------------------------------------------------ render
const FOCAL = 760;
const horizonY = () => 322 - S.pitch * 46;
function proj(ox, oalt, odist) {
  const dz = odist - S.dist;
  if (dz < 6) return null;
  const sc = FOCAL / dz;
  return { x: W / 2 + (ox - S.x) * sc, y: horizonY() + (S.alt - oalt) * sc, sc, dz };
}
const coastX = (d) => -300 + 190 * Math.sin(d / 1750) + 70 * Math.sin(d / 620 + 1.7);
const riverX = (d) => 300 + 230 * Math.sin(d / 980 + 2.1);
function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const HAZE = [238, 154, 110];

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, horizonY() + 60);
  g.addColorStop(0, '#1c1a4e'); g.addColorStop(0.42, '#4b2a6e');
  g.addColorStop(0.72, '#a63d63'); g.addColorStop(0.92, '#e8703f'); g.addColorStop(1, '#ffb35c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // early stars up top
  ctx.fillStyle = 'rgba(255,244,214,.8)';
  for (let i = 0; i < 90; i++) {
    const sx = hash1(i * 31 + S.seed) * W, sy = hash1(i * 57 + 4) * 210;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(S.t * 1.4 + i));
    ctx.globalAlpha = tw * (1 - sy / 240);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  // cloud banks, three parallax layers
  for (let layer = 0; layer < 3; layer++) {
    const par = [0.012, 0.03, 0.06][layer];
    const baseY = [96, 168, 246][layer];
    const tone = ['rgba(70,44,110,.55)', 'rgba(122,58,102,.6)', 'rgba(196,92,96,.62)'][layer];
    ctx.fillStyle = tone;
    for (let i = 0; i < 7; i++) {
      const span = W + 520;
      let cx = (hash1(i * 131 + layer * 17 + S.seed) * span - (S.dist * par + S.t * (2 + layer * 2)) % span + span) % span - 260;
      const cy = baseY + hash1(i * 71 + layer) * 44 - S.pitch * (10 + layer * 14);
      const s = 0.7 + hash1(i * 37 + layer * 3) * 0.9 + layer * 0.25;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 150 * s, 17 * s, 0, 0, TAU);
      ctx.ellipse(cx - 82 * s, cy + 8 * s, 92 * s, 13 * s, 0, 0, TAU);
      ctx.ellipse(cx + 88 * s, cy + 7 * s, 104 * s, 14 * s, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,170,110,.35)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 13 * s, 132 * s, 6 * s, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = tone;
    }
  }
  // sun disc + glow, high enough to clear the ridge silhouette, over the sea
  const sunX = 246 - S.roll * 20, sunY = horizonY() - 100;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 360);
  glow.addColorStop(0, 'rgba(255,222,150,.98)'); glow.addColorStop(0.16, 'rgba(255,158,84,.62)');
  glow.addColorStop(0.45, 'rgba(255,120,70,.22)'); glow.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 370, sunY - 370, 740, 740);
  ctx.beginPath(); ctx.arc(sunX, sunY, 46, 0, TAU); ctx.fillStyle = '#ffdf9e'; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 38, 0, TAU); ctx.fillStyle = '#fff3c4'; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 46, 0, TAU);
  ctx.strokeStyle = 'rgba(255,178,92,.85)'; ctx.lineWidth = 2.4; ctx.stroke();
  // distant birds
  ctx.strokeStyle = 'rgba(30,18,54,.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = ((hash1(i * 91) * (W + 300) - S.t * 26) % (W + 300) + W + 300) % (W + 300) - 150;
    const by = 150 + hash1(i * 43) * 110 + Math.sin(S.t * 2 + i * 2) * 6;
    const flap = Math.sin(S.t * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
    ctx.stroke();
  }
  drawRidges();
}

function ridge(baseY, amp, tone, snow, speed, seedOff) {
  ctx.beginPath(); ctx.moveTo(-40, baseY + 90);
  const peaks = [];
  for (let x = -40; x <= W + 40; x += 46) {
    const n = hash1(Math.floor((x + S.dist * speed) / 46) + seedOff);
    const n2 = hash1(Math.floor((x + S.dist * speed) / 138) + seedOff * 3);
    const y = baseY - (n * 0.45 + n2 * 0.75) * amp;
    peaks.push([x, y]); ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 40, baseY + 90); ctx.closePath();
  ctx.fillStyle = tone; ctx.fill();
  if (snow) {
    ctx.fillStyle = 'rgba(255,240,226,.92)';
    for (const [x, y] of peaks) {
      if (y < baseY - amp * 0.78) {
        ctx.beginPath();
        ctx.moveTo(x - 17, y + 17); ctx.lineTo(x, y); ctx.lineTo(x + 17, y + 17);
        ctx.lineTo(x + 6, y + 12); ctx.lineTo(x, y + 18); ctx.lineTo(x - 7, y + 11);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}
function drawRidges() {
  const hy = horizonY();
  ridge(hy - 6, 118, 'rgba(74,44,96,.78)', true, 0.02, 500);
  ridge(hy + 16, 74, 'rgba(52,34,78,.92)', false, 0.045, 900);
}

function quad(p1, p2, p3, p4, fill) {
  if (!p1 || !p2 || !p3 || !p4) return;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function drawGround() {
  const hy = horizonY();
  // base sea/land wash so no sky shows below the horizon
  const g = ctx.createLinearGradient(0, hy, 0, H);
  g.addColorStop(0, '#c96a4e'); g.addColorStop(0.25, '#5d5a52'); g.addColorStop(1, '#24382e');
  ctx.fillStyle = g; ctx.fillRect(0, hy, W, H - hy);

  const slices = [];
  for (let dz = 6800; dz > 34; dz *= 0.86) slices.push(dz);
  slices.push(30);
  for (let i = 0; i < slices.length - 1; i++) {
    const dzF = slices[i], dzN = slices[i + 1];
    const dF = S.dist + dzF, dN = S.dist + dzN;
    const seg = Math.floor((dF + dN) / 2 / 210);
    const hazeT = clamp(dzF / 6800, 0, 1) * 0.72;
    const yF = hy + S.alt * (FOCAL / dzF), yN = hy + S.alt * (FOCAL / dzN);
    if (yF > H + 40) continue;
    // land band (whole width first)
    const landPal = [[52, 84, 54], [66, 96, 52], [88, 104, 52], [46, 74, 58], [104, 96, 54]];
    const land = mix(landPal[Math.abs(seg) % landPal.length], HAZE, hazeT);
    ctx.fillStyle = css(land);
    ctx.fillRect(0, yF, W, Math.max(1.5, yN - yF + 1));
    // field patches on the land
    if (hash1(seg * 13 + 7) < 0.62) {
      const fx = 60 + hash1(seg * 29) * 760, fw = 130 + hash1(seg * 41) * 240;
      const crop = [[150, 118, 58], [96, 128, 62], [128, 88, 64], [74, 110, 70]][Math.abs(seg * 7) % 4];
      quad(proj(fx, 0, dF), proj(fx + fw, 0, dF), proj(fx + fw, 0, dN), proj(fx, 0, dN),
        css(mix(crop, HAZE, hazeT), 0.85));
    }
    // river ribbon
    const rF = riverX(dF), rN = riverX(dN), rwF = 26, rwN = 26;
    quad(proj(rF - rwF, 0, dF), proj(rF + rwF, 0, dF), proj(rN + rwN, 0, dN), proj(rN - rwN, 0, dN),
      css(mix([64, 110, 140], HAZE, hazeT * 0.8), 0.95));
    // sea, left of the curving coast, with a sun glitter lane
    const cF = proj(coastX(dF), 0, dF), cN = proj(coastX(dN), 0, dN);
    if (cF && cN) {
      const sea = mix([38, 74, 110], HAZE, hazeT);
      ctx.beginPath();
      ctx.moveTo(-60, yF); ctx.lineTo(cF.x, yF); ctx.lineTo(cN.x, yN); ctx.lineTo(-60, yN);
      ctx.closePath(); ctx.fillStyle = css(sea); ctx.fill();
      const glit = 0.25 + 0.55 * hash1(seg * 53 + Math.floor(S.t * 2));
      ctx.strokeStyle = `rgba(255,190,110,${glit * (1 - hazeT)})`;
      ctx.lineWidth = Math.max(1, (yN - yF) * 0.22);
      const gx = cF.x - 90 - hash1(seg * 61) * 260;
      ctx.beginPath(); ctx.moveTo(gx, (yF + yN) / 2); ctx.lineTo(gx + 46 + hash1(seg * 67) * 70, (yF + yN) / 2); ctx.stroke();
      // foam edge along the shore
      ctx.strokeStyle = `rgba(255,236,205,${0.75 * (1 - hazeT * 0.7)})`;
      ctx.lineWidth = Math.max(1.2, (yN - yF) * 0.16);
      ctx.beginPath(); ctx.moveTo(cF.x, yF); ctx.lineTo(cN.x, yN); ctx.stroke();
      // dark cinder beach just inland
      const bF = proj(coastX(dF) + 34, 0, dF), bN = proj(coastX(dN) + 34, 0, dN);
      if (bF && bN) {
        ctx.beginPath();
        ctx.moveTo(cF.x, yF); ctx.lineTo(bF.x, yF); ctx.lineTo(bN.x, yN); ctx.lineTo(cN.x, yN);
        ctx.closePath(); ctx.fillStyle = css(mix([58, 46, 44], HAZE, hazeT), 0.9); ctx.fill();
      }
    }
  }
  drawTowns();
  drawRunway();
}

function drawTowns() {
  const k0 = Math.floor(S.dist / 2600) - 1;
  for (let k = k0; k < k0 + 4; k++) {
    const center = k * 2600 + 980;
    const dz = center - S.dist;
    if (dz < 120 || dz > 5600) continue;
    const tx = 430 + hash1(k * 17 + 3) * 300;
    const rng = mulberry(k * 31337 + 11);
    const hazeT = clamp(dz / 5600, 0, 1) * 0.6;
    for (let i = 0; i < 46; i++) {
      const bx = tx + (rng() - 0.5) * 420, bd = center + (rng() - 0.5) * 620;
      const bh = 14 + rng() * 46, bw = 22 + rng() * 30;
      const base = proj(bx, 0, bd), top = proj(bx, bh, bd);
      if (!base || !top || base.y > H + 30) continue;
      const wpx = Math.max(2, bw * base.sc), hpx = Math.max(2, base.y - top.y);
      ctx.fillStyle = css(mix([44, 38, 66], HAZE, hazeT), 0.96);
      ctx.fillRect(base.x - wpx / 2, top.y, wpx, hpx);
      ctx.fillStyle = css(mix([96, 52, 58], HAZE, hazeT), 0.96);
      ctx.beginPath();
      ctx.moveTo(base.x - wpx / 2 - 1, top.y); ctx.lineTo(base.x, top.y - hpx * 0.24);
      ctx.lineTo(base.x + wpx / 2 + 1, top.y); ctx.closePath(); ctx.fill();
      // lit windows
      const cols = Math.max(1, Math.floor(wpx / 7)), rows = Math.max(1, Math.floor(hpx / 9));
      for (let cx2 = 0; cx2 < cols; cx2++) for (let ry = 0; ry < rows; ry++) {
        if (rng() < 0.52) {
          ctx.fillStyle = `rgba(255,${196 + (rng() * 40) | 0},110,${0.95 - hazeT * 0.5})`;
          ctx.fillRect(base.x - wpx / 2 + 2 + cx2 * 7, top.y + 3 + ry * 9, 3.4, 4.4);
        }
      }
    }
    // lighthouse on the point near every other town
    if (k % 2 === 0) {
      const lx = coastX(center) + 30, base = proj(lx, 0, center - 260), top = proj(lx, 64, center - 260);
      if (base && top) {
        const wpx = Math.max(3, 13 * base.sc);
        ctx.fillStyle = '#e8ded2';
        ctx.beginPath();
        ctx.moveTo(base.x - wpx / 2, base.y); ctx.lineTo(top.x - wpx * 0.32, top.y);
        ctx.lineTo(top.x + wpx * 0.32, top.y); ctx.lineTo(base.x + wpx / 2, base.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c33f4e';
        ctx.fillRect(top.x - wpx * 0.4, top.y + (base.y - top.y) * 0.34, wpx * 0.8, (base.y - top.y) * 0.16);
        ctx.fillRect(top.x - wpx * 0.44, top.y + (base.y - top.y) * 0.66, wpx * 0.88, (base.y - top.y) * 0.16);
        const sweep = Math.sin(S.t * 0.9 + k) * 0.7;
        const beam = ctx.createLinearGradient(top.x, top.y, top.x + Math.cos(sweep) * 320, top.y + Math.sin(sweep) * 60 + 26);
        beam.addColorStop(0, 'rgba(255,240,180,.5)'); beam.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = beam;
        ctx.beginPath(); ctx.moveTo(top.x, top.y);
        ctx.lineTo(top.x + Math.cos(sweep) * 330, top.y + Math.sin(sweep) * 60 + 8);
        ctx.lineTo(top.x + Math.cos(sweep) * 330, top.y + Math.sin(sweep) * 60 + 52);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(top.x, top.y, Math.max(2.5, 5 * base.sc), 0, TAU);
        ctx.fillStyle = '#fff3b0'; ctx.fill();
      }
    }
  }
}

function drawRunway() {
  const rw = S.runway;
  if (!rw) return;
  const dz = rw.dist - S.dist;
  if (dz > 6200 || dz + rw.len < 0) return;
  const hw = 58;
  const a = proj(rw.x - hw, 0, rw.dist), b = proj(rw.x + hw, 0, rw.dist);
  const c = proj(rw.x + hw, 0, rw.dist + rw.len), d = proj(rw.x - hw, 0, rw.dist + rw.len);
  quad(a, b, c, d, 'rgba(38,40,52,.97)');
  // edge lights + centreline dashes
  for (let i = 0; i <= 14; i++) {
    const dd = rw.dist + (rw.len * i) / 14;
    for (const side of [-1, 1]) {
      const p = proj(rw.x + side * (hw + 7), 2, dd);
      if (p) {
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(3.4 * p.sc, 1.4, 6), 0, TAU);
        ctx.fillStyle = '#ffe9a8'; ctx.fill();
      }
    }
    if (i < 14) {
      const p1 = proj(rw.x, 0, dd + 12), p2 = proj(rw.x, 0, dd + 34);
      if (p1 && p2) {
        ctx.strokeStyle = 'rgba(245,242,230,.92)';
        ctx.lineWidth = clamp(3.2 * p1.sc, 1, 7);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
    }
  }
  // threshold bars
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const p1 = proj(rw.x + i * 13, 0, rw.dist + 14), p2 = proj(rw.x + i * 13, 0, rw.dist + 62);
    if (p1 && p2) {
      ctx.strokeStyle = 'rgba(245,242,230,.95)';
      ctx.lineWidth = clamp(4.4 * p1.sc, 1, 9);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
  }
  // PAPI lights beside the threshold
  for (let i = 0; i < 4; i++) {
    const p = proj(rw.x - hw - 26 - i * 13, 3, rw.dist + 90);
    if (p) {
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(4 * p.sc, 1.6, 7), 0, TAU);
      ctx.fillStyle = i < 2 ? '#ff5a4e' : '#ffffff'; ctx.fill();
    }
  }
  const label = proj(rw.x, 0, rw.dist + 130);
  if (label && label.sc > 0.14) {
    ctx.fillStyle = 'rgba(245,242,230,.9)';
    ctx.font = `700 ${clamp(52 * label.sc, 9, 52)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('19', label.x, label.y);
  }
}

function drawRing(ring, idx) {
  if (ring.done) return; // already flown through, behind us
  const p = proj(ring.x, ring.alt, ring.dist);
  if (!p || p.dz > 6500) return;
  const rx = ring.r * p.sc, ry = rx * 0.94;
  if (rx < 3) return;
  const isNext = idx === S.ringAt && !ring.done;
  const pulse = isNext ? 1 + Math.sin(S.t * 5) * 0.045 : 1;
  const col = ring.done ? (ring.hit ? '120,255,190' : '150,150,165') : isNext ? '255,196,64' : '64,224,208';
  ctx.save();
  ctx.translate(p.x, p.y); ctx.scale(pulse, pulse);
  ctx.shadowColor = `rgba(${col},.9)`; ctx.shadowBlur = isNext ? 26 : 12;
  ctx.strokeStyle = `rgba(${col},${ring.done ? 0.35 : 0.98})`;
  ctx.lineWidth = clamp(9 * p.sc, 2.5, 17);
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgba(255,255,255,${ring.done ? 0.15 : 0.75})`;
  ctx.lineWidth = clamp(2.4 * p.sc, 1, 4.5);
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.stroke();
  // beacon studs around the rim
  const studs = 12;
  for (let i = 0; i < studs; i++) {
    const a = (i / studs) * TAU + S.t * (isNext ? 0.9 : 0.25);
    const on = Math.sin(S.t * 6 + i * 1.3) > -0.25;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rx, Math.sin(a) * ry, clamp(4.6 * p.sc, 1.6, 7), 0, TAU);
    ctx.fillStyle = on ? `rgba(${col},1)` : `rgba(${col},.35)`;
    ctx.fill();
  }
  // number flag on top
  if (rx > 20) {
    ctx.fillStyle = `rgba(${col},.95)`;
    const fw = clamp(30 * p.sc, 18, 46), fh = fw * 0.62;
    ctx.beginPath();
    ctx.roundRect(-fw / 2, -ry - fh - clamp(10 * p.sc, 4, 16), fw, fh, 5);
    ctx.fill();
    ctx.fillStyle = '#241a10';
    ctx.font = `800 ${fh * 0.78}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), 0, -ry - fh / 2 - clamp(10 * p.sc, 4, 16) + 1);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function drawHazard(hz) {
  const bob = hz.kind === 'balloon' ? Math.sin(S.t * 0.8 + hz.phase) * 9 : Math.sin(S.t * 2.6 + hz.phase) * 5;
  const drift = hz.kind === 'drone' ? Math.sin(S.t * 0.7 + hz.phase) * 34 : Math.sin(S.t * 0.22 + hz.phase) * 16;
  const p = proj(hz.x + drift, hz.alt + bob, hz.dist);
  if (!p || p.dz > 5200) return;
  const s = p.sc;
  if (s < 0.03) return;
  ctx.save(); ctx.translate(p.x, p.y);
  if (hz.kind === 'balloon') {
    const R = clamp(34 * s, 3, 90);
    const stripes = ['#d64550', '#f2e3c9', '#2e7f86', '#f2e3c9', '#e8873a'];
    for (let i = 0; i < stripes.length; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, R * (1 - Math.abs(i - 2) * 0.3), R * 1.14, 0, 0, TAU);
      ctx.fillStyle = stripes[i]; ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,24,20,.65)'; ctx.lineWidth = Math.max(1, 1.6 * s);
    ctx.beginPath();
    ctx.moveTo(-R * 0.42, R * 0.95); ctx.lineTo(-R * 0.3, R * 1.5);
    ctx.moveTo(R * 0.42, R * 0.95); ctx.lineTo(R * 0.3, R * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#7a4a28';
    ctx.fillRect(-R * 0.34, R * 1.48, R * 0.68, R * 0.42);
    ctx.fillStyle = 'rgba(255,190,90,.9)';
    ctx.beginPath(); ctx.arc(0, R * 1.28, Math.max(1.4, R * 0.13), 0, TAU); ctx.fill();
  } else {
    const R = clamp(30 * s, 3, 70);
    ctx.strokeStyle = 'rgba(24,26,38,.95)'; ctx.lineWidth = Math.max(1.4, 4 * s);
    ctx.beginPath();
    ctx.moveTo(-R, -R * 0.5); ctx.lineTo(R, R * 0.5);
    ctx.moveTo(R, -R * 0.5); ctx.lineTo(-R, R * 0.5);
    ctx.stroke();
    for (const [ox, oy] of [[-R, -R * 0.5], [R, -R * 0.5], [-R, R * 0.5], [R, R * 0.5]]) {
      ctx.beginPath(); ctx.ellipse(ox, oy, R * 0.42, R * 0.1, S.t * 9 + ox, 0, TAU);
      ctx.strokeStyle = 'rgba(210,220,235,.55)'; ctx.lineWidth = Math.max(1, 2.4 * s); ctx.stroke();
    }
    ctx.fillStyle = '#2b3044';
    ctx.beginPath(); ctx.roundRect(-R * 0.42, -R * 0.3, R * 0.84, R * 0.6, R * 0.2); ctx.fill();
    const blink = Math.sin(S.t * 7 + hz.phase) > 0.2;
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.6, R * 0.16), 0, TAU);
    ctx.fillStyle = blink ? '#ff4b3e' : '#7a2018'; ctx.fill();
    ctx.fillStyle = 'rgba(255,210,90,.95)';
    ctx.font = `700 ${clamp(15 * s, 7, 17)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    if (R > 15) ctx.fillText('SURVEY', 0, R * 1.05);
  }
  ctx.restore();
}

function drawPlane() {
  const bobY = Math.sin(S.t * 2.1) * 3.5;
  const px = W / 2 + S.roll * 34 + (S.shake ? (Math.random() - 0.5) * 14 * S.shake : 0);
  const py = 592 + bobY - S.pitch * 16 + (S.shake ? (Math.random() - 0.5) * 10 * S.shake : 0);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(S.roll * 0.42);
  // soft shadow glow under the airframe
  ctx.beginPath(); ctx.ellipse(0, 66, 250, 30, 0, 0, TAU);
  ctx.fillStyle = 'rgba(16,10,34,.34)'; ctx.fill();

  const hull = ctx.createLinearGradient(0, -64, 0, 58);
  hull.addColorStop(0, '#fdf6e9'); hull.addColorStop(0.45, '#e9dcc4'); hull.addColorStop(1, '#9a8a74');
  const wing = ctx.createLinearGradient(-300, 0, 300, 0);
  wing.addColorStop(0, '#8f7d66'); wing.addColorStop(0.5, '#f4ead2'); wing.addColorStop(1, '#8f7d66');

  // main wing, swept, with ember tips
  ctx.beginPath();
  ctx.moveTo(-306, 26); ctx.quadraticCurveTo(-170, -16, -44, -6);
  ctx.lineTo(44, -6); ctx.quadraticCurveTo(170, -16, 306, 26);
  ctx.quadraticCurveTo(310, 40, 292, 44); ctx.quadraticCurveTo(150, 30, 40, 34);
  ctx.lineTo(-40, 34); ctx.quadraticCurveTo(-150, 30, -292, 44);
  ctx.quadraticCurveTo(-310, 40, -306, 26); ctx.closePath();
  ctx.fillStyle = wing; ctx.fill();
  ctx.strokeStyle = 'rgba(70,52,38,.55)'; ctx.lineWidth = 2; ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 306, 26); ctx.quadraticCurveTo(side * 310, 40, side * 292, 44);
    ctx.lineTo(side * 238, 36); ctx.quadraticCurveTo(side * 272, 30, side * 306, 26);
    ctx.closePath(); ctx.fillStyle = '#d64550'; ctx.fill();
    // aileron hinge line
    ctx.strokeStyle = 'rgba(90,70,50,.5)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(side * 120, 22); ctx.quadraticCurveTo(side * 210, 26, side * 284, 38); ctx.stroke();
  }
  // nav lights + strobes
  const strobe = (S.t % 1.1) < 0.07;
  for (const [side, col] of [[-1, '#ff4b3e'], [1, '#37e08b']]) {
    ctx.beginPath(); ctx.arc(side * 302, 34, strobe ? 8 : 5, 0, TAU);
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = strobe ? 26 : 10; ctx.fill(); ctx.shadowBlur = 0;
  }

  // twin nacelles with blurred prop discs
  for (const side of [-1, 1]) {
    const nx = side * 128, ny = 6;
    ctx.beginPath(); ctx.ellipse(nx, ny, 30, 40, 0, 0, TAU);
    ctx.fillStyle = hull; ctx.fill();
    ctx.strokeStyle = 'rgba(70,52,38,.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(nx, ny - 26, 17, 12, 0, 0, TAU);
    ctx.fillStyle = '#3a3244'; ctx.fill();
    // prop blur
    ctx.save(); ctx.translate(nx, ny - 34);
    ctx.beginPath(); ctx.ellipse(0, 0, 62, 13, side * 0.1, 0, TAU);
    ctx.fillStyle = 'rgba(30,26,40,.30)'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,230,210,.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 62, 13, side * 0.1, 0, TAU); ctx.stroke();
    const pa = S.t * 46 + side;
    ctx.strokeStyle = 'rgba(24,20,32,.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(pa) * -58, Math.sin(pa) * -11);
    ctx.lineTo(Math.cos(pa) * 58, Math.sin(pa) * 11);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fillStyle = '#d64550'; ctx.fill();
    ctx.restore();
    // exhaust glow
    const eg = ctx.createRadialGradient(nx, ny + 40, 2, nx, ny + 40, 30 + S.throttle * 22);
    eg.addColorStop(0, `rgba(255,170,80,${0.35 + S.throttle * 0.4})`); eg.addColorStop(1, 'rgba(255,120,50,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(nx, ny + 40, 30 + S.throttle * 22, 0, TAU); ctx.fill();
    if (S.gear) {
      ctx.strokeStyle = '#2c2836'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(nx, ny + 34); ctx.lineTo(nx, ny + 58); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(nx, ny + 64, 11, 14, 0, 0, TAU); ctx.fillStyle = '#1d1a26'; ctx.fill();
      ctx.beginPath(); ctx.arc(nx, ny + 64, 5, 0, TAU); ctx.fillStyle = '#cfc4ae'; ctx.fill();
    }
  }

  // fuselage, tail toward viewer, canopy ahead
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.quadraticCurveTo(34, -78, 40, -30);
  ctx.quadraticCurveTo(44, 22, 30, 58);
  ctx.quadraticCurveTo(16, 78, 0, 80);
  ctx.quadraticCurveTo(-16, 78, -30, 58);
  ctx.quadraticCurveTo(-44, 22, -40, -30);
  ctx.quadraticCurveTo(-34, -78, 0, -96);
  ctx.closePath(); ctx.fillStyle = hull; ctx.fill();
  ctx.strokeStyle = 'rgba(70,52,38,.55)'; ctx.lineWidth = 2; ctx.stroke();
  // cheatline stripes
  for (const [dy, col, wdt] of [[26, '#d64550', 9], [40, '#2e7f86', 6]]) {
    ctx.beginPath();
    ctx.moveTo(-38, dy - 8); ctx.quadraticCurveTo(0, dy + 8, 38, dy - 8);
    ctx.lineTo(35, dy + wdt); ctx.quadraticCurveTo(0, dy + wdt + 12, -35, dy + wdt);
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  }
  // canopy glass with sunset reflection
  const glass = ctx.createLinearGradient(-24, -92, 24, -30);
  glass.addColorStop(0, '#ffe0ae'); glass.addColorStop(0.35, '#7fb4c9'); glass.addColorStop(1, '#274b66');
  ctx.beginPath();
  ctx.moveTo(0, -94);
  ctx.quadraticCurveTo(25, -82, 27, -52);
  ctx.quadraticCurveTo(20, -30, 0, -28);
  ctx.quadraticCurveTo(-20, -30, -27, -52);
  ctx.quadraticCurveTo(-25, -82, 0, -94);
  ctx.closePath(); ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = 'rgba(30,34,48,.7)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -94); ctx.lineTo(0, -29);
  ctx.strokeStyle = 'rgba(30,34,48,.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-9, -72, 7, 15, 0.35, 0, TAU);
  ctx.fillStyle = 'rgba(255,246,220,.75)'; ctx.fill();
  // tail fin + horizontal stabiliser (nearest the camera)
  ctx.beginPath();
  ctx.moveTo(-104, 66); ctx.quadraticCurveTo(-40, 48, 0, 52);
  ctx.quadraticCurveTo(40, 48, 104, 66); ctx.quadraticCurveTo(106, 78, 92, 80);
  ctx.quadraticCurveTo(30, 70, -92, 80); ctx.quadraticCurveTo(-106, 78, -104, 66);
  ctx.closePath(); ctx.fillStyle = wing; ctx.fill();
  ctx.strokeStyle = 'rgba(70,52,38,.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 78); ctx.lineTo(-4, 18); ctx.quadraticCurveTo(0, 6, 6, 16);
  ctx.lineTo(9, 78); ctx.quadraticCurveTo(0, 84, -7, 78); ctx.closePath();
  ctx.fillStyle = '#c33f4e'; ctx.fill();
  ctx.fillStyle = '#fff3da'; ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.save(); ctx.translate(1, 52); ctx.rotate(Math.PI / 2); ctx.fillText('CCP·19', 0, 4); ctx.restore();
  // tail beacon
  if ((S.t % 1.4) < 0.12) {
    ctx.beginPath(); ctx.arc(0, 82, 7, 0, TAU);
    ctx.fillStyle = '#ff5a4e'; ctx.shadowColor = '#ff5a4e'; ctx.shadowBlur = 22; ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.restore();
}

// --------------------------------------------------------------------- HUD
function panel(x, y, w, h, r = 12) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(14,16,34,.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,230,.35)'; ctx.lineWidth = 1.4; ctx.stroke();
}
const MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';
function hudText(txt, x, y, size, col = '#eaf6ff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${MONO}`;
  ctx.textAlign = align; ctx.fillStyle = col;
  ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 4;
  ctx.fillText(txt, x, y);
  ctx.shadowBlur = 0;
}

function drawHUD() {
  const spec = MISSIONS[(S.mission - 1) % MISSIONS.length];
  // compass strip
  panel(430, 16, 420, 46, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(438, 20, 404, 38, 8); ctx.clip();
  const pxPerDeg = 4.4;
  for (let d = -55; d <= 55; d += 5) {
    const hdg = ((Math.round(S.heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = W / 2 + (hdg - S.heading + (hdg - S.heading > 180 ? -360 : hdg - S.heading < -180 ? 360 : 0)) * pxPerDeg;
    if (x < 438 || x > 842) continue;
    const major = hdg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd98f' : 'rgba(200,230,240,.6)';
    ctx.lineWidth = major ? 2.4 : 1.3;
    ctx.beginPath(); ctx.moveTo(x, 52); ctx.lineTo(x, major ? 38 : 45); ctx.stroke();
    if (major) {
      const lab = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[hdg] || String(hdg / 10).padStart(2, '0');
      hudText(lab, x, 36, 15, hdg === 0 ? '#ff8a7a' : '#eaf6ff', 'center');
    }
  }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(W / 2, 62); ctx.lineTo(W / 2 - 8, 74); ctx.lineTo(W / 2 + 8, 74);
  ctx.closePath(); ctx.fillStyle = '#ffc440'; ctx.fill();
  hudText(`HDG ${String(Math.round(S.heading) % 360).padStart(3, '0')}°`, W / 2, 92, 17, '#ffd98f', 'center');

  // mission / score, top-left
  panel(22, 16, 316, 104);
  hudText(`MISSION ${S.mission} · ${spec.name.toUpperCase()}`, 38, 44, 15, '#8fe3ea');
  hudText(`SCORE ${Math.floor(S.score).toLocaleString('en-US')}`, 38, 76, 27, '#ffffff');
  const ringLab = S.ringAt < S.rings.length ? `RING ${S.ringAt + 1} / ${S.rings.length}` : 'RUNWAY PASS';
  hudText(`${ringLab}   COMBO ×${S.combo}`, 38, 104, 16, '#ffc440');

  // wind + clock, top-right
  panel(1032, 16, 226, 104);
  hudText('CINDER COAST', 1242, 44, 15, '#8fe3ea', 'right');
  hudText(`WIND ${spec.wind} KT`, 1242, 72, 19, '#ffffff', 'right');
  hudText(S.gear ? 'GEAR ▼ DOWN' : 'GEAR ▲ UP', 1242, 100, 16, S.gear ? '#7dffb0' : '#ffb35c', 'right');

  // speed tape, left
  panel(22, 300, 118, 190);
  hudText('SPD', 81, 330, 15, '#8fe3ea', 'center');
  hudText(String(Math.round(S.speed)), 81, 382, 46, '#ffffff', 'center');
  hudText('KNOTS', 81, 406, 14, '#9fc6d8', 'center');
  for (let v = 60; v <= 240; v += 30) {
    const y = 462 - (v - 60) * 0.16;
    ctx.strokeStyle = v <= S.speed ? '#ffc440' : 'rgba(180,215,230,.4)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(40 + (v % 60 === 0 ? 34 : 20), y); ctx.stroke();
  }
  if (S.speed < 84) hudText('STALL', 81, 486, 16, '#ff6a5e', 'center');

  // altitude tape, right
  panel(1140, 300, 118, 190);
  hudText('ALT', 1199, 330, 15, '#8fe3ea', 'center');
  hudText(String(Math.round(S.alt * 3.281)), 1199, 382, 40, '#ffffff', 'center');
  hudText('FEET', 1199, 406, 14, '#9fc6d8', 'center');
  const vsFpm = Math.round(S.vs * 196.85 / 10) * 10;
  hudText(`${vsFpm >= 0 ? '▲' : '▼'} ${Math.abs(vsFpm)}`, 1199, 440, 18, vsFpm >= 0 ? '#7dffb0' : '#ffb35c', 'center');
  hudText('FT/MIN', 1199, 462, 12, '#9fc6d8', 'center');

  // fuel / throttle / hull, bottom-left
  panel(22, 648, 300, 128);
  const bars = [
    ['FUEL', S.fuel, S.fuel < 22 ? '#ff6a5e' : '#ffc440'],
    ['THR', S.throttle * 100, '#54d8e8'],
    ['HULL', S.hull, S.hull < 35 ? '#ff6a5e' : '#7dffb0'],
  ];
  bars.forEach(([lab, val, col], i) => {
    const y = 682 + i * 34;
    hudText(lab, 38, y + 5, 15, '#cfe8f2');
    ctx.beginPath(); ctx.roundRect(96, y - 9, 168, 15, 7);
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(96, y - 9, Math.max(8, 168 * clamp(val, 0, 100) / 100), 15, 7);
    ctx.fillStyle = col; ctx.fill();
    hudText(`${Math.round(val)}%`, 312, y + 5, 15, '#ffffff', 'right');
  });
  if (S.fuel < 22 && S.mode === 'play' && Math.sin(S.t * 6) > 0) {
    hudText('⚠ LOW FUEL', 172, 640, 18, '#ff6a5e', 'center');
  }

  drawAttitude(400, 712, 52);
  drawRadar(1148, 680, 84);

  // centre reticle + flight-path marker
  const cx = W / 2, cy = horizonY() + 66;
  ctx.strokeStyle = 'rgba(160,240,230,.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 26, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy); ctx.lineTo(cx - 32, cy);
  ctx.moveTo(cx + 32, cy); ctx.lineTo(cx + 52, cy);
  ctx.moveTo(cx, cy - 44); ctx.lineTo(cx, cy - 32);
  ctx.stroke();
  const fpx = cx + S.roll * 90, fpy = cy - S.pitch * 54;
  ctx.strokeStyle = '#ffc440'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(fpx, fpy, 11, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fpx - 24, fpy); ctx.lineTo(fpx - 12, fpy);
  ctx.moveTo(fpx + 12, fpy); ctx.lineTo(fpx + 24, fpy);
  ctx.moveTo(fpx, fpy - 20); ctx.lineTo(fpx, fpy - 12);
  ctx.stroke();

  // target diamond + range
  const tg = target();
  if (tg && S.mode === 'play') {
    const p = proj(tg.x, tg.alt, tg.dist);
    const range = Math.max(0, Math.round(tg.dist - S.dist));
    if (p) {
      const tx = clamp(p.x, 70, W - 70), ty = clamp(p.y, 120, H - 170);
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = tg.kind === 'ring' ? '#ffc440' : '#7dffb0'; ctx.lineWidth = 3;
      ctx.strokeRect(-13, -13, 26, 26);
      ctx.restore();
      hudText(tg.kind === 'ring' ? `RING ${S.ringAt + 1} · ${range} M` : `RWY 19 · ${range} M`,
        tx, ty - 30, 16, tg.kind === 'ring' ? '#ffd98f' : '#7dffb0', 'center');
    }
  }

  if (S.msgT > 0 && S.msg) {
    ctx.globalAlpha = clamp(S.msgT, 0, 1);
    panel(W / 2 - 330, 118, 660, 44, 10);
    hudText(S.msg, W / 2, 147, 19, '#fff3da', 'center');
    ctx.globalAlpha = 1;
  }
  if (S.bannerT > 0 && S.banner) {
    ctx.globalAlpha = clamp(S.bannerT, 0, 1);
    hudText(S.banner, W / 2, 238, 40, '#7dffb0', 'center', 800);
    ctx.globalAlpha = 1;
  }
  if (S.flash > 0) {
    ctx.fillStyle = `rgba(255,214,120,${S.flash * 0.16})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawAttitude(x, y, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-S.roll * 0.7);
  const off = S.pitch * r * 0.55;
  ctx.fillStyle = '#3d7ea6'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.6;
  for (const d of [-0.5, 0.5]) {
    ctx.beginPath(); ctx.moveTo(-r * 0.34, off + d * r); ctx.lineTo(r * 0.34, off + d * r); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = 'rgba(160,220,230,.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = '#ffc440'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + 7);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + 7);
  ctx.stroke();
  hudText('ATT', x, y + r + 20, 12, '#9fc6d8', 'center');
}

function drawRadar(x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = 'rgba(10,26,30,.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(110,230,205,.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(110,230,205,.28)'; ctx.lineWidth = 1.2;
  for (const f of [0.36, 0.68]) { ctx.beginPath(); ctx.arc(x, y, r * f, 0, TAU); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  const sweep = (S.t * 1.5) % TAU;
  const grad = ctx.createConicGradient ? ctx.createConicGradient(sweep, x, y) : null;
  if (grad) {
    grad.addColorStop(0, 'rgba(110,255,205,.30)'); grad.addColorStop(0.16, 'rgba(110,255,205,0)');
    grad.addColorStop(1, 'rgba(110,255,205,0)');
    ctx.beginPath(); ctx.arc(x, y, r - 2, 0, TAU); ctx.fillStyle = grad; ctx.fill();
  }
  const plot = (ox, od, col, size) => {
    const dx = (ox - S.x) / 2600, dy = (od - S.dist) / 2600;
    if (Math.hypot(dx, dy) > 0.96) return;
    ctx.beginPath(); ctx.arc(x + dx * r, y - dy * r, size, 0, TAU);
    ctx.fillStyle = col; ctx.fill();
  };
  S.rings.forEach((ring, i) => { if (!ring.done) plot(ring.x, ring.dist, i === S.ringAt ? '#ffc440' : 'rgba(84,216,232,.8)', i === S.ringAt ? 5 : 3.4); });
  for (const hz of S.hazards) if (!hz.passed) plot(hz.x, hz.dist, '#ff6a5e', 3.2);
  if (S.runway) plot(S.runway.x, S.runway.dist + 240, '#7dffb0', 5);
  // own ship
  ctx.save(); ctx.translate(x, y); ctx.rotate(S.roll * 0.4);
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9);
  ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.restore();
  hudText('RADAR', x, y + r + 20, 12, '#9fc6d8', 'center');
}

// ---------------------------------------------------------------- overlays
function bigTitle() {
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(20,8,40,.8)'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#fff3da';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.fillText('CINDER COAST', W / 2, 196);
  ctx.fillStyle = '#ffc440';
  ctx.fillText('PATROL', W / 2, 288);
  ctx.shadowBlur = 0;
  hudText('DUSK PATROL · RINGS · LANTERN TOWNS · ONE LIT RUNWAY', W / 2, 330, 18, '#cfe8f2', 'center');
}
function drawTitle() {
  ctx.fillStyle = 'rgba(16,10,38,.34)'; ctx.fillRect(0, 0, W, H);
  bigTitle();
  panel(W / 2 - 392, 512, 784, 196, 16);
  const lines = [
    ['← → / A D  or mouse', 'bank & turn'],
    ['↑ ↓ / W S', 'climb & descend'],
    ['SHIFT / CTRL  (R / F)', 'throttle up / down'],
    ['G  gear   ·   P  pause   ·   M  mute', 'runway pass, gear down'],
  ];
  lines.forEach(([a, b], i) => {
    hudText(a, W / 2 - 356, 556 + i * 38, 19, '#ffd98f');
    hudText(b, W / 2 + 356, 556 + i * 38, 19, '#eaf6ff', 'right');
  });
  const blink = Math.sin(S.t * 3.4) > -0.35;
  if (blink) hudText('PRESS ENTER OR CLICK TO FLY', W / 2, 756, 24, '#7dffb0', 'center', 800);
  if (S.best > 0) hudText(`BEST ${S.best.toLocaleString('en-US')}`, W / 2, 486, 17, '#9fc6d8', 'center');
}
function drawPause() {
  ctx.fillStyle = 'rgba(12,10,32,.55)'; ctx.fillRect(0, 0, W, H);
  hudText('PAUSED', W / 2, 360, 64, '#fff3da', 'center', 900);
  hudText('P OR ENTER TO RESUME · M MUTE', W / 2, 412, 20, '#cfe8f2', 'center');
}
function drawOver() {
  ctx.fillStyle = 'rgba(24,8,26,.58)'; ctx.fillRect(0, 0, W, H);
  hudText('PATROL OVER', W / 2, 300, 76, '#ff8a7a', 'center', 900);
  hudText(S.overWhy || '', W / 2, 352, 21, '#fff3da', 'center');
  panel(W / 2 - 260, 396, 520, 168, 16);
  hudText(`SCORE   ${Math.floor(S.score).toLocaleString('en-US')}`, W / 2, 448, 30, '#ffffff', 'center');
  hudText(`MISSIONS FLOWN   ${S.landed}      BEST   ${S.best.toLocaleString('en-US')}`, W / 2, 496, 19, '#cfe8f2', 'center');
  hudText('ENTER OR CLICK TO FLY AGAIN', W / 2, 620, 23, '#7dffb0', 'center', 800);
}

function render() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * S.shake, (Math.random() - 0.5) * 8 * S.shake);
  drawSky();
  drawGround();
  const objs = [
    ...S.rings.map((ring, i) => ({ ring, d: ring.dist, fn: () => drawRing(ring, i) })).filter((o) => !o.ring.done),
    ...S.hazards.filter((hz) => !hz.passed).map((hz) => ({ d: hz.dist, fn: () => drawHazard(hz) })),
  ].sort((a, b) => b.d - a.d);
  for (const o of objs) o.fn();
  drawPlane();
  ctx.restore();
  if (S.mode !== 'title') drawHUD();
  if (S.mode === 'title') drawTitle();
  else if (S.mode === 'pause') drawPause();
  else if (S.mode === 'over') drawOver();
}

// ------------------------------------------------------- screenshot scenes
function pinScene(kind) {
  S.seed = Number(q.get('seed') || 19) || 19;
  resetRun();
  S.frozen = true;
  S.t = 7.35;
  S.mode = 'play';
  if (kind === 'cover' || kind === 'title') {
    S.mission = 2; buildMission(2, 3300);
    S.dist = 4200; S.x = -70; S.alt = 292; S.heading = 42; S.speed = 168;
    S.throttle = 0.72; S.pitch = 0.12; S.roll = -0.16; S.vs = 3.2;
    S.fuel = 72; S.hull = 94; S.score = 4250; S.combo = 2;
    S.rings[0].done = true; S.rings[0].hit = true; S.rings[0].dist = S.dist - 980;
    S.rings[1].done = true; S.rings[1].hit = true; S.rings[1].dist = S.dist - 440;
    S.ringAt = 2;
    Object.assign(S.rings[2], { dist: S.dist + 640, x: 36, alt: 306 });
    Object.assign(S.rings[3], { dist: S.dist + 1680, x: 300, alt: 386 });
    Object.assign(S.rings[4], { dist: S.dist + 2820, x: -120, alt: 250 });
    S.hazards = [
      { kind: 'balloon', dist: S.dist + 1150, x: -430, alt: 340, phase: 1.2, passed: false },
      { kind: 'drone', dist: S.dist + 980, x: 470, alt: 392, phase: 2.4, passed: false },
      { kind: 'balloon', dist: S.dist + 2300, x: 560, alt: 300, phase: 4.1, passed: false },
    ];
    S.msg = 'RING 3 AHEAD — LANTERN TOWN OFF THE STARBOARD WING'; S.msgT = 9;
    if (kind === 'title') { S.mode = 'title'; S.msg = ''; S.msgT = 0; S.best = 0; }
  } else if (kind === 'ring') {
    S.mission = 1; buildMission(1, 1800);
    S.dist = 2600; S.x = 10; S.alt = 318; S.heading = 64; S.speed = 176;
    S.throttle = 0.78; S.pitch = 0.05; S.roll = 0.22; S.vs = 2.4;
    S.fuel = 64; S.hull = 100; S.score = 2875; S.combo = 3;
    S.rings[0].done = true; S.rings[0].hit = true; S.rings[0].dist = S.dist - 540; S.ringAt = 1;
    Object.assign(S.rings[1], { dist: S.dist + 345, x: 62, alt: 330 });
    Object.assign(S.rings[2], { dist: S.dist + 1350, x: -260, alt: 240 });
    Object.assign(S.rings[3], { dist: S.dist + 2450, x: 240, alt: 420 });
    S.hazards = [
      { kind: 'balloon', dist: S.dist + 620, x: -390, alt: 372, phase: 0.6, passed: false },
      { kind: 'drone', dist: S.dist + 1120, x: 430, alt: 262, phase: 3.3, passed: false },
    ];
    S.msg = 'DEAD CENTER ON THE LAST ONE — HOLD THIS LINE'; S.msgT = 9;
  } else if (kind === 'landing') {
    S.mission = 1; buildMission(1, 5200);
    S.dist = 6900; S.x = 132; S.alt = 84; S.heading = 190; S.speed = 96;
    S.throttle = 0.34; S.pitch = -0.14; S.roll = 0.05; S.vs = -2.6;
    S.fuel = 41; S.hull = 88; S.score = 6120; S.combo = 4; S.gear = true;
    S.rings.forEach((ring, i) => { ring.done = true; ring.hit = true; ring.dist = S.dist - 1700 + i * 280; });
    S.ringAt = S.rings.length;
    S.runway = { dist: S.dist + 380, x: 132, len: 820, done: false };
    S.hazards = [{ kind: 'balloon', dist: S.dist + 1500, x: -520, alt: 330, phase: 2.0, passed: false }];
    S.msg = 'FINAL — RWY 19, GEAR DOWN, TWO RED TWO WHITE'; S.msgT = 9;
  }
}

if (SHOT) pinScene(SHOT);
else { S.seed = Number(q.get('seed') || 19) || 19; resetRun(); S.mode = 'title'; }

window.__patrol = {
  state: () => ({
    mode: S.mode, score: Math.floor(S.score), dist: Math.round(S.dist),
    alt: Math.round(S.alt), speed: Math.round(S.speed), fuel: Math.round(S.fuel),
    ringAt: S.ringAt, mission: S.mission, x: Math.round(S.x),
  }),
  start: () => { resetRun(); S.mode = 'play'; },
};

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!S.frozen) update(dt); // pinned screenshot scenes never advance
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
