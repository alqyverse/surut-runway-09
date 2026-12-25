'use strict';
/* SURUT / Runway 09 — world definition for Pulau Sela.
   One island, 540 x 304 tiles, origin top-left, x east, y south.
   Everything static lives here; run state lives in sim.js. */

const WORLD_W = 540, WORLD_H = 304;

/* The eight landmarks. kind decides the silhouette render.js draws. */
const LANDMARKS = {
  H: { id: 'H', x: 98,  y: 152, name: 'Apron 09',        kind: 'apron' },
  A: { id: 'A', x: 162, y: 116, name: 'Kincir Bakau',    kind: 'gate', gate: 0 },
  G: { id: 'G', x: 162, y: 238, name: 'Desa Garam',      kind: 'crew', crew: 0 },
  B: { id: 'B', x: 270, y: 188, name: 'Bendungan Kembar', kind: 'gate', gate: 1 },
  N: { id: 'N', x: 270, y: 42,  name: 'Radar Puncak',    kind: 'crew', crew: 1 },
  C: { id: 'C', x: 378, y: 116, name: 'Derek Merah',     kind: 'gate', gate: 2 },
  F: { id: 'F', x: 378, y: 238, name: 'Pasar Rakit',     kind: 'crew', crew: 2 },
  T: { id: 'T', x: 442, y: 152, name: 'Suar Timur',      kind: 'lighthouse' },
};
const LANDMARK_LIST = Object.values(LANDMARKS);

/* Three flooded basins side by side; draining one opens its shortcut
   road and its slice of the runway. */
const BASINS = [
  { id: 0, name: 'West Basin',  x0: 108, x1: 216, roadX: 162, gate: 'A', crew: 'G' },
  { id: 1, name: 'Twin Basin',  x0: 216, x1: 324, roadX: 270, gate: 'B', crew: 'N' },
  { id: 2, name: 'East Basin',  x0: 324, x1: 432, roadX: 378, gate: 'C', crew: 'F' },
];
const BASIN_Y0 = 120, BASIN_Y1 = 184;
const RUNWAY = { x0: 92, x1: 448, y: 152, half: 7.5 };

/* Permanent ring road centre-line plus three access branches.
   Points are [x, y, nodeId?]; named points join the route graph. */
const RING = [
  [98, 152, 'H'], [76, 112], [104, 76], [162, 66, 'J1'], [204, 54],
  [270, 42, 'N'], [324, 50], [378, 66, 'J2'], [436, 74], [464, 112],
  [442, 152, 'T'], [464, 192], [436, 230], [378, 238, 'F'], [324, 254],
  [270, 262, 'J3'], [204, 250], [162, 238, 'G'], [104, 228], [76, 192],
];
const BRANCHES = [
  [[162, 66, 'J1'], [162, 116, 'A']],
  [[270, 262, 'J3'], [270, 188, 'B']],
  [[378, 66, 'J2'], [378, 116, 'C']],
];
/* Shortcut roads that appear when their basin drains. */
const SHORTCUTS = [
  { basin: 0, pts: [[162, 116, 'A'], [162, 152, 'RW'], [162, 238, 'G']] },
  { basin: 1, pts: [[270, 188, 'B'], [270, 152, 'RM'], [270, 42, 'N']] },
  { basin: 2, pts: [[378, 116, 'C'], [378, 152, 'RE'], [378, 238, 'F']] },
];
/* Runway segments between apron, junctions and the lighthouse. */
const RUNWAY_EDGES = [
  { a: 'H', b: 'RW', needs: [0] }, { a: 'RW', b: 'RM', needs: [0, 1] },
  { a: 'RM', b: 'RE', needs: [1, 2] }, { a: 'RE', b: 'T', needs: [2] },
];
const GRAPH_NODES = {};
for (const lm of LANDMARK_LIST) GRAPH_NODES[lm.id] = { x: lm.x, y: lm.y };
Object.assign(GRAPH_NODES, {
  J1: { x: 162, y: 66 }, J2: { x: 378, y: 66 }, J3: { x: 270, y: 262 },
  RW: { x: 162, y: 152 }, RM: { x: 270, y: 152 }, RE: { x: 378, y: 152 },
});

/* Crew waiting to be picked up, and what each one grants. */
const CREW = [
  { id: 0, name: 'Engineer', at: 'G', x: 166, y: 233, color: '#e4572e',
    bonus: 'Signal tolerance up — reflectors are easier to hit.' },
  { id: 1, name: 'Navigator', at: 'N', x: 275, y: 47, color: '#2e86ab',
    bonus: 'Supply crates now show on the map.' },
  { id: 2, name: 'Driver', at: 'F', x: 383, y: 233, color: '#7b5ea7',
    bonus: 'Mud traction — the jeep keeps its speed off-road.' },
];

