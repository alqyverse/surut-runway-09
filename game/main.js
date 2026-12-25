'use strict';
/* SURUT / Runway 09 — browser shell: input, fixed-step loop, audio.
   All game rules live in sim.js, all drawing in render.js. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const input = {
  up: false, down: false, left: false, right: false, brake: false,
  aiming: false, mouseX: 0, mouseY: 0, mapOpen: false, paused: false,
};
let soundOn = true;
let audioCtx = null;

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

/* ---- tiny Web Audio feedback, created on first gesture ---- */
function ensureAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function beep(freq, dur, type, gain) {
  if (!soundOn || !audioCtx) return;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain || 0.08, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
  osc.connect(g); g.connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + dur);
}
function sfx(name) {
  if (name === 'hit') { beep(880, 0.16, 'sine', 0.1); beep(1320, 0.22, 'sine', 0.06); }
  else if (name === 'miss') beep(190, 0.14, 'triangle', 0.07);
  else if (name === 'gate') { beep(523, 0.3, 'sine', 0.1); beep(784, 0.42, 'sine', 0.1); }
  else if (name === 'crew') { beep(659, 0.2, 'sine', 0.09); beep(988, 0.3, 'sine', 0.09); }
  else if (name === 'lamp') beep(1046, 0.18, 'sine', 0.09);
  else if (name === 'win') [523, 659, 784, 1046].forEach((f, i) =>
    setTimeout(() => beep(f, 0.4, 'sine', 0.1), i * 150));
}

/* ---- keyboard ---- */
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'brake',
};
window.addEventListener('keydown', (ev) => {
  ensureAudio();
  if (KEYMAP[ev.code]) { input[KEYMAP[ev.code]] = true; ev.preventDefault(); return; }
  if (ev.repeat) return;
  if (ev.code === 'KeyE' && !input.mapOpen && !input.paused) {
    const action = nearestAction();
    if (action) {
      const gatesBefore = gatesDone(), crewBefore = crewDone();
      action.run();
      if (crewDone() > crewBefore) sfx('crew');
      if (gatesDone() > gatesBefore) sfx('gate');
      announce();
    }
  } else if (ev.code === 'KeyM') {
    input.mapOpen = !input.mapOpen;
  } else if (ev.code === 'Escape') {
    if (input.mapOpen) input.mapOpen = false;
    else input.paused = !input.paused;
  } else if (ev.code === 'KeyR') {
    recoverJeep();
  } else if (ev.code === 'KeyN') {
    if (S.phase === 'won' || input.paused) { newOperation(); input.paused = false; }
    else say('Press N again from pause (Esc) to restart the operation.');
  } else if (ev.code === 'Digit0') {
    soundOn = !soundOn;
    say('Sound ' + (soundOn ? 'on' : 'off') + '.');
  }
});
window.addEventListener('keyup', (ev) => {
  if (KEYMAP[ev.code]) input[KEYMAP[ev.code]] = false;
});
window.addEventListener('blur', () => {
  input.up = input.down = input.left = input.right = input.brake = false;
  input.aiming = false;
  if (S.phase !== 'won') input.paused = true;
});
function recoverJeep() {
  /* Hold-free recovery: put the jeep back on the nearest road point. */
  const j = S.jeep;
  const candidates = [RING_CLOSED, ...BRANCHES,
    ...SHORTCUTS.filter(s => S.drained[s.basin]).map(s => s.pts)];
  let best = null;
  for (const pts of candidates) {
    const r = distToPolyline(j.x, j.y, pts);
    if (!best || r.d < best.d) best = r;
  }
  if (best) {
    j.x = best.x; j.y = best.y; j.vx = j.vy = 0;
    if (S.player.inJeep) { S.player.x = j.x; S.player.y = j.y; }
    say('Jeep recovered to the road.');
  }
}

