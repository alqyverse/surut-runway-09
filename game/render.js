'use strict';
/* SURUT / Runway 09 — Canvas 2D renderer.
   Orthographic diorama: north up, south faces of buildings visible,
   sunlight from the upper left, blue shadows to the lower right. */

const PAL = {
  seaDeep: '#103746', sea: '#17586e', flood: '#13859a', floodHi: '#2fa8bc',
  mangrove: '#508364', grass: '#79a86b', grassDry: '#a9b06b', salt: '#f1deaf',
  rust: '#bf6344', rustDry: '#d08a54', sand: '#e8d29a', road: '#e6dcc3',
  roadEdge: '#b8a888', runway: '#273944', mud: '#8a7a5c', mudDark: '#6f6046',
  yellow: '#ffd041', vermilion: '#d63a2a', ivory: '#f4ead2', ink: '#12262f',
};

const cam = { x: 103, y: 153, scale: 23 };
let viewW = 1280, viewH = 720;

function worldToScreen(x, y) {
  return [(x - cam.x) * cam.scale + viewW / 2, (y - cam.y) * cam.scale + viewH / 2];
}
function screenToWorld(sx, sy) {
  return [(sx - viewW / 2) / cam.scale + cam.x, (sy - viewH / 2) / cam.scale + cam.y];
}
function updateCamera(dt) {
  const p = S.player, j = S.jeep;
  const targetScale = p.inJeep ? 16.5 : 23;
  cam.scale += (targetScale - cam.scale) * Math.min(1, dt * 2.2);
  let tx = p.x, ty = p.y;
  if (p.inJeep) { tx += j.vx * 0.35; ty += j.vy * 0.35; }
  const nearApron = Math.hypot(p.x - 103, p.y - 153) < 26 && !p.inJeep;
  if (nearApron && (S.phase === 'explore' || S.phase === 'flare' || S.phase === 'won')) {
    tx = tx * 0.35 + 103 * 0.65; ty = ty * 0.35 + 153 * 0.65;
  }
  const k = Math.min(1, dt * 3.2);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
}

