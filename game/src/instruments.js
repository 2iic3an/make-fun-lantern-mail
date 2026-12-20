// instruments.js — the lit HUD: compass tape, speed and altitude tapes,
// artificial horizon, throttle/fuel/hull bars, ring marker and warnings.
// Altitude, speed and heading are always on screen, in every view.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PANEL = 'rgba(10,16,28,0.58)';
const INK = '#f4ecd8';
const AMBER = '#ffc440';
const CYAN = '#7fe3e0';

function box(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,236,216,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

export function headingDeg(f) {
  return ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function compassTape(ctx, W, f) {
  const w = Math.min(520, W * 0.44), x = W / 2 - w / 2, y = 14;
  box(ctx, x, y, w, 44);
  const hdg = headingDeg(f);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 44, 10);
  ctx.clip();
  const pxPerDeg = w / 90;
  for (let d = -50; d <= 50; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const sx = W / 2 + ((deg - hdg + 540) % 360 - 180) * pxPerDeg;
    if (sx < x + 6 || sx > x + w - 6) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = 'rgba(244,236,216,0.75)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, y + (major ? 22 : 30));
    ctx.lineTo(sx, y + 40);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10).padStart(2, '0');
      text(ctx, label, sx, y + 19, 15, deg % 90 === 0 ? AMBER : INK);
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 2); ctx.lineTo(W / 2 + 8, y + 2); ctx.lineTo(W / 2, y + 13);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, y + 62, 17, AMBER);
}

function tape(ctx, x, y, w, h, value, step, label, unit, colour, dangerBelow = null) {
  box(ctx, x, y, w, h);
  const cy = y + h / 2;
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const sy = cy - (v - value) * pxPerUnit;
    if (sy < y + 12 || sy > y + h - 12) continue;
    ctx.strokeStyle = dangerBelow !== null && v <= dangerBelow ? '#ff7a66' : 'rgba(244,236,216,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, sy);
    ctx.lineTo(x + w - 5, sy);
    ctx.stroke();
    text(ctx, String(v), x + w - 21, sy + 5, 14, INK, 'right', 600);
  }
  if (dangerBelow !== null) {
    const dy = cy - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,90,70,0.35)';
    ctx.fillRect(x + 3, clamp(dy, y, y + h), w - 6, y + h - clamp(dy, y, y + h));
  }
  ctx.restore();
  // Current value flag.
  ctx.beginPath();
  ctx.roundRect(x + 4, cy - 17, w - 8, 34, 7);
  ctx.fillStyle = 'rgba(8,12,22,0.92)';
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2, cy + 8, 24, colour);
  text(ctx, label, x + w / 2, y - 8, 13, INK);
  text(ctx, unit, x + w / 2, y + h + 19, 12, 'rgba(244,236,216,0.75)', 'center', 600);
}

function horizon(ctx, x, y, r, f) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-f.roll);
  const pitchPx = clamp(f.pitch, -0.7, 0.7) * r * 1.15;
  ctx.fillStyle = '#3d7dc4';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * r / 32;
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, ly); ctx.lineTo(r * 0.32, ly);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(244,236,216,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fillStyle = AMBER; ctx.fill();
}

function bar(ctx, x, y, w, label, frac, colour) {
  text(ctx, label, x, y + 5, 13, INK, 'left');
  ctx.beginPath();
  ctx.roundRect(x + 52, y - 7, w, 14, 7);
  ctx.fillStyle = 'rgba(10,16,28,0.62)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + 52, y - 7, Math.max(0, w * clamp(frac, 0, 1)), 14, 7);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,236,216,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 52, y - 7, w, 14, 7);
  ctx.stroke();
}