/* ---- mouse: aim with right button, pulse with left ---- */
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener('mousemove', (ev) => {
  input.mouseX = ev.clientX; input.mouseY = ev.clientY;
});
canvas.addEventListener('mousedown', (ev) => {
  ensureAudio();
  input.mouseX = ev.clientX; input.mouseY = ev.clientY;
  if (input.mapOpen) { pinFromMapClick(ev.clientX, ev.clientY); return; }
  if (input.paused) return;
  if (ev.button === 2) input.aiming = true;
  if (ev.button === 0) {
    const [wx, wy] = screenToWorld(ev.clientX, ev.clientY);
    const gatesBefore = gatesDone();
    const hit = firePulse(wx, wy);
    sfx(hit ? 'hit' : 'miss');
    if (gatesDone() > gatesBefore) sfx('gate');
    announce();
  }
});
window.addEventListener('mouseup', (ev) => {
  if (ev.button === 2) input.aiming = false;
});
function pinFromMapClick(mx, my) {
  if (!input_mapRect) return;
  const { x, y, w, h } = input_mapRect;
  const wx = (mx - x) / w * WORLD_W, wy = (my - y) / h * WORLD_H;
  let best = null, bd = 1e9;
  for (const lm of LANDMARK_LIST) {
    const d = Math.hypot(wx - lm.x, wy - lm.y);
    if (d < bd) { bd = d; best = lm; }
  }
  if (best && bd < 26) {
    S.pin = objectiveDone(best.id) ? null : best.id;
    say(S.pin ? 'Pinned: ' + objectiveText(best.id) : best.name + ' is already done.');
    input.mapOpen = false;
  }
}
function announce() {
  statusEl.textContent = currentObjective().text +
    '. Gates ' + gatesDone() + ' of 3, crew ' + crewDone() + ' of 3.';
}

/* ---- screenshot staging: positions a player can reach in normal play,
   used only to frame the four submission shots (same idea as the kit
   starter's ?shot= states). Rendering is the ordinary game frame. ---- */
function stageShot(name) {
  if (name === '1') {
    S.player.x = 98; S.player.y = 159; S.player.dir = 0;
    S.jeep.x = 104; S.jeep.y = 159; S.jeep.angle = 0;
    cam.x = 106; cam.y = 152; cam.scale = 23;
    S.pin = 'A';
    say('Hold Right-click to aim, Left-click to pulse the training reflector.', 30);
  } else if (name === '2') {
    S.drained[0] = true; S.reflectorsHit[0] = S.reflectorsHit[1] = true;
    S.player.inJeep = true;
    S.jeep.x = 162; S.jeep.y = 228; S.jeep.angle = Math.PI / 2;
    S.player.x = 162; S.player.y = 228;
    cam.x = 162; cam.y = 230; cam.scale = 16.5;
  } else if (name === '3') {
    S.drained[0] = S.drained[1] = true;
    [0, 1, 2, 3].forEach(i => { S.reflectorsHit[i] = true; });
    S.reflectorsHit[4] = S.reflectorsHit[5] = true;
    S.gateOrderNext = 3;
    S.crew[0] = true;
    S.player.x = 372; S.player.y = 118; S.player.dir = -0.35;
    S.jeep.x = 366; S.jeep.y = 114; S.jeep.angle = 0.4;
    S.pin = 'C';
    cam.x = 384; cam.y = 112; cam.scale = 23;
    input.aiming = true;
    input.aimWorld = { x: 390, y: 108 };
  } else if (name === '4') {
    S.drained = [true, true, true];
    S.reflectorsHit = REFLECTORS.map(() => true);
    S.crew = [true, true, true];
    S.lampIndex = 6;
    S.phase = 'flare';
    S.player.x = 98; S.player.y = 163; S.player.dir = 0;
    S.jeep.x = 104; S.jeep.y = 159; S.jeep.angle = 0;
    cam.x = 106; cam.y = 152; cam.scale = 23;
  }
  S.bannerT = 0;
}

/* ---- boot and loop ---- */
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) {
  stageShot(shotParam);
} else if (loadGame()) {
  say('Operation resumed. Press M for the map, N in pause for a new operation.', 6);
} else {
  say('Drain the West Basin, rescue the crew, light Runway 09. Press M for the map.', 8);
}
announce();

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let lastLamp = 0, lastPhase = S.phase;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  if (!input.paused && !input.mapOpen) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard++ < 8) {
      stepSim(STEP, input);
      accumulator -= STEP;
    }
    if (guard >= 8) accumulator = 0;
    updateCamera(dt);
    if (S.lampIndex > lastLamp) { sfx('lamp'); lastLamp = S.lampIndex; }
    if (S.phase === 'won' && lastPhase !== 'won') sfx('win');
    lastPhase = S.phase;
  }
  renderFrame(ctx, input, now / 1000);
}
requestAnimationFrame(frame);

/* Exposed for local play-testing in the console. */
window.SURUT = { get state() { return S; }, stageShot, newOperation };
