'use strict';
/* SURUT / Runway 09 — simulation and mission state.
   Fixed-step updates; render.js only reads this state. */

const SAVE_KEY = 'surut-runway09-v1';

function freshState() {
  return {
    phase: 'explore',           // explore | inspect | flare | takeoff | won | free
    time: 0,                    // seconds since the operation started
    player: { x: 98, y: 159, dir: 0, moving: false, inJeep: false },
    jeep: { x: 104, y: 159, vx: 0, vy: 0, angle: 0, speed: 0 },
    drained: [false, false, false],
    drainAnim: [-1, -1, -1],    // seconds since each gate opened
    reflectorsHit: REFLECTORS.map(() => false),
    gateOrderNext: 1,           // next numbered reflector at gate C
    crew: [false, false, false],
    crates: CRATES.map(() => false),
    shots: 0, misses: 0,
    pin: null,                  // landmark id chosen on the map
    lampIndex: 0, inspectTime: 0,
    plane: { x: 96, y: 152, vx: 0, gone: false },
    message: '', messageT: 0,
    pulse: null,                // {x0,y0,x1,y1,t,hit} last signal shot
    banner: '', bannerT: 0,
    best: null,
  };
}

let S = freshState();

function gatesDone() { return S.drained.filter(Boolean).length; }
function crewDone() { return S.crew.filter(Boolean).length; }
function cratesDone() { return S.crates.filter(Boolean).length; }
function searchlights() {
  return CRATES.filter((c, i) => c.lamp && S.crates[i]).length;
}
function say(text, seconds) { S.message = text; S.messageT = seconds || 4; }
function banner(text) { S.banner = text; S.bannerT = 3.2; }

/* Suggested objective order; the player may ignore it freely. */
const SUGGESTED = ['A', 'G', 'B', 'N', 'C', 'F', 'T'];
function objectiveDone(id) {
  const lm = LANDMARKS[id];
  if (lm.kind === 'gate') return S.drained[lm.gate];
  if (lm.kind === 'crew') return S.crew[lm.crew];
  if (id === 'T') return gatesDone() === 3 && crewDone() === 3;
  return true;
}
function currentObjective() {
  if (S.phase === 'inspect') return { id: 'H', text: 'Light the runway lamps — drive west' };
  if (S.phase === 'flare') return { id: 'H', text: 'Fire the green flare at Apron 09' };
  if (S.phase === 'takeoff') return { id: 'T', text: 'Clear for takeoff' };
  if (S.phase === 'won' || S.phase === 'free') return { id: 'H', text: 'Crew safe — free roam (N: new operation)' };
  if (gatesDone() === 3 && crewDone() === 3)
    return { id: 'T', text: 'Start the inspection at Suar Timur' };
  if (S.pin && !objectiveDone(S.pin)) {
    const lm = LANDMARKS[S.pin];
    return { id: S.pin, text: objectiveText(S.pin), pinned: true };
  }
  for (const id of SUGGESTED) if (!objectiveDone(id)) return { id, text: objectiveText(id) };
  return { id: 'T', text: 'Start the inspection at Suar Timur' };
}
function objectiveText(id) {
  const lm = LANDMARKS[id];
  if (lm.kind === 'gate') return 'Drain ' + BASINS[lm.gate].name + ' — ' + lm.name;
  if (lm.kind === 'crew') return 'Pick up ' + CREW[lm.crew].name + ' — ' + lm.name;
  return lm.name;
}

/* ---- movement with sliding collision ---- */
function tryMove(ent, dx, dy, radius) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.35));
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps, sy = dy / steps;
    if (canStand(ent.x + sx, ent.y, radius)) ent.x += sx;
    if (canStand(ent.x, ent.y + sy, radius)) ent.y += sy;
  }
}
function canStand(x, y, radius) {
  const r = radius || 0.45;
  const pts = [[x, y], [x + r, y], [x - r, y], [x, y + r], [x, y - r]];
  for (const [px, py] of pts) {
    if (isSolid(px, py, S.drained)) return false;
    if (buildingAt(px, py)) return false;
  }
  return true;
}

const WALK_SPEED = 7.2;
const JEEP_MAX = 19;