/* Signal reflectors per gate. A: two sides of a crate stack.
   B: timed windows between turbine blades. C: numbered order. */
const REFLECTORS = [
  { gate: 0, x: 155, y: 110 }, { gate: 0, x: 170, y: 110 },
  { gate: 1, x: 262, y: 182, timed: 0 }, { gate: 1, x: 279, y: 182, timed: 2.2 },
  { gate: 2, x: 368, y: 108, order: 1 }, { gate: 2, x: 379, y: 104, order: 2 },
  { gate: 2, x: 390, y: 108, order: 3 },
];
/* Crates that block line of sight at the west gate. */
const BLOCKERS = [
  { x: 162, y: 111, r: 2.6 }, { x: 159, y: 114, r: 2.0 }, { x: 165, y: 114, r: 2.0 },
];

/* Six supply crates off the main road; two carry a searchlight. */
const CRATES = [
  { x: 120, y: 92, lamp: true }, { x: 214, y: 96, lamp: false },
  { x: 232, y: 222, lamp: false }, { x: 312, y: 96, lamp: true },
  { x: 420, y: 206, lamp: false }, { x: 128, y: 206, lamp: false },
];

/* Inspection lamps, driven westward from the lighthouse. */
const LAMPS = [
  { x: 408, y: 156 }, { x: 354, y: 148 }, { x: 300, y: 156 },
  { x: 246, y: 148 }, { x: 192, y: 156 }, { x: 138, y: 148 },
];
const PARK = { x: 104, y: 159 };
const FLARE = { x: 98, y: 166 };

/* Deterministic decoration: same island every load. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Island outline: a noisy ellipse. landFactor < 1 is dry land. */
function landFactor(x, y) {
  const dx = (x - 270) / 252, dy = (y - 152) / 138;
  const ang = Math.atan2(dy, dx);
  const wobble = 1 + 0.045 * Math.sin(ang * 5 + 1.3) + 0.03 * Math.sin(ang * 9 + 4.0)
                   + 0.02 * Math.sin(ang * 14 + 0.7);
  return Math.sqrt(dx * dx + dy * dy) * wobble;
}
function isLand(x, y) { return landFactor(x, y) < 1; }

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  let t = ((px - ax) * vx + (py - ay) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + vx * t, cy = ay + vy * t;
  return { d: Math.hypot(px - cx, py - cy), x: cx, y: cy, t };
}
function distToPolyline(x, y, pts) {
  let best = { d: 1e9, x, y };
  for (let i = 0; i < pts.length - 1; i++) {
    const r = distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (r.d < best.d) best = r;
  }
  return best;
}
const RING_CLOSED = RING.concat([RING[0]]);
function onPermanentRoad(x, y) {
  if (distToPolyline(x, y, RING_CLOSED).d < 3.4) return true;
  for (const b of BRANCHES) if (distToPolyline(x, y, b).d < 3.4) return true;
  return false;
}
function basinAt(x, y) {
  if (y < BASIN_Y0 || y > BASIN_Y1) return -1;
  for (const b of BASINS) if (x >= b.x0 && x < b.x1) return b.id;
  return -1;
}
function onRunway(x, y) {
  return x >= RUNWAY.x0 && x <= RUNWAY.x1 && Math.abs(y - RUNWAY.y) <= RUNWAY.half;
}
function onShortcut(x, y, drained) {
  for (const s of SHORTCUTS) {
    if (drained[s.basin] && distToPolyline(x, y, s.pts).d < 3.4) return true;
  }
  return false;
}
/* Surface under a point: 'sea' | 'flood' | 'road' | 'runway' | 'mud' | 'land'.
   Flood and sea are solid; mud slows the jeep. */
function surfaceAt(x, y, drained) {
  if (!isLand(x, y)) return 'sea';
  const b = basinAt(x, y);
  if (b >= 0 && !drained[b]) {
    if (onPermanentRoad(x, y)) return 'road';
    return 'flood';
  }
  if (onRunway(x, y)) return 'runway';
  if (onPermanentRoad(x, y) || onShortcut(x, y, drained)) return 'road';
  if (b >= 0 && drained[b]) return 'mud';
  return 'land';
}
function isSolid(x, y, drained) {
  const s = surfaceAt(x, y, drained);
  return s === 'sea' || s === 'flood';
}

/* Houses and props with simple circular collision, placed by hand
   beside the road so driving lines stay clear. */