/* ---------- terrain ---------- */
function zoneColor(x, y) {
  const n = Math.sin(x * 0.11 + y * 0.07) * Math.sin(x * 0.031 - y * 0.09);
  if (x < 216 && y > 184) return n > 0.25 ? '#e9d49e' : PAL.salt;       // salt flats SW
  if (x > 330 && y < 152) return n > 0.2 ? PAL.rustDry : '#c97a4e';      // rust hills NE
  if (x < 216 && y < 152) return n > 0.25 ? '#5f9470' : PAL.mangrove;    // mangrove NW
  if (y > 184) return n > 0.25 ? '#8fb573' : '#6f9d63';                  // meadow S
  return n > 0.25 ? '#86b06f' : PAL.grass;
}
function drawTerrain(ctx, t) {
  /* sea */
  const grad = ctx.createLinearGradient(0, 0, 0, viewH);
  grad.addColorStop(0, PAL.sea); grad.addColorStop(1, PAL.seaDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);
  /* island body, traced from the land factor so shore matches collision */
  const trace = (grow) => {
    ctx.beginPath();
    for (let i = 0; i <= 140; i++) {
      const ang = (i / 140) * Math.PI * 2;
      let lo = 0, hi = 1.3;
      for (let s = 0; s < 22; s++) {
        const mid = (lo + hi) / 2;
        const x = 270 + Math.cos(ang) * 252 * mid;
        const y = 152 + Math.sin(ang) * 138 * mid;
        if (landFactor(x, y) < grow) lo = mid; else hi = mid;
      }
      const x = 270 + Math.cos(ang) * 252 * lo;
      const y = 152 + Math.sin(ang) * 138 * lo;
      const [sx, sy] = worldToScreen(x, y);
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
  };
  trace(1.045); ctx.fillStyle = '#2b7a86'; ctx.fill();          // shallow shelf
  trace(1.018); ctx.fillStyle = PAL.sand; ctx.fill();           // beach
  trace(1.0);
  ctx.save(); ctx.clip();
  /* biome washes */
  const wash = (x, y, rx, ry, color) => {
    const [sx, sy] = worldToScreen(x, y);
    const wg = ctx.createRadialGradient(sx, sy, 10, sx, sy, rx * cam.scale);
    wg.addColorStop(0, color); wg.addColorStop(1, 'rgba(121,168,107,0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * cam.scale, ry * cam.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.fillStyle = PAL.grass;
  ctx.fillRect(0, 0, viewW, viewH);
  wash(130, 84, 150, 82, PAL.mangrove);
  wash(430, 82, 130, 82, '#c97a4e');
  wash(130, 232, 150, 80, PAL.salt);
  wash(400, 234, 140, 78, '#7fae6d');
  wash(270, 70, 130, 60, '#86b06f');
  /* seeded ground texture patches in view */
  const [vx0, vy0] = screenToWorld(0, 0), [vx1, vy1] = screenToWorld(viewW, viewH);
  for (let gx = Math.floor(vx0 / 9) * 9; gx < vx1; gx += 9) {
    for (let gy = Math.floor(vy0 / 9) * 9; gy < vy1; gy += 9) {
      if (!isLand(gx + 4, gy + 4) || basinAt(gx + 4, gy + 4) >= 0) continue;
      const h = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      if (h - Math.floor(h) < 0.45) continue;
      const [sx, sy] = worldToScreen(gx, gy);
      ctx.fillStyle = zoneColor(gx, gy);
      ctx.globalAlpha = 0.26;
      ctx.fillRect(sx, sy, 9 * cam.scale + 1, 9 * cam.scale + 1);
      ctx.globalAlpha = 1;
    }
  }
  drawSaltPans(ctx);
  ctx.restore();
  drawBasins(ctx, t);
  drawRoads(ctx);
  drawRunway(ctx, t);
}
function drawSaltPans(ctx) {
  ctx.strokeStyle = 'rgba(160,130,80,0.32)';
  ctx.lineWidth = Math.max(1, cam.scale * 0.09);
  for (let x = 96; x <= 216; x += 15) {
    const [ax, ay] = worldToScreen(x, 196), [bx, by] = worldToScreen(x, 268);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  for (let y = 196; y <= 268; y += 14) {
    const [ax, ay] = worldToScreen(96, y), [bx, by] = worldToScreen(216, y);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
}
function drawBasins(ctx, t) {
  for (const b of BASINS) {
    const [x0, y0] = worldToScreen(b.x0, BASIN_Y0);
    const [x1, y1] = worldToScreen(b.x1, BASIN_Y1);
    if (x1 < 0 || x0 > viewW || y1 < 0 || y0 > viewH) continue;
    if (!S.drained[b.id]) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, PAL.floodHi); g.addColorStop(0.5, PAL.flood); g.addColorStop(1, '#0f6d82');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      /* moving ripple dashes */
      ctx.strokeStyle = 'rgba(220,245,250,0.5)';
      ctx.lineWidth = Math.max(1, cam.scale * 0.07);
      for (let ry = BASIN_Y0 + 5; ry < BASIN_Y1 - 3; ry += 6) {
        for (let rx = b.x0 + 4; rx < b.x1 - 6; rx += 13) {
          const off = Math.sin(t * 1.4 + rx * 0.4 + ry) * 1.2;
          const [sx, sy] = worldToScreen(rx + off, ry);
          ctx.beginPath(); ctx.moveTo(sx, sy);
          ctx.lineTo(sx + cam.scale * 1.6, sy); ctx.stroke();
        }
      }
      /* broken reflections of the sky */
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      for (let i = 0; i < 5; i++) {
        const rx = b.x0 + 12 + i * 20 + Math.sin(t * 0.7 + i * 2.1) * 3;
        const [sx, sy] = worldToScreen(rx, BASIN_Y0 + 10 + i * 11);
        ctx.fillRect(sx, sy, cam.scale * 6, cam.scale * 0.5);
      }
    } else {
      /* drained mud with a high-water stain and the receding edge */
      ctx.fillStyle = PAL.mud;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = 'rgba(90,75,50,0.35)';
      for (let ry = BASIN_Y0 + 4; ry < BASIN_Y1; ry += 7) {
        const [sx, sy] = worldToScreen(b.x0, ry);
        ctx.fillRect(sx, sy, x1 - x0, cam.scale * 0.55);
      }
      const anim = S.drainAnim[b.id];
      if (anim >= 0 && anim < 1.4) {
        const edge = b.x0 + (b.x1 - b.x0) * Math.min(1, anim / 1.2);
        const [ex] = worldToScreen(edge, 0);
        ctx.fillStyle = 'rgba(19,133,154,0.75)';
        ctx.fillRect(ex, y0, x1 - ex, y1 - y0);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(ex - 2, y0, 3, y1 - y0);
      }
    }
    /* low levee walls */
    ctx.strokeStyle = '#7a6a4a';
    ctx.lineWidth = Math.max(2, cam.scale * 0.22);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
}
function strokePath(ctx, pts, widthTiles, color, dash) {
  ctx.strokeStyle = color;
  ctx.lineWidth = widthTiles * cam.scale;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const [sx, sy] = worldToScreen(pt[0], pt[1]);
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}
function drawRoads(ctx) {
  strokePath(ctx, RING_CLOSED, 6.6, PAL.roadEdge);
  strokePath(ctx, RING_CLOSED, 5.6, PAL.road);
  for (const b of BRANCHES) { strokePath(ctx, b, 6.6, PAL.roadEdge); strokePath(ctx, b, 5.6, PAL.road); }
  for (const s of SHORTCUTS) {
    if (!S.drained[s.basin]) continue;
    strokePath(ctx, s.pts, 6.6, PAL.roadEdge);
    strokePath(ctx, s.pts, 5.6, '#efe3c8');
  }
  /* centre dashes */
  const dash = [cam.scale * 1.1, cam.scale * 1.1];
  strokePath(ctx, RING_CLOSED, 0.22, 'rgba(140,110,70,0.8)', dash);
  for (const b of BRANCHES) strokePath(ctx, b, 0.22, 'rgba(140,110,70,0.8)', dash);
}
function drawRunway(ctx, t) {
  const [x0, y0] = worldToScreen(RUNWAY.x0, RUNWAY.y - RUNWAY.half);
  const [x1, y1] = worldToScreen(RUNWAY.x1, RUNWAY.y + RUNWAY.half);
  if (x1 < 0 || x0 > viewW) return;
  ctx.fillStyle = PAL.runway;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  /* edge lines, threshold bars and the big numbers */
  ctx.fillStyle = 'rgba(244,234,210,0.9)';
  ctx.fillRect(x0, y0 + 2, x1 - x0, Math.max(2, cam.scale * 0.16));
  ctx.fillRect(x0, y1 - Math.max(2, cam.scale * 0.16) - 2, x1 - x0, Math.max(2, cam.scale * 0.16));
  for (let i = 0; i < 4; i++) {
    const [tx] = worldToScreen(RUNWAY.x0 + 2 + i * 1.6, 0);
    ctx.fillRect(tx, y0 + cam.scale * 1.6, cam.scale * 0.8, y1 - y0 - cam.scale * 3.2);
    const [ex] = worldToScreen(RUNWAY.x1 - 3.4 - i * 1.6, 0);
    ctx.fillRect(ex, y0 + cam.scale * 1.6, cam.scale * 0.8, y1 - y0 - cam.scale * 3.2);
  }
  ctx.save();
  ctx.fillStyle = PAL.ivory;
  ctx.font = '900 ' + Math.round(cam.scale * 4.6) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const [nx, ny] = worldToScreen(113, RUNWAY.y);
  ctx.fillText('09', nx, ny);
  const [ex2, ey2] = worldToScreen(427, RUNWAY.y);
  ctx.save(); ctx.translate(ex2, ey2); ctx.rotate(Math.PI); ctx.fillText('27', 0, 0); ctx.restore();
  /* centreline dashes where dry */
  ctx.fillStyle = 'rgba(244,234,210,0.85)';
  for (let x = 124; x < 420; x += 10) {
    const b = basinAt(x, RUNWAY.y);
    if (b >= 0 && !S.drained[b]) continue;
    const [sx, sy] = worldToScreen(x, RUNWAY.y);
    ctx.fillRect(sx, sy - cam.scale * 0.14, cam.scale * 4.6, cam.scale * 0.28);
  }
  ctx.restore();
  /* flooded slices stay under water until their basin drains */
  for (const b of BASINS) {
    if (S.drained[b.id]) continue;
    const [bx0] = worldToScreen(Math.max(b.x0, RUNWAY.x0), 0);
    const [bx1] = worldToScreen(Math.min(b.x1, RUNWAY.x1), 0);
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(47,168,188,0.86)'); g.addColorStop(1, 'rgba(15,109,130,0.90)');
    ctx.fillStyle = g;
    ctx.fillRect(bx0, y0, bx1 - bx0, y1 - y0);
    ctx.strokeStyle = 'rgba(220,245,250,0.55)';
    ctx.lineWidth = Math.max(1, cam.scale * 0.07);
    for (let rx = b.x0 + 6; rx < b.x1 - 6; rx += 12) {
      const off = Math.sin(t * 1.6 + rx * 0.5) * 1.4;
      const [sx, sy] = worldToScreen(rx + off, RUNWAY.y - 4 + (rx % 3) * 3.4);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + cam.scale * 1.8, sy); ctx.stroke();
    }
  }
  /* inspection lamps */
  LAMPS.forEach((lamp, i) => {
    const [sx, sy] = worldToScreen(lamp.x, lamp.y);
    const lit = i < S.lampIndex;
    const next = S.phase === 'inspect' && i === S.lampIndex;
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(Math.PI / 4);
    const r = cam.scale * (next ? 0.85 + Math.sin(t * 6) * 0.12 : 0.62);
    ctx.fillStyle = lit ? '#57d977' : next ? PAL.yellow : '#e4572e';
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2;
    ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.restore();
    if (next) drawArrow(ctx, sx, sy - cam.scale * 2.4, Math.PI / 2, PAL.yellow);
  });
}
function drawArrow(ctx, x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = color; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(11, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

/* ---------- props and landmarks ---------- */
function shadow(ctx, x, y, rx, ry) {
  const [sx, sy] = worldToScreen(x + rx * 0.35, y + ry * 0.3);
  ctx.fillStyle = 'rgba(18,45,60,0.28)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * cam.scale, ry * cam.scale, 0, 0, Math.PI * 2);
  ctx.fill();
}
function drawDecor(ctx) {
  const [vx0, vy0] = screenToWorld(-30, -30), [vx1, vy1] = screenToWorld(viewW + 30, viewH + 30);
  for (const d of DECOR) {
    if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) continue;
    const [sx, sy] = worldToScreen(d.x, d.y);
    const s = cam.scale * d.s;
    if (d.kind === 'tree') {
      shadow(ctx, d.x, d.y, 1.1 * d.s, 0.55 * d.s);
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(sx - s * 0.09, sy - s * 0.5, s * 0.18, s * 0.6);
      ctx.fillStyle = d.v > 0.5 ? '#3e7a4e' : '#4c8a58';
      ctx.beginPath(); ctx.arc(sx, sy - s * 0.95, s * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,0.20)';
      ctx.beginPath(); ctx.arc(sx - s * 0.28, sy - s * 1.25, s * 0.42, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'banana') {
      ctx.strokeStyle = '#4c9a52'; ctx.lineWidth = Math.max(2, s * 0.14); ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.55;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + Math.cos(a) * s * 0.8, sy + Math.sin(a) * s * 0.8 - s * 0.3,
                             sx + Math.cos(a) * s * 1.25, sy + Math.sin(a) * s * 1.05);
        ctx.stroke();
      }
    } else if (d.kind === 'bush') {
      ctx.fillStyle = '#5d9a5e';
      ctx.beginPath(); ctx.arc(sx, sy - s * 0.25, s * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + s * 0.35, sy - s * 0.15, s * 0.32, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'rock') {
      ctx.fillStyle = '#8d9291';
      ctx.beginPath();
      ctx.moveTo(sx - s * 0.5, sy); ctx.lineTo(sx - s * 0.2, sy - s * 0.55);
      ctx.lineTo(sx + s * 0.3, sy - s * 0.4); ctx.lineTo(sx + s * 0.55, sy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.moveTo(sx - s * 0.2, sy - s * 0.55); ctx.lineTo(sx + s * 0.3, sy - s * 0.4);
      ctx.lineTo(sx, sy - s * 0.15); ctx.closePath(); ctx.fill();
    } else { /* salt pile */
      ctx.fillStyle = '#fff6dd';
      ctx.beginPath();
      ctx.moveTo(sx - s * 0.6, sy); ctx.lineTo(sx, sy - s * 0.62); ctx.lineTo(sx + s * 0.6, sy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(190,160,100,0.5)';
      ctx.beginPath();
      ctx.moveTo(sx, sy - s * 0.62); ctx.lineTo(sx + s * 0.6, sy); ctx.lineTo(sx + s * 0.1, sy);
      ctx.closePath(); ctx.fill();
    }
  }
}
function drawBuilding(ctx, b) {
  const [sx, sy] = worldToScreen(b.x, b.y);
  const w = b.w * cam.scale, h = b.h * cam.scale;
  if (sx < -w || sx > viewW + w || sy < -h * 2 || sy > viewH + h) return;
  shadow(ctx, b.x, b.y + b.h / 2, b.w / 2, b.h / 3);
  const wallH = cam.scale * (b.kind === 'hangar' ? 1.6 : 1.05);
  ctx.fillStyle = '#e8dcc4';                                   // south wall
  ctx.fillRect(sx - w / 2, sy - h / 2, w, h / 2 + wallH);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(sx - w / 2, sy + h / 2 + wallH - 3, w, 3);
  ctx.fillStyle = '#33424c';                                   // door + windows
  ctx.fillRect(sx - cam.scale * 0.45, sy + h / 2 + wallH - cam.scale * 1.15,
               cam.scale * 0.9, cam.scale * 1.15);
  ctx.fillStyle = '#9fd4e0';
  ctx.fillRect(sx - w / 2 + cam.scale * 0.5, sy + h / 2, cam.scale * 0.7, cam.scale * 0.6);
  ctx.fillRect(sx + w / 2 - cam.scale * 1.2, sy + h / 2, cam.scale * 0.7, cam.scale * 0.6);
  /* two roof planes */
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.moveTo(sx - w / 2 - 3, sy - h / 2); ctx.lineTo(sx, sy - h / 2 - cam.scale * 0.9);
  ctx.lineTo(sx + w / 2 + 3, sy - h / 2); ctx.lineTo(sx + w / 2 + 3, sy + h / 2);
  ctx.lineTo(sx - w / 2 - 3, sy + h / 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(sx - w / 2 - 3, sy - h / 2); ctx.lineTo(sx, sy - h / 2 - cam.scale * 0.9);
  ctx.lineTo(sx, sy + h / 2); ctx.lineTo(sx - w / 2 - 3, sy + h / 2);
  ctx.closePath(); ctx.fill();
  if (b.kind === 'stall') {                                    // striped awning
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#f4ead2' : b.color;
      ctx.fillRect(sx - w / 2 + i * w / 6, sy + h / 2 + wallH * 0.35, w / 6, cam.scale * 0.5);
    }
  }
  if (b.kind === 'hangar') {
    ctx.fillStyle = PAL.ivory;
    ctx.font = '800 ' + Math.round(cam.scale * 0.85) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SELA AIR', sx, sy - cam.scale * 0.2);
  }
}
function drawLandmark(ctx, lm, t) {
  const [sx, sy] = worldToScreen(lm.x, lm.y);
  if (sx < -260 || sx > viewW + 260 || sy < -260 || sy > viewH + 260) return;
  const u = cam.scale;
  if (lm.id === 'A') {                       /* mangrove windmill */
    shadow(ctx, lm.x, lm.y, 2.4, 1);
    ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = u * 0.28; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - u * 1.3, sy + u * 1.6); ctx.lineTo(sx, sy - u * 2.6);
    ctx.lineTo(sx + u * 1.3, sy + u * 1.6); ctx.stroke();
    const spin = S.drained[0] ? t * 1.8 : t * 0.25;
    ctx.save(); ctx.translate(sx, sy - u * 2.6); ctx.rotate(spin);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#e8dcc4'; ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(u * 0.55, -u * 2.5); ctx.lineTo(u * 1.15, -u * 2.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#8a5a3b';
    ctx.beginPath(); ctx.arc(sx, sy - u * 2.6, u * 0.32, 0, Math.PI * 2); ctx.fill();
    /* boardwalk into the mangroves */
    ctx.fillStyle = '#a97c50';
    ctx.fillRect(sx - u * 5.4, sy + u * 2.2, u * 4.4, u * 0.9);
    ctx.strokeStyle = 'rgba(80,55,30,0.6)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(sx - u * 5.4 + i * u * 0.75, sy + u * 2.2);
      ctx.lineTo(sx - u * 5.4 + i * u * 0.75, sy + u * 3.1); ctx.stroke();
    }
    for (const b of BLOCKERS) {              /* crate stack */
      const [bx, by] = worldToScreen(b.x, b.y);
      ctx.fillStyle = '#b07a45'; ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = 2;
      const r = b.r * u * 0.72;
      ctx.fillRect(bx - r, by - r, r * 2, r * 2);
      ctx.strokeRect(bx - r, by - r, r * 2, r * 2);
      ctx.beginPath();
      ctx.moveTo(bx - r, by - r); ctx.lineTo(bx + r, by + r);
      ctx.moveTo(bx + r, by - r); ctx.lineTo(bx - r, by + r); ctx.stroke();
    }
  } else if (lm.id === 'B') {                /* twin turbines */
    for (const off of [-4.2, 4.2]) {
      const [tx, ty] = worldToScreen(lm.x + off, lm.y - 3.4);
      shadow(ctx, lm.x + off, lm.y - 3.4, 2.6, 1.1);
      ctx.fillStyle = '#c9cfd2'; ctx.strokeStyle = '#7d8a90'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tx, ty, u * 2.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5d6d74';
      ctx.beginPath(); ctx.arc(tx, ty, u * 1.85, 0, Math.PI * 2); ctx.fill();
      const spin = t * (S.drained[1] ? 3.2 : 1.4) + off;
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(spin);
      ctx.fillStyle = '#e8eef0';
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI * 2 / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(u * 0.5, -u * 1.7); ctx.lineTo(u * 1.05, -u * 1.55);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#33424c';
      ctx.beginPath(); ctx.arc(tx, ty, u * 0.34, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#9aa5aa';
    const [dx0, dy0] = worldToScreen(lm.x - 8, lm.y + 0.6);
    ctx.fillRect(dx0, dy0, u * 16, u * 1.1);
  } else if (lm.id === 'C') {                /* red crane over a hull */
    shadow(ctx, lm.x, lm.y, 5, 1.6);
    ctx.strokeStyle = '#a63d2a'; ctx.lineWidth = u * 0.34; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - u * 3.4, sy + u * 2.4); ctx.lineTo(sx - u * 3.4, sy - u * 4.6);
    ctx.lineTo(sx + u * 5.2, sy - u * 3.4); ctx.stroke();
    ctx.lineWidth = u * 0.14;
    ctx.beginPath();
    ctx.moveTo(sx - u * 3.4, sy - u * 4.6); ctx.lineTo(sx + u * 1.4, sy + u * 2.4);
    ctx.moveTo(sx + u * 5.2, sy - u * 3.4); ctx.lineTo(sx + u * 5.2, sy + u * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#7a4a35';               /* rusted hull */
    ctx.beginPath();
    ctx.moveTo(sx - u * 1.5, sy + u * 1.2); ctx.lineTo(sx + u * 4.6, sy + u * 1.2);
    ctx.lineTo(sx + u * 3.6, sy + u * 2.9); ctx.lineTo(sx - u * 0.4, sy + u * 2.9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#96604a';
    ctx.fillRect(sx - u * 1.5, sy + u * 1.2, u * 6.1, u * 0.45);
    ctx.strokeStyle = '#33424c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx + u * 5.2, sy + u * 0.6); ctx.lineTo(sx + u * 5.2, sy + u * 1.2); ctx.stroke();
  } else if (lm.id === 'N') {                /* radar dish among pines */
    shadow(ctx, lm.x, lm.y, 3, 1.2);
    ctx.fillStyle = '#7d8a90';
    ctx.fillRect(sx - u * 0.5, sy - u * 1.4, u * 1.0, u * 2.6);
    const sweep = Math.sin(t * 0.7) * 0.7;
    ctx.save(); ctx.translate(sx, sy - u * 2.2); ctx.rotate(sweep);
    ctx.fillStyle = '#f0f3f4'; ctx.strokeStyle = '#9aa5aa'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, u * 2.5, u * 1.15, -0.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = u * 0.12;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(u * 1.1, -u * 0.9); ctx.stroke();
    ctx.restore();
  } else if (lm.id === 'T') {                /* striped lighthouse */
    shadow(ctx, lm.x, lm.y, 2.2, 1);
    const w = u * 1.7, h = u * 6.4;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? PAL.ivory : PAL.vermilion;
      const yTop = sy + u * 1.6 - (i + 1) * h / 5;
      const shrink = i * u * 0.09;
      ctx.fillRect(sx - w / 2 + shrink, yTop, w - shrink * 2, h / 5 + 1);
    }
    ctx.fillStyle = '#33424c';
    ctx.fillRect(sx - w / 2 - 2, sy + u * 1.6 - h - u * 0.85, w + 4, u * 0.85);
    const beam = (S.phase === 'takeoff' || S.phase === 'won' || gatesDone() === 3);
    ctx.fillStyle = beam ? '#ffe98a' : '#bfe3ea';
    ctx.beginPath(); ctx.arc(sx, sy + u * 1.6 - h - u * 0.42, u * 0.34, 0, Math.PI * 2); ctx.fill();
    if (beam) {
      ctx.fillStyle = 'rgba(255,233,138,0.16)';
      ctx.beginPath();
      ctx.moveTo(sx, sy + u * 1.6 - h - u * 0.42);
      ctx.lineTo(sx - u * 13, sy - u * 2.5); ctx.lineTo(sx - u * 13, sy + u * 3.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#5d6d74';               /* rocks */
    for (const [ox, oy, r] of [[-3.4, 2.2, 1.1], [3.2, 2.6, 0.9], [0.4, 3.4, 0.7]]) {
      ctx.beginPath(); ctx.arc(sx + ox * u, sy + oy * u, r * u, 0, Math.PI * 2); ctx.fill();
    }
  } else if (lm.id === 'F') {                /* moored boats */
    for (const [ox, oy, col] of [[-6, 6.5, '#2e86ab'], [2, 7.5, '#d1495b'], [8, 6, '#e9a13b']]) {
      const [bx, by] = worldToScreen(lm.x + ox, lm.y + oy);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(bx - u * 1.9, by); ctx.lineTo(bx + u * 1.9, by);
      ctx.lineTo(bx + u * 1.2, by + u * 0.95); ctx.lineTo(bx - u * 1.2, by + u * 0.95);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = u * 0.12;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - u * 2.1); ctx.stroke();
      ctx.fillStyle = PAL.ivory;
      ctx.beginPath();
      ctx.moveTo(bx, by - u * 2.1); ctx.lineTo(bx + u * 1.15, by - u * 0.25); ctx.lineTo(bx, by - u * 0.25);
      ctx.closePath(); ctx.fill();
    }
  } else if (lm.id === 'G') {                /* salt crystals */
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [ox, oy] of [[-7, -3], [7.5, -2], [-6, 4.5], [8, 5]]) {
      const [cx, cy] = worldToScreen(lm.x + ox, lm.y + oy);
      ctx.beginPath();
      ctx.moveTo(cx - u * 0.8, cy); ctx.lineTo(cx, cy - u * 1.15); ctx.lineTo(cx + u * 0.8, cy);
      ctx.closePath(); ctx.fill();
    }
  }
  /* name plate when close */
  const d = Math.hypot(S.player.x - lm.x, S.player.y - lm.y);
  if (d < 34) {
    ctx.font = '700 ' + Math.max(12, Math.round(u * 0.62)) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = lm.name;
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(11,37,48,0.72)';
    roundRect(ctx, sx - w / 2, sy - u * 5.6, w, Math.max(20, u * 0.95), 8); ctx.fill();
    ctx.fillStyle = '#f4ead2';
    ctx.fillText(label, sx, sy - u * 5.6 + Math.max(15, u * 0.68));
  }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------- actors ---------- */
function drawPlane(ctx, t) {
  const pl = S.plane;
  if (pl.gone && pl.x > 560) return;
  const [sx, sy] = worldToScreen(pl.x, pl.y);
  if (sx < -320 || sx > viewW + 320) return;
  const u = cam.scale;
  const lift = S.phase === 'takeoff' ? Math.max(0, (pl.x - 400)) * 0.35 : 0;
  shadow(ctx, pl.x, pl.y + 1.5, 6.4, 2.6);
  ctx.save();
  ctx.translate(sx, sy - lift * u * 0.12);
  const L = u * 12;                          /* fuselage length */
  /* tail */
  ctx.fillStyle = PAL.vermilion;
  ctx.beginPath();
  ctx.moveTo(-L * 0.42, 0); ctx.lineTo(-L * 0.58, -u * 2.5); ctx.lineTo(-L * 0.38, -u * 2.5);
  ctx.lineTo(-L * 0.28, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PAL.ivory;
  ctx.beginPath();
  ctx.moveTo(-L * 0.5, u * 0.15); ctx.lineTo(-L * 0.62, u * 1.5); ctx.lineTo(-L * 0.44, u * 1.5);
  ctx.lineTo(-L * 0.34, u * 0.2); ctx.closePath(); ctx.fill();
  /* far wing */
  ctx.fillStyle = '#d9cba6';
  ctx.beginPath();
  ctx.moveTo(u * 0.4, -u * 0.5); ctx.lineTo(-u * 0.6, -u * 4.6); ctx.lineTo(u * 1.15, -u * 4.6);
  ctx.lineTo(u * 1.7, -u * 0.5); ctx.closePath(); ctx.fill();
  /* fuselage */
  const fg = ctx.createLinearGradient(0, -u * 1.25, 0, u * 1.25);
  fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.45, PAL.ivory); fg.addColorStop(1, '#cbbd97');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.ellipse(0, 0, L / 2, u * 1.22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PAL.vermilion;
  ctx.fillRect(-L / 2 + u * 0.6, u * 0.28, L - u * 1.7, u * 0.5);
  ctx.beginPath(); ctx.ellipse(L / 2 - u * 0.75, 0, u * 0.8, u * 1.1, 0, 0, Math.PI * 2); ctx.fill();
  /* cockpit + windows */
  ctx.fillStyle = '#1d3a47';
  ctx.beginPath(); ctx.ellipse(L * 0.33, -u * 0.34, u * 1.05, u * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9fd4e0';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(L * 0.18 - i * u * 1.35, -u * 0.38, u * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  /* near wing */
  ctx.fillStyle = PAL.ivory; ctx.strokeStyle = 'rgba(90,70,40,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(u * 0.5, u * 0.55); ctx.lineTo(-u * 0.9, u * 5.1); ctx.lineTo(u * 0.95, u * 5.1);
  ctx.lineTo(u * 1.85, u * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.vermilion;
  ctx.beginPath();
  ctx.moveTo(-u * 0.9, u * 5.1); ctx.lineTo(u * 0.95, u * 5.1); ctx.lineTo(u * 1.1, u * 4.15);
  ctx.lineTo(-u * 0.55, u * 4.15); ctx.closePath(); ctx.fill();
  /* propeller */
  const spinning = S.phase === 'takeoff' || S.phase === 'flare' || S.lampIndex === 6;
  const pa = spinning ? t * 34 : 0.6;
  ctx.strokeStyle = 'rgba(30,40,48,0.85)'; ctx.lineWidth = u * 0.24; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(L / 2 + u * 0.25, Math.sin(pa) * u * 2.3);
  ctx.lineTo(L / 2 + u * 0.25, -Math.sin(pa) * u * 2.3);
  ctx.stroke();
  if (spinning) {
    ctx.strokeStyle = 'rgba(30,40,48,0.20)'; ctx.lineWidth = u * 0.5;
    ctx.beginPath(); ctx.ellipse(L / 2 + u * 0.25, 0, u * 0.3, u * 2.3, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#33424c';
  ctx.beginPath(); ctx.arc(L / 2 + u * 0.25, 0, u * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawPerson(ctx, x, y, dir, coat, skin, t, moving, label) {
  const [sx, sy] = worldToScreen(x, y);
  const u = cam.scale;
  shadow(ctx, x, y + 0.55, 0.55, 0.3);
  const bob = moving ? Math.abs(Math.sin(t * 11)) * u * 0.09 : 0;
  ctx.save();
  ctx.translate(sx, sy - bob);
  /* legs */
  ctx.strokeStyle = '#33424c'; ctx.lineWidth = u * 0.24; ctx.lineCap = 'round';
  const step = moving ? Math.sin(t * 11) * u * 0.34 : 0;
  ctx.beginPath();
  ctx.moveTo(0, u * 0.28); ctx.lineTo(step, u * 0.78);
  ctx.moveTo(0, u * 0.28); ctx.lineTo(-step, u * 0.78);
  ctx.stroke();
  /* coat body, leaning toward facing */
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.ellipse(Math.cos(dir) * u * 0.1, -u * 0.12, u * 0.46, u * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-u * 0.46, u * 0.08, u * 0.92, u * 0.13);
  /* arms */
  ctx.strokeStyle = coat; ctx.lineWidth = u * 0.2;
  ctx.beginPath();
  ctx.moveTo(0, -u * 0.3);
  ctx.lineTo(Math.cos(dir) * u * 0.62, -u * 0.3 + Math.sin(dir) * u * 0.4);
  ctx.stroke();
  /* head + cap */
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -u * 0.92, u * 0.36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#22333d';
  ctx.beginPath(); ctx.arc(0, -u * 1.02, u * 0.37, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(Math.cos(dir) * u * 0.3 - u * 0.16, -u * 1.06 + Math.sin(dir) * u * 0.12,
               u * 0.34, u * 0.1);
  ctx.restore();
  if (label) {
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(11,37,48,0.72)';
    roundRect(ctx, sx - w / 2, sy - u * 2.15, w, 19, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, sx, sy - u * 2.15 + 14);
  }
}
function drawJeep(ctx, t) {
  const j = S.jeep;
  const [sx, sy] = worldToScreen(j.x, j.y);
  const u = cam.scale;
  shadow(ctx, j.x, j.y + 0.5, 1.9, 1.05);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(j.angle);
  const L = u * 3.3, W = u * 1.75;
  /* wheels */
  ctx.fillStyle = '#1d262c';
  for (const [ox, oy] of [[-0.34, -0.52], [0.34, -0.52], [-0.34, 0.52], [0.34, 0.52]]) {
    roundRect(ctx, ox * L - u * 0.34, oy * W - u * 0.17, u * 0.68, u * 0.34, u * 0.14); ctx.fill();
  }
  /* body */
  const bg = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
  bg.addColorStop(0, '#3f7d5a'); bg.addColorStop(1, '#2c5c41');
  ctx.fillStyle = bg;
  roundRect(ctx, -L / 2, -W / 2, L, W, u * 0.32); ctx.fill();
  ctx.strokeStyle = 'rgba(10,30,20,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  /* rescue stripes from crates */
  const stripes = cratesDone();
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? PAL.ivory : PAL.vermilion;
    ctx.fillRect(-L / 2 + u * 0.18 + i * u * 0.22, W / 2 - u * 0.24, u * 0.15, u * 0.17);
  }
  /* hood + windshield */
  ctx.fillStyle = '#356b4c';
  roundRect(ctx, L * 0.16, -W / 2 + u * 0.12, L * 0.3, W - u * 0.24, u * 0.2); ctx.fill();
  ctx.fillStyle = 'rgba(159,212,224,0.9)';
  ctx.fillRect(L * 0.1, -W / 2 + u * 0.16, u * 0.16, W - u * 0.32);
  /* open cabin + seats */
  ctx.fillStyle = '#22402f';
  roundRect(ctx, -L * 0.42, -W / 2 + u * 0.14, L * 0.48, W - u * 0.28, u * 0.18); ctx.fill();
  /* heads: driver + rescued crew */
  const heads = [];
  if (S.player.inJeep) heads.push({ ox: -0.02, oy: -0.24, coat: PAL.yellow });
  CREW.forEach((c, i) => {
    if (S.crew[i]) heads.push({ ox: [-0.3, -0.3, -0.02][i], oy: [0.24, -0.24, 0.24][i], coat: c.color });
  });
  for (const h of heads) {
    ctx.fillStyle = h.coat;
    ctx.beginPath(); ctx.arc(h.ox * L, h.oy * W, u * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8b48c';
    ctx.beginPath(); ctx.arc(h.ox * L + u * 0.08, h.oy * W, u * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22333d';
    ctx.beginPath(); ctx.arc(h.ox * L + u * 0.02, h.oy * W, u * 0.25, Math.PI * 0.6, Math.PI * 1.5); ctx.fill();
  }
  /* headlights + spare */
  ctx.fillStyle = '#ffe98a';
  ctx.beginPath(); ctx.arc(L / 2 - u * 0.08, -W * 0.3, u * 0.14, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(L / 2 - u * 0.08, W * 0.3, u * 0.14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1d262c';
  ctx.beginPath(); ctx.arc(-L / 2 - u * 0.05, 0, u * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawReflectors(ctx, t) {
  REFLECTORS.forEach((ref, i) => {
    if (S.drained[ref.gate]) return;
    const [sx, sy] = worldToScreen(ref.x, ref.y);
    if (sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60) return;
    const u = cam.scale;
    const hit = S.reflectorsHit[i];
    const open = reflectorOpen(ref, S.time);
    /* post */
    ctx.strokeStyle = '#5d6d74'; ctx.lineWidth = u * 0.14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy + u * 1.1); ctx.lineTo(sx, sy); ctx.stroke();
    const glow = searchlights() * 0.5 + (open && !hit ? 0.55 + Math.sin(t * 5) * 0.2 : 0);
    if (glow > 0 && !hit) {
      ctx.fillStyle = 'rgba(255,220,90,' + (0.16 + glow * 0.14) + ')';
      ctx.beginPath(); ctx.arc(sx, sy, u * (1.1 + glow * 0.5), 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(Math.PI / 4);
    const r = u * 0.52;
    ctx.fillStyle = hit ? '#57d977' : open ? '#ffe14d' : '#8d9291';
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2;
    ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.restore();
    if (ref.order !== undefined && !hit) {
      ctx.font = '900 ' + Math.round(u * 0.66) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = PAL.ink;
      ctx.fillText(String(ref.order), sx, sy + 1);
      ctx.textBaseline = 'alphabetic';
    }
    if (hit) {
      ctx.strokeStyle = '#57d977'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - u * 0.3, sy); ctx.lineTo(sx - u * 0.08, sy + u * 0.28);
      ctx.lineTo(sx + u * 0.36, sy - u * 0.3); ctx.stroke();
    }
  });
  /* lit cables from hit reflectors toward their gate */
  ctx.strokeStyle = 'rgba(255,220,90,0.75)';
  ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
  REFLECTORS.forEach((ref, i) => {
    if (!S.reflectorsHit[i] || S.drained[ref.gate]) return;
    const lm = LANDMARKS[BASINS[ref.gate].gate];
    const [ax, ay] = worldToScreen(ref.x, ref.y);
    const [bx, by] = worldToScreen(lm.x, lm.y + 3);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  });
  ctx.setLineDash([]);
}
function drawCratesAndCrew(ctx, t) {
  CRATES.forEach((c, i) => {
    if (S.crates[i]) return;
    const [sx, sy] = worldToScreen(c.x, c.y);
    if (sx < -50 || sx > viewW + 50 || sy < -50 || sy > viewH + 50) return;
    const u = cam.scale;
    const pulse = 0.5 + Math.sin(t * 3.4 + i) * 0.16;
    ctx.fillStyle = 'rgba(255,220,90,' + pulse * 0.35 + ')';
    ctx.beginPath(); ctx.arc(sx, sy, u * 1.25, 0, Math.PI * 2); ctx.fill();
    shadow(ctx, c.x, c.y + 0.4, 0.8, 0.4);
    ctx.fillStyle = '#c98a3b'; ctx.strokeStyle = '#7a5220'; ctx.lineWidth = 2;
    ctx.fillRect(sx - u * 0.62, sy - u * 0.62, u * 1.24, u * 1.24);
    ctx.strokeRect(sx - u * 0.62, sy - u * 0.62, u * 1.24, u * 1.24);
    ctx.fillStyle = PAL.vermilion;
    ctx.fillRect(sx - u * 0.13, sy - u * 0.62, u * 0.26, u * 1.24);
    ctx.fillRect(sx - u * 0.62, sy - u * 0.13, u * 1.24, u * 0.26);
  });
  CREW.forEach((c, i) => {
    if (S.crew[i]) return;
    const wave = Math.sin(t * 4 + i * 2) > 0.2;
    drawPerson(ctx, c.x, c.y, Math.PI * 0.75, c.color, '#e8b48c', t, false,
               c.name + (wave ? ' !' : ''));
  });
}
function drawAimAndPulse(ctx, input) {
  const p = S.player;
  if (input.aiming && !p.inJeep) {
    const [mx, my] = input.aimWorld
      ? [input.aimWorld.x, input.aimWorld.y]
      : screenToWorld(input.mouseX, input.mouseY);
    const d = Math.hypot(mx - p.x, my - p.y) || 1;
    const reach = Math.min(d, 26);
    const ex = p.x + (mx - p.x) / d * reach, ey = p.y + (my - p.y) / d * reach;
    const [ax, ay] = worldToScreen(p.x, p.y - 0.6);
    const [bx, by] = worldToScreen(ex, ey - 0.6);
    ctx.strokeStyle = 'rgba(255,225,77,0.9)';
    ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - 17, by); ctx.lineTo(bx - 6, by);
    ctx.moveTo(bx + 6, by); ctx.lineTo(bx + 17, by);
    ctx.moveTo(bx, by - 17); ctx.lineTo(bx, by - 6);
    ctx.moveTo(bx, by + 6); ctx.lineTo(bx, by + 17);
    ctx.stroke();
  }
  if (S.pulse) {
    const [ax, ay] = worldToScreen(S.pulse.x0, S.pulse.y0);
    const [bx, by] = worldToScreen(S.pulse.x1, S.pulse.y1);
    ctx.strokeStyle = S.pulse.hit ? 'rgba(120,255,160,0.95)' : 'rgba(255,225,77,0.8)';
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath(); ctx.arc(bx, by, 7 - S.pulse.t * 9, 0, Math.PI * 2); ctx.fill();
  }
  /* flare point */
  if (S.phase === 'flare') {
    const [sx, sy] = worldToScreen(FLARE.x, FLARE.y);
    ctx.fillStyle = 'rgba(87,217,119,' + (0.35 + Math.sin(performance.now() / 240) * 0.18) + ')';
    ctx.beginPath(); ctx.arc(sx, sy, cam.scale * 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#0d3a1e';
    ctx.fillText('FLARE', sx, sy + 4);
  }
}

/* ---------- HUD, minimap, full map ---------- */
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}
function routePoints() {
  const obj = currentObjective();
  const from = nearestNode(S.player.x, S.player.y);
  const path = findRoute(from, obj.id, S.drained);
  if (!path) return null;
  const pts = [[S.player.x, S.player.y]];
  for (const id of path) pts.push([GRAPH_NODES[id].x, GRAPH_NODES[id].y]);
  return pts;
}
function drawMinimap(ctx, x, y, w, h, big) {
  const sx = w / WORLD_W, sy = h / WORLD_H;
  const px = (wx) => x + wx * sx, py = (wy) => y + wy * sy;
  ctx.save();
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 12);
  ctx.fillStyle = 'rgba(9,34,45,0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(244,234,210,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  roundRect(ctx, x, y, w, h, 8); ctx.clip();
  ctx.fillStyle = PAL.seaDeep; ctx.fillRect(x, y, w, h);
  /* island */
  ctx.fillStyle = '#6f9d63';
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) {
    const ang = (i / 90) * Math.PI * 2;
    let lo = 0, hi = 1.3;
    for (let s = 0; s < 18; s++) {
      const mid = (lo + hi) / 2;
      if (landFactor(270 + Math.cos(ang) * 252 * mid, 152 + Math.sin(ang) * 138 * mid) < 1) lo = mid; else hi = mid;
    }
    const wx = 270 + Math.cos(ang) * 252 * lo, wy = 152 + Math.sin(ang) * 138 * lo;
    if (i === 0) ctx.moveTo(px(wx), py(wy)); else ctx.lineTo(px(wx), py(wy));
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(241,222,175,0.8)';
  ctx.beginPath(); ctx.ellipse(px(140), py(235), 95 * sx, 55 * sy, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(191,99,68,0.65)';
  ctx.beginPath(); ctx.ellipse(px(425), py(85), 95 * sx, 60 * sy, 0, 0, Math.PI * 2); ctx.fill();
  /* basins + runway */
  for (const b of BASINS) {
    ctx.fillStyle = S.drained[b.id] ? '#a08b62' : PAL.flood;
    ctx.fillRect(px(b.x0), py(BASIN_Y0), (b.x1 - b.x0) * sx, (BASIN_Y1 - BASIN_Y0) * sy);
  }
  ctx.fillStyle = PAL.runway;
  ctx.fillRect(px(RUNWAY.x0), py(RUNWAY.y - 5), (RUNWAY.x1 - RUNWAY.x0) * sx, 10 * sy);
  /* roads */
  const line = (pts, color, width, dash) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(px(pt[0]), py(pt[1])); else ctx.lineTo(px(pt[0]), py(pt[1])); });
    ctx.stroke(); ctx.setLineDash([]);
  };
  line(RING_CLOSED, '#efe3c8', big ? 5 : 3.4);
  for (const b of BRANCHES) line(b, '#efe3c8', big ? 5 : 3.4);
  for (const s of SHORTCUTS) if (S.drained[s.basin]) line(s.pts, '#ffe14d', big ? 5 : 3.4);
  /* active route */
  const route = routePoints();
  if (route) line(route, '#ffd041', big ? 4.5 : 3, [7, 5]);
  /* crates once the navigator is aboard */
  if (S.crew[1]) {
    ctx.fillStyle = '#ffe14d';
    CRATES.forEach((c, i) => { if (!S.crates[i]) ctx.fillRect(px(c.x) - 2.5, py(c.y) - 2.5, 5, 5); });
  }
  /* landmarks */
  const obj = currentObjective();
  for (const lm of LANDMARK_LIST) {
    const done = objectiveDone(lm.id) && lm.kind !== 'apron' && lm.kind !== 'lighthouse';
    const cx = px(lm.x), cy = py(lm.y);
    const r = big ? 11 : 7.5;
    ctx.save(); ctx.translate(cx, cy);
    if (lm.kind === 'gate') ctx.rotate(Math.PI / 4);
    ctx.fillStyle = done ? '#57d977' : lm.kind === 'gate' ? '#ffd041'
      : lm.kind === 'crew' ? '#7fe3c3' : '#f4ead2';
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.6;
    if (lm.kind === 'crew' || lm.kind === 'lighthouse') {
      ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(-r * 0.62, -r * 0.62, r * 1.24, r * 1.24);
      ctx.strokeRect(-r * 0.62, -r * 0.62, r * 1.24, r * 1.24);
    }
    ctx.restore();
    ctx.font = '900 ' + (big ? 13 : 10) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = PAL.ink;
    ctx.fillText(lm.id, cx, cy + 0.5);
    ctx.textBaseline = 'alphabetic';
    if (obj.id === lm.id && S.phase === 'explore') {
      ctx.strokeStyle = '#ffd041'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, cy, r + 3 + Math.sin(performance.now() / 280) * 1.6, 0, Math.PI * 2); ctx.stroke();
    }
    if (big) {
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#f4ead2';
      ctx.fillText(lm.name, cx, cy - r - 5);
    }
  }
  /* jeep + player + plane */
  ctx.fillStyle = '#3f7d5a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(px(S.jeep.x), py(S.jeep.y), big ? 6 : 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const ang = S.player.inJeep ? S.jeep.angle : S.player.dir;
  drawArrow(ctx, px(S.player.x), py(S.player.y), ang, '#ffd041');
  if (S.phase === 'takeoff' || S.phase === 'won') {
    ctx.fillStyle = PAL.vermilion;
    ctx.beginPath(); ctx.arc(px(Math.min(S.plane.x, 535)), py(S.plane.y), 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(244,234,210,0.85)';
  ctx.fillText('PULAU SELA', x + 2, y + h + 22 > viewH ? y - 12 : y + h + 22);
}
function drawHUD(ctx, input) {
  const obj = currentObjective();
  /* task panel, top-left */
  ctx.save();
  roundRect(ctx, 16, 14, Math.min(470, viewW * 0.44), 96, 14);
  ctx.fillStyle = 'rgba(9,34,45,0.82)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,208,65,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = PAL.yellow;
  ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('SURUT / RUNWAY 09', 32, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 25px system-ui, sans-serif';
  ctx.fillText(obj.text, 32, 68, Math.min(440, viewW * 0.44 - 30));
  ctx.font = '700 15px ui-monospace, monospace';
  ctx.fillStyle = '#cfe8ee';
  const acc = S.shots ? Math.round((S.shots - S.misses) / S.shots * 100) : 100;
  ctx.fillText('Gates ' + gatesDone() + '/3 · Crew ' + crewDone() + '/3 · Crates ' +
    cratesDone() + '/6 · ' + fmtTime(S.time), 32, 94);
  ctx.restore();
  /* crew seats */
  CREW.forEach((c, i) => {
    const x = 32 + i * 44, y = 128;
    ctx.fillStyle = S.crew[i] ? c.color : 'rgba(9,34,45,0.55)';
    ctx.strokeStyle = 'rgba(244,234,210,0.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = S.crew[i] ? '#fff' : 'rgba(244,234,210,0.75)';
    ctx.fillText(c.name[0], x, y + 4.5);
  });
  /* minimap, top-right */
  const mw = Math.min(300, viewW * 0.27), mh = mw * WORLD_H / WORLD_W;
  drawMinimap(ctx, viewW - mw - 22, 20, mw, mh, false);
  /* inspection timer */
  if (S.phase === 'inspect') {
    ctx.save();
    roundRect(ctx, viewW / 2 - 130, 16, 260, 58, 14);
    ctx.fillStyle = S.inspectTime < 15 ? 'rgba(140,30,20,0.88)' : 'rgba(9,34,45,0.85)';
    ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = '900 26px ui-monospace, monospace';
    ctx.fillText('LAMPS ' + S.lampIndex + '/6 · ' + Math.ceil(S.inspectTime) + 's', viewW / 2, 54);
    ctx.restore();
  }
  /* banner */
  if (S.bannerT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, S.bannerT);
    ctx.font = '900 34px system-ui, sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(S.banner).width + 52;
    roundRect(ctx, viewW / 2 - w / 2, viewH * 0.16, w, 58, 16);
    ctx.fillStyle = 'rgba(9,34,45,0.88)'; ctx.fill();
    ctx.strokeStyle = PAL.yellow; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText(S.banner, viewW / 2, viewH * 0.16 + 40);
    ctx.restore();
  }
  /* message + context prompt, bottom centre */
  if (S.messageT > 0 && S.message) {
    ctx.save();
    ctx.font = '600 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(S.message).width + 40;
    roundRect(ctx, viewW / 2 - w / 2, viewH - 118, w, 38, 11);
    ctx.fillStyle = 'rgba(9,34,45,0.82)'; ctx.fill();
    ctx.fillStyle = '#eaf6f8';
    ctx.fillText(S.message, viewW / 2, viewH - 93);
    ctx.restore();
  }
  const action = nearestAction();
  if (action && !input.mapOpen && !input.paused) {
    ctx.save();
    ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'center';
    const label = '[E]  ' + action.label;
    const w = ctx.measureText(label).width + 44;
    roundRect(ctx, viewW / 2 - w / 2, viewH - 68, w, 44, 12);
    ctx.fillStyle = PAL.yellow; ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.fillText(label, viewW / 2, viewH - 39);
    ctx.restore();
  }
  /* controls + speed, bottom-left */
  ctx.save();
  ctx.font = '600 13.5px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(9,34,45,0.72)';
  const help = S.player.inJeep
    ? 'WASD drive · Space brake · E step out · M map · R recover'
    : 'WASD walk · hold Right-click aim, Left-click pulse · E action · M map';
  const w = ctx.measureText(help).width + 28;
  roundRect(ctx, 14, viewH - 44, w, 32, 9); ctx.fill();
  ctx.fillStyle = '#eaf6f8';
  ctx.fillText(help, 28, viewH - 23);
  if (S.player.inJeep) {
    ctx.font = '900 22px ui-monospace, monospace'; ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(9,34,45,0.72)';
    roundRect(ctx, viewW - 138, viewH - 52, 124, 40, 10); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(Math.round(S.jeep.speed * 3.6) + ' km/h', viewW - 28, viewH - 24);
  }
  ctx.restore();
  /* off-screen objective arrow */
  if (!input.mapOpen) {
    const lm = LANDMARKS[obj.id];
    const [ox, oy] = worldToScreen(lm.x, lm.y);
    if (ox < 40 || ox > viewW - 40 || oy < 40 || oy > viewH - 40) {
      const cx = viewW / 2, cy = viewH / 2;
      const ang = Math.atan2(oy - cy, ox - cx);
      const ex = cx + Math.cos(ang) * (viewW / 2 - 64);
      const ey = cy + Math.sin(ang) * (viewH / 2 - 64);
      drawArrow(ctx, ex, ey, ang, PAL.yellow);
      const dist = Math.round(Math.hypot(lm.x - S.player.x, lm.y - S.player.y));
      ctx.font = '800 13px ui-monospace, monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(9,34,45,0.8)';
      roundRect(ctx, ex - 30, ey + 14, 60, 22, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(dist + ' m', ex, ey + 29);
    }
  }
  if (input.mapOpen) drawFullMap(ctx);
  if (input.paused) drawPause(ctx);
  if (S.phase === 'won') drawWinCard(ctx);
}
function drawFullMap(ctx) {
  ctx.fillStyle = 'rgba(5,22,30,0.72)';
  ctx.fillRect(0, 0, viewW, viewH);
  const w = Math.min(viewW * 0.86, 980), h = w * WORLD_H / WORLD_W;
  const x = (viewW - w) / 2, y = (viewH - h) / 2 - 18;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('Pulau Sela — click a landmark to pin it', viewW / 2, y - 22);
  drawMinimap(ctx, x, y, w, h, true);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ee';
  ctx.fillText('◆ flood gate    ● crew    yellow dashes: your route    M or Esc to close',
               viewW / 2, y + h + 44);
  input_mapRect = { x, y, w, h };
}
let input_mapRect = null;
function drawPause(ctx) {
  ctx.fillStyle = 'rgba(5,22,30,0.66)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText('Paused', viewW / 2, viewH / 2 - 30);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ee';
  ctx.fillText('Esc resume · M map · N new operation · sound: ' + (soundOn ? 'on' : 'off') + ' (0)',
               viewW / 2, viewH / 2 + 14);
}
function drawWinCard(ctx) {
  ctx.save();
  const w = 520, h = 218, x = viewW / 2 - w / 2, y = viewH * 0.3;
  roundRect(ctx, x, y, w, h, 20);
  ctx.fillStyle = 'rgba(9,34,45,0.92)'; ctx.fill();
  ctx.strokeStyle = PAL.yellow; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.yellow;
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillText('3/3 CREW SAFE', viewW / 2, y + 56);
  const acc = S.shots ? Math.round((S.shots - S.misses) / S.shots * 100) : 100;
  ctx.fillStyle = '#fff';
  ctx.font = '700 20px ui-monospace, monospace';
  ctx.fillText('Time ' + fmtTime(S.time) + '   Aim ' + acc + '%   Crates ' + cratesDone() + '/6',
               viewW / 2, y + 102);
  if (S.best) {
    ctx.fillStyle = '#cfe8ee';
    ctx.font = '600 16px ui-monospace, monospace';
    ctx.fillText('Best time ' + fmtTime(S.best), viewW / 2, y + 134);
  }
  ctx.fillStyle = '#eaf6f8';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Keep exploring, or press N for a new operation.', viewW / 2, y + 178);
  ctx.restore();
}

/* ---------- frame ---------- */
function renderFrame(ctx, input, t) {
  drawTerrain(ctx, t);
  drawDecor(ctx);
  for (const b of BUILDINGS) drawBuilding(ctx, b);
  for (const lm of LANDMARK_LIST) drawLandmark(ctx, lm, t);
  drawCratesAndCrew(ctx, t);
  drawReflectors(ctx, t);
  drawPlane(ctx, t);
  drawJeep(ctx, t);
  if (!S.player.inJeep) {
    drawPerson(ctx, S.player.x, S.player.y, S.player.dir, PAL.yellow, '#e8b48c',
               t, S.player.moving, null);
  }
  drawAimAndPulse(ctx, input);
  /* soft vignette */
  const vg = ctx.createRadialGradient(viewW / 2, viewH / 2, viewH * 0.55,
                                      viewW / 2, viewH / 2, viewH * 1.05);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(6,25,34,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, viewW, viewH);
  drawHUD(ctx, input);
}