function updatePlayer(dt, input) {
  const p = S.player;
  if (p.inJeep) return;
  let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const len = Math.hypot(mx, my);
  p.moving = len > 0;
  if (len > 0) {
    mx /= len; my /= len;
    p.dir = Math.atan2(my, mx);
    const surf = surfaceAt(p.x, p.y, S.drained);
    const speed = WALK_SPEED * (surf === 'mud' ? 0.62 : surf === 'land' ? 0.85 : 1);
    tryMove(p, mx * speed * dt, my * speed * dt, 0.45);
  }
}

function updateJeep(dt, input) {
  const j = S.jeep, p = S.player;
  if (p.inJeep) {
    let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const len = Math.hypot(mx, my);
    const surf = surfaceAt(j.x, j.y, S.drained);
    let max = JEEP_MAX;
    if (surf === 'mud') max *= S.crew[2] ? 0.85 : 0.45;
    else if (surf === 'land') max *= S.crew[2] ? 0.8 : 0.58;
    if (len > 0) {
      mx /= len; my /= len;
      const accel = 26;
      j.vx += mx * accel * dt;
      j.vy += my * accel * dt;
    }
    const drag = input.brake ? 3.2 : 0.55;
    const damp = Math.exp(-drag * dt);
    j.vx *= damp; j.vy *= damp;
    const sp = Math.hypot(j.vx, j.vy);
    if (sp > max) { j.vx *= max / sp; j.vy *= max / sp; }
    if (sp > 0.4) {
      const target = Math.atan2(j.vy, j.vx);
      let diff = target - j.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      j.angle += diff * Math.min(1, dt * 7);
    }
  } else {
    j.vx *= Math.exp(-2.5 * dt); j.vy *= Math.exp(-2.5 * dt);
  }
  tryMove(j, j.vx * dt, j.vy * dt, 0.85);
  j.speed = Math.hypot(j.vx, j.vy);
  if (p.inJeep) { p.x = j.x; p.y = j.y; p.dir = j.angle; }
}

/* ---- signal pulse ---- */
function reflectorOpen(ref, t) {
  if (ref.timed === undefined) return true;
  const cycle = (t + ref.timed) % 4.4;
  return cycle < 1.6;               // bright window between turbine blades
}
function lineBlocked(x0, y0, x1, y1) {
  for (const b of BLOCKERS) {
    if (distToSegment(b.x, b.y, x0, y0, x1, y1).d < b.r) return true;
  }
  return false;
}
/* Fire from the operator toward a world point. Returns true on a hit. */
function firePulse(tx, ty) {
  const p = S.player;
  if (p.inJeep) { say('Step out of the jeep to aim the signal.'); return false; }
  S.shots++;
  const reach = 26;
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy) || 1;
  const ex = p.x + dx / d * Math.min(d, reach);
  const ey = p.y + dy / d * Math.min(d, reach);
  p.dir = Math.atan2(dy, dx);
  const tolerance = (S.crew[0] ? 2.6 : 1.8) + searchlights() * 0.5;
  let hitIndex = -1, hitDist = 1e9;
  REFLECTORS.forEach((ref, i) => {
    if (S.reflectorsHit[i] || S.drained[ref.gate]) return;
    const dd = Math.hypot(tx - ref.x, ty - ref.y);
    if (dd < tolerance && dd < hitDist && Math.hypot(ref.x - p.x, ref.y - p.y) <= reach + 2) {
      hitIndex = i; hitDist = dd;
    }
  });
  S.pulse = { x0: p.x, y0: p.y - 0.6, x1: ex, y1: ey - 0.6, t: 0, hit: hitIndex >= 0 };
  if (hitIndex < 0) { S.misses++; return false; }
  const ref = REFLECTORS[hitIndex];
  if (lineBlocked(p.x, p.y, ref.x, ref.y)) {
    S.misses++; say('Crates block the signal — move to the other side.'); return false;
  }
  if (!reflectorOpen(ref, S.time)) {
    S.misses++; say('Turbine blades cover it — wait for the bright window.'); return false;
  }
  if (ref.order !== undefined && ref.order !== S.gateOrderNext) {
    S.misses++;
    say('Wrong order — follow the numbered cables: ' + S.gateOrderNext + ' next.');
    return false;
  }
  S.reflectorsHit[hitIndex] = true;
  if (ref.order !== undefined) S.gateOrderNext++;
  const gateRefs = REFLECTORS.map((r, i) => [r, i]).filter(([r]) => r.gate === ref.gate);
  const lit = gateRefs.filter(([, i]) => S.reflectorsHit[i]).length;
  if (lit === gateRefs.length) openGate(ref.gate);
  else say('Reflector lit (' + lit + '/' + gateRefs.length + ') at ' + LANDMARKS[BASINS[ref.gate].gate].name + '.');
  saveGame();
  return true;
}
function openGate(gate) {
  S.drained[gate] = true;
  S.drainAnim[gate] = 0;
  banner(BASINS[gate].name + ' drained — shortcut open!');
  say('The water pulls back. ' + BASINS[gate].gate + '–' + BASINS[gate].crew +
      ' road and the runway slice are dry.', 6);
  if (S.pin && objectiveDone(S.pin)) S.pin = null;
  saveGame();
}