export function drawHud(ctx, W, H, f, project, now, cockpit = false) {
  const knots = f.speed * 1.944;
  const altFt = Math.max(0, f.y * 3.281);
  compassTape(ctx, W, f);
  tape(ctx, 26, H * 0.30, 92, Math.min(300, H * 0.42), knots, 20, 'AIRSPEED', 'knots', CYAN, 58);
  tape(ctx, W - 118, H * 0.30, 92, Math.min(300, H * 0.42), altFt, 200, 'ALTITUDE', 'feet', AMBER);
  if (!cockpit) {
    horizon(ctx, 96, H - 104, 62, f);
    text(ctx, `VS ${f.vy >= 0 ? '+' : ''}${Math.round(f.vy * 197)} fpm`, 96, H - 22, 14, INK);
  }

  // Engine and airframe, bottom right (the cockpit panel carries its own).
  const bx = W - 252, by = cockpit ? H - 252 : H - 140;
  box(ctx, bx - 14, by - 30, 240, 134);
  bar(ctx, bx, by, 150, 'THR', f.throttle, '#ffb066');
  bar(ctx, bx, by + 30, 150, 'FUEL', f.fuel / 100, f.fuel < 18 ? '#ff7a66' : '#a8e6a1');
  bar(ctx, bx, by + 60, 150, 'HULL', f.hull / 100, f.hull < 35 ? '#ff7a66' : CYAN);
  text(ctx, f.flaps ? 'FLAPS DOWN' : 'FLAPS UP', bx + 52, by + 92, 13, f.flaps ? AMBER : 'rgba(244,236,216,0.6)', 'left');

  // Mission card, top left.
  box(ctx, 22, 16, 300, 96);
  text(ctx, f.mission.name, 38, 44, 18, AMBER, 'left');
  const ring = f.mission.rings[f.ringIndex];
  const objective = ring
    ? `Ring ${f.ringIndex + 1} of ${f.mission.rings.length} · ${Math.round(Math.hypot(f.x - ring.x, f.y - ring.y, f.z - ring.z))} m`
    : 'All rings lit — land on runway 36';
  text(ctx, objective, 38, 70, 15, INK, 'left', 600);
  const mm = String(Math.floor(f.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(f.time % 60)).padStart(2, '0');
  text(ctx, `${mm}:${ss}   score ${f.ringScore}`, 38, 96, 15, CYAN, 'left', 600);

  // Ring marker: a diamond on the next gate, clamped to the screen edge.
  if (ring && project) {
    const p = project(ring.x, ring.y, ring.z);
    if (p) {
      const mx = clamp(p.x, 60, W - 60), my = clamp(p.y, 90, H - 90);
      const pulse = 13 + Math.sin(now * 4) * 2.4;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 3;
      ctx.strokeRect(-pulse, -pulse, pulse * 2, pulse * 2);
      ctx.restore();
      text(ctx, `${Math.round(Math.hypot(f.x - ring.x, f.z - ring.z))}m`, mx, my - pulse - 12, 15, AMBER);
    }
  }

  // Warnings, centre screen, impossible to miss.
  const warnings = [];
  if (f.stallWarn) warnings.push(['STALL', '#ff5a46']);
  if (f.terrainWarn) warnings.push(['TERRAIN — PULL UP', '#ff5a46']);
  if (f.fuel < 15 && f.engineOn) warnings.push(['LOW FUEL', AMBER]);
  if (!f.engineOn && f.airborne) warnings.push(['ENGINE OUT — GLIDE HOME', '#ff5a46']);
  if (!f.airborne && f.speed > 3 && f.ringsHit >= f.mission.rings.length) warnings.push(['BRAKE TO A STOP', CYAN]);
  warnings.forEach(([label, colour], i) => {
    if (Math.floor(now * 2.4) % 2 === 0 || label !== 'STALL') {
      const w = label.length * 15 + 44;
      box(ctx, W / 2 - w / 2, H * 0.30 + i * 48, w, 40);
      text(ctx, label, W / 2, H * 0.30 + i * 48 + 27, 21, colour);
    }
  });

  // Radio-style message line.
  if (f.message && now < f.messageUntil) {
    const w = f.message.length * 10.5 + 52;
    box(ctx, W / 2 - w / 2, H - 196, w, 42);
    text(ctx, f.message, W / 2, H - 168, 19, INK);
  }
}