const BUILDINGS = [
  { x: 88, y: 140, w: 14, h: 9, kind: 'hangar', color: '#2e6f8e' },
  { x: 150, y: 246, w: 7, h: 5, kind: 'house', color: '#b5542f' },
  { x: 174, y: 247, w: 7, h: 5, kind: 'house', color: '#c96f3b' },
  { x: 152, y: 232, w: 6, h: 5, kind: 'house', color: '#a84a2a' },
  { x: 366, y: 247, w: 7, h: 5, kind: 'stall', color: '#d1495b' },
  { x: 390, y: 247, w: 7, h: 5, kind: 'stall', color: '#2e86ab' },
  { x: 360, y: 231, w: 6, h: 5, kind: 'stall', color: '#e9a13b' },
  { x: 258, y: 36, w: 6, h: 5, kind: 'hut', color: '#5b7a5e' },
  { x: 442, y: 140, w: 5, h: 5, kind: 'hut', color: '#8a5a3b' },
];
function buildingAt(x, y) {
  for (const b of BUILDINGS) {
    if (Math.abs(x - b.x) < b.w / 2 + 0.4 && Math.abs(y - b.y) < b.h / 2 + 0.4) return b;
  }
  return null;
}

/* Seeded vegetation and rocks, kept off roads, basins and landmarks. */
const DECOR = (() => {
  const rnd = mulberry32(20261226);
  const items = [];
  let guard = 0;
  while (items.length < 1100 && guard++ < 30000) {
    const x = 20 + rnd() * 500, y = 16 + rnd() * 272;
    if (landFactor(x, y) > 0.94) continue;
    if (basinAt(x, y) >= 0 || onRunway(x, y)) continue;
    if (onPermanentRoad(x, y)) continue;
    let nearLm = false;
    for (const lm of LANDMARK_LIST) if (Math.hypot(x - lm.x, y - lm.y) < 11) nearLm = true;
    if (nearLm || buildingAt(x, y)) continue;
    const zone = x < 216 && y < 152 ? 'mangrove' : x > 330 && y < 152 ? 'rust'
      : x < 216 ? 'salt' : 'grass';
    const roll = rnd();
    const kind = zone === 'salt' && roll < 0.5 ? 'saltpile'
      : roll < 0.62 ? 'tree' : roll < 0.8 ? 'bush' : roll < 0.92 ? 'rock' : 'banana';
    items.push({ x, y, kind, s: 0.75 + rnd() * 0.7, v: rnd() });
  }
  return items;
})();

/* Route graph edges, rebuilt from the drained bitmask so the minimap,
   collision and navigation can never disagree. */
function graphEdges(drained) {
  const edges = [];
  const add = (a, b) => {
    const A = GRAPH_NODES[a], B = GRAPH_NODES[b];
    edges.push({ a, b, w: Math.hypot(A.x - B.x, A.y - B.y) });
  };
  const ringIds = ['H', 'J1', 'N', 'J2', 'T', 'F', 'J3', 'G'];
  for (let i = 0; i < ringIds.length; i++) add(ringIds[i], ringIds[(i + 1) % ringIds.length]);
  add('J1', 'A'); add('J3', 'B'); add('J2', 'C');
  for (const s of SHORTCUTS) {
    if (!drained[s.basin]) continue;
    add(s.pts[0][2], s.pts[1][2]); add(s.pts[1][2], s.pts[2][2]);
  }
  for (const e of RUNWAY_EDGES) if (e.needs.every(n => drained[n])) add(e.a, e.b);
  return edges;
}
/* Dijkstra over the small graph; returns node ids from `from` to `to`. */
function findRoute(from, to, drained) {
  if (from === to) return [from];
  const edges = graphEdges(drained);
  const dist = { [from]: 0 }, prev = {}, open = new Set(Object.keys(GRAPH_NODES));
  while (open.size) {
    let u = null, best = Infinity;
    for (const id of open) if ((dist[id] ?? Infinity) < best) { best = dist[id]; u = id; }
    if (u === null) break;
    open.delete(u);
    if (u === to) break;
    for (const e of edges) {
      const v = e.a === u ? e.b : e.b === u ? e.a : null;
      if (!v || !open.has(v)) continue;
      const nd = dist[u] + e.w;
      if (nd < (dist[v] ?? Infinity)) { dist[v] = nd; prev[v] = u; }
    }
  }
  if (dist[to] === undefined) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path;
}
function nearestNode(x, y) {
  let best = 'H', bd = 1e9;
  for (const [id, n] of Object.entries(GRAPH_NODES)) {
    const d = Math.hypot(x - n.x, y - n.y);
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}