/* ---- context action (E) ---- */
function nearestAction() {
  const p = S.player, j = S.jeep;
  const near = (x, y, r) => Math.hypot(p.x - x, p.y - y) < r;
  if (S.phase === 'flare' && !p.inJeep && near(FLARE.x, FLARE.y, 4))
    return { label: 'Fire the green flare', run: fireFlare };
  if (S.phase === 'explore' && gatesDone() === 3 && crewDone() === 3 &&
      near(LANDMARKS.T.x, LANDMARKS.T.y, 7))
    return { label: 'Start runway inspection (90 s)', run: startInspection };
  for (const c of CREW) {
    if (!S.crew[c.id] && near(c.x, c.y, 5.5)) {
      if (p.inJeep || Math.hypot(j.x - c.x, j.y - c.y) < 8)
        return { label: 'Pick up ' + c.name, run: () => pickUpCrew(c) };
      return { label: c.name + ' needs the jeep nearby', run: () =>
        say('Bring the jeep close, then press E to pick up the ' + c.name + '.') };
    }
  }
  for (let i = 0; i < CRATES.length; i++) {
    if (!S.crates[i] && !p.inJeep && near(CRATES[i].x, CRATES[i].y, 2.6))
      return { label: 'Open supply crate', run: () => openCrate(i) };
  }
  if (p.inJeep) {
    if (j.speed < 2.5) return { label: 'Step out of the jeep', run: exitJeep };
    return { label: 'Brake to a stop to step out', run: () => say('Hold Space to brake first.') };
  }
  if (near(j.x, j.y, 3.6)) return { label: 'Drive the jeep', run: enterJeep };
  for (const lm of LANDMARK_LIST) {
    if (near(lm.x, lm.y, 8) && Math.hypot(j.x - lm.x, j.y - lm.y) > 14)
      return { label: 'Call the jeep to ' + lm.name, run: () => callJeep(lm) };
  }
  return null;
}
function enterJeep() { S.player.inJeep = true; say('WASD drive · Space brake · E step out.'); }
function exitJeep() {
  const j = S.jeep, p = S.player;
  const spots = [[0, 2.6], [0, -2.6], [2.6, 0], [-2.6, 0], [2, 2], [-2, 2]];
  for (const [ox, oy] of spots) {
    if (canStand(j.x + ox, j.y + oy, 0.45)) {
      p.x = j.x + ox; p.y = j.y + oy; p.inJeep = false; return;
    }
  }
  say('No dry ground beside the jeep here.');
}
function callJeep(lm) {
  S.jeep.x = lm.x + 3; S.jeep.y = lm.y + 4;
  S.jeep.vx = S.jeep.vy = 0;
  say('Jeep called to ' + lm.name + '.');
}
function pickUpCrew(c) {
  S.crew[c.id] = true;
  banner(c.name + ' aboard (' + crewDone() + '/3)');
  say(c.bonus, 6);
  if (S.pin && objectiveDone(S.pin)) S.pin = null;
  saveGame();
}
function openCrate(i) {
  S.crates[i] = true;
  banner('Supply crate ' + cratesDone() + '/6');
  say(CRATES[i].lamp
    ? 'Searchlight fitted — reflectors glow brighter and aim forgives more.'
    : 'Rescue livery stripe added to the jeep.', 5);
  saveGame();
}

/* ---- inspection and departure ---- */
function startInspection() {
  S.phase = 'inspect';
  S.lampIndex = 0;
  S.inspectTime = 90;
  banner('Inspection — light 6 lamps, park at Apron 09');
  say('Drive west along the runway. Each lamp must light in order.', 6);
}
function updateInspection(dt) {
  if (S.phase !== 'inspect') return;
  S.inspectTime -= dt;
  const j = S.jeep;
  if (S.lampIndex < LAMPS.length) {
    const lamp = LAMPS[S.lampIndex];
    if (S.player.inJeep && Math.hypot(j.x - lamp.x, j.y - lamp.y) < 5.5) {
      S.lampIndex++;
      say('Lamp ' + S.lampIndex + '/6 lit.', 2.5);
      if (S.lampIndex === LAMPS.length) say('All lamps lit — park at Apron 09 and step out.', 5);
    }
  } else if (S.player.inJeep && j.speed < 2 && Math.hypot(j.x - PARK.x, j.y - PARK.y) < 6) {
    S.phase = 'flare';
    banner('Parked — crew board the plane');
    say('Step out and fire the green flare south of the apron.', 6);
    saveGame();
  }
  if (S.inspectTime <= 0 && S.phase === 'inspect') {
    S.phase = 'explore';
    S.lampIndex = 0;
    banner('Inspection timed out');
    say('No harm done. Return to Suar Timur and start again when ready.', 6);
  }
}
function fireFlare() {
  S.phase = 'takeoff';
  S.plane.vx = 0;
  banner('Clear for takeoff!');
  say('The last plane rolls east down Runway 09.', 6);
}
function updatePlane(dt) {
  if (S.phase !== 'takeoff') return;
  const pl = S.plane;
  pl.vx = Math.min(46, pl.vx + 11 * dt);
  pl.x += pl.vx * dt;
  if (pl.x > 470 && !pl.gone) {
    pl.gone = true;
    S.phase = 'won';
    const mins = Math.floor(S.time / 60), secs = Math.floor(S.time % 60);
    if (!S.best || S.time < S.best) S.best = S.time;
    banner('3/3 crew safe — ' + mins + ':' + String(secs).padStart(2, '0'));
    say('Pulau Sela is quiet again. Free roam, hunt the crates, or press N for a new operation.', 9);
    saveGame();
  }
}

/* ---- main step ---- */
function stepSim(dt, input) {
  S.time += dt;
  if (S.messageT > 0) S.messageT -= dt;
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.pulse) { S.pulse.t += dt; if (S.pulse.t > 0.45) S.pulse = null; }
  for (let i = 0; i < 3; i++) if (S.drainAnim[i] >= 0) S.drainAnim[i] += dt;
  updatePlayer(dt, input);
  updateJeep(dt, input);
  updateInspection(dt);
  updatePlane(dt);
  if (S.pin && objectiveDone(S.pin)) S.pin = null;
}

/* ---- persistence (best-effort; the game runs fine without it) ---- */
function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      drained: S.drained, reflectorsHit: S.reflectorsHit,
      gateOrderNext: S.gateOrderNext, crew: S.crew, crates: S.crates,
      shots: S.shots, misses: S.misses, best: S.best,
      px: S.player.x, py: S.player.y, jx: S.jeep.x, jy: S.jeep.y,
      phase: S.phase === 'inspect' ? 'explore' : S.phase,
      lampIndex: S.lampIndex,
    }));
  } catch (e) { /* storage unavailable: keep playing in memory */ }
}
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!Array.isArray(d.drained) || d.drained.length !== 3) return false;
    S.drained = d.drained.map(Boolean);
    S.reflectorsHit = REFLECTORS.map((_, i) => !!(d.reflectorsHit || [])[i]);
    S.gateOrderNext = d.gateOrderNext || 1;
    S.crew = [0, 1, 2].map(i => !!(d.crew || [])[i]);
    S.crates = CRATES.map((_, i) => !!(d.crates || [])[i]);
    S.shots = d.shots || 0; S.misses = d.misses || 0; S.best = d.best || null;
    if (canStand(d.px, d.py, 0.45)) { S.player.x = d.px; S.player.y = d.py; }
    if (canStand(d.jx, d.jy, 0.85)) { S.jeep.x = d.jx; S.jeep.y = d.jy; }
    if (['explore', 'flare', 'free'].includes(d.phase)) S.phase = d.phase;
    S.lampIndex = d.lampIndex || 0;
    return true;
  } catch (e) { return false; }
}
function newOperation() {
  const best = S.best;
  S = freshState();
  S.best = best;
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  say('New operation. Drain the West Basin or pick your own route — press M for the map.', 7);
}
