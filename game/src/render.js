// render.js — chase-camera 3D on a 2D canvas: projected heightfield islands,
// sea, runway, rings, towns, clouds and a hand-drawn mail plane in frame.
// No library: a pinhole camera, painter-sorted facets, fog by distance.

import { WORLD, PALETTES, terrainHeight, terrainColour, HOUSES } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (c, fog, t) => [
  Math.round(c[0] + (fog[0] - c[0]) * t),
  Math.round(c[1] + (fog[1] - c[1]) * t),
  Math.round(c[2] + (fog[2] - c[2]) * t),
];
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function createRenderer(canvas, trees, clouds) {
  const ctx = canvas.getContext('2d');
  const heightCache = new Map();
  const heightAt = (x, z) => {
    const key = `${x},${z}`;
    let h = heightCache.get(key);
    if (h === undefined) { h = terrainHeight(x, z); heightCache.set(key, h); }
    return h;
  };

  function draw(f, view) {
    const W = canvas.width, H = canvas.height;
    const palette = PALETTES[f.mission.palette];
    const t = view.time;

    // --- camera: behind and above the plane, looking along its nose ---
    const camPitch = f.pitch * 0.55 - 0.06;
    const fx = Math.sin(f.heading) * Math.cos(camPitch);
    const fy = Math.sin(camPitch);
    const fz = Math.cos(f.heading) * Math.cos(camPitch);
    const back = view.cockpit ? 1.5 : 42;
    const upOff = view.cockpit ? 2.6 : 13;
    const cam = {
      x: f.x - fx * back, y: f.y - fy * back + upOff, z: f.z - fz * back,
    };
    // Camera basis (right, up, forward), with a whisper of the plane's roll.
    let rx = Math.cos(f.heading), rz = -Math.sin(f.heading);
    let ux = -fy * rx, uy = Math.cos(camPitch), uz = -fy * rz;
    const rollCam = f.roll * 0.35;
    const cr = Math.cos(rollCam), sr = Math.sin(rollCam);
    const R = [rx * cr + ux * sr, uy * sr, rz * cr + uz * sr];
    const U = [ux * cr - rx * sr, uy * cr, uz * cr - rz * sr];
    const focal = H * 0.92;

    function camSpace(x, y, z) {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      return {
        right: dx * R[0] + dy * R[1] + dz * R[2],
        up: dx * U[0] + dy * U[1] + dz * U[2],
        depth: dx * fx + dy * fy + dz * fz,
      };
    }
    function projectCam(c) {
      return {
        x: W / 2 + c.right / c.depth * focal,
        y: H / 2 - c.up / c.depth * focal,
        depth: c.depth, scale: focal / c.depth,
      };
    }
    function project(x, y, z) {
      const c = camSpace(x, y, z);
      return c.depth < 4 ? null : projectCam(c);
    }
    // Clip a world polygon against the near plane so ground under the camera
    // fills the frame instead of leaving sky-coloured holes.
    function projectClipped(points) {
      let polyPts = points.map(([x, y, z]) => camSpace(x, y, z));
      const clipped = [];
      for (let i = 0; i < polyPts.length; i++) {
        const a = polyPts[i], b = polyPts[(i + 1) % polyPts.length];
        if (a.depth >= 6) clipped.push(a);
        if ((a.depth - 6) * (b.depth - 6) < 0) {
          const t = (6 - a.depth) / (b.depth - a.depth);
          clipped.push({
            right: a.right + (b.right - a.right) * t,
            up: a.up + (b.up - a.up) * t,
            depth: 6,
          });
        }
      }
      polyPts = clipped;
      return polyPts.length >= 3 ? polyPts.map(projectCam) : null;
    }

    drawSky(ctx, W, H, palette, f, project, t);
    drawTerrain(ctx, W, H, f, palette, projectClipped, heightAt, t);
    drawRunway(ctx, palette, project, projectClipped, t);
    drawHouses(ctx, palette, project);
    drawLighthouse(ctx, palette, project, t);
    drawTrees(ctx, f, palette, project, trees);
    drawRings(ctx, f, project, t);
    drawClouds(ctx, f, palette, project, clouds, t);
    drawShadow(ctx, f, project);
    if (view.cockpit) drawCockpit(ctx, W, H, f, t);
    else drawPlane(ctx, W, H, f, t, view);
    return { project };
  }

  return { draw };
}

function drawSky(ctx, W, H, palette, f, project, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, palette.skyTop);
  g.addColorStop(0.52, palette.skyMid);
  g.addColorStop(0.78, palette.skyLow);
  g.addColorStop(1, palette.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Fading stars up top at dawn and dusk.
  if (f.mission.palette !== 'morning') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 130; i++) {
      const sx = ((i * 733) % 997) / 997 * W;
      const sy = ((i * 389) % 499) / 499 * H * 0.42;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + i));
      ctx.globalAlpha = tw * (1 - sy / (H * 0.5)) * 0.8;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // The sun, low in the east, with a halo the whole scene is lit by.
  const sunDir = { x: 0.82, y: f.mission.palette === 'morning' ? 0.42 : 0.13, z: 0.35 };
  const sp = project(f.x + sunDir.x * 9000, f.y + sunDir.y * 9000, f.z + sunDir.z * 9000);
  if (sp) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, H * 0.55);
    halo.addColorStop(0, 'rgba(255,214,150,0.85)');
    halo.addColorStop(0.18, 'rgba(255,170,100,0.35)');
    halo.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, H * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = palette.sun;
    ctx.fill();
  }
}

function drawTerrain(ctx, W, H, f, palette, projectClipped, heightAt, t) {
  const step = 150, radius = 3450;
  const cx = Math.round(f.x / step) * step, cz = Math.round(f.z / step) * step;
  const quads = [];
  for (let gx = cx - radius; gx < cx + radius; gx += step) {
    for (let gz = cz - radius; gz < cz + radius; gz += step) {
      const mx = gx + step / 2, mz = gz + step / 2;
      const dist = Math.hypot(mx - f.x, mz - f.z);
      if (dist > radius) continue;
      const corners = [
        [gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step],
      ].map(([x, z]) => ({ x, z, h: Math.max(heightAt(x, z), 0) }));
      const screen = projectClipped(corners.map((c) => [c.x, c.h, c.z]));
      if (!screen) continue;
      const hAvg = corners.reduce((s, c) => s + c.h, 0) / 4;
      const slope = Math.max(...corners.map((c) => c.h)) - Math.min(...corners.map((c) => c.h));
      quads.push({ screen, hAvg, slope: slope / step, dist, mx, mz });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) {
    let colour;
    if (q.hAvg < 0.6) {
      // Sea with a slow swell dither and a sun-glitter lane to the east.
      const swell = Math.sin(q.mx / 210 + t * 0.7) * Math.sin(q.mz / 260 - t * 0.5);
      colour = mix(palette.sea, palette.shallow, 0.25 + swell * 0.18);
    } else {
      colour = terrainColour(q.hAvg, q.slope, q.mx, q.mz, palette);
    }
    const fogT = clamp((q.dist - 900) / 2600, 0, 0.88);
    ctx.beginPath();
    q.screen.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = css(mix(colour, palette.fog, fogT));
    ctx.fill();
  }
}

function poly(ctx, points, fill) {
  if (!points || points.some((p) => !p)) return;
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawRunway(ctx, palette, project, projectClipped, t) {
  const r = WORLD.runway, y = r.elevation + 0.4;
  const hw = r.width / 2, hl = r.length / 2;
  poly(ctx, projectClipped([
    [r.x - hw - 14, y - 0.2, r.z - hl - 26], [r.x + hw + 14, y - 0.2, r.z - hl - 26],
    [r.x + hw + 14, y - 0.2, r.z + hl + 26], [r.x - hw - 14, y - 0.2, r.z + hl + 26],
  ]), '#5c6650');
  poly(ctx, projectClipped([
    [r.x - hw, y, r.z - hl], [r.x + hw, y, r.z - hl],
    [r.x + hw, y, r.z + hl], [r.x - hw, y, r.z + hl],
  ]), '#33373d');
  // Threshold piano keys, centreline dashes, touchdown zone marks.
  ctx.fillStyle = 'rgba(245,245,240,0.92)';
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    poly(ctx, [
      project(r.x + i * 6 - 1.6, y + 0.15, r.z - hl + 8), project(r.x + i * 6 + 1.6, y + 0.15, r.z - hl + 8),
      project(r.x + i * 6 + 1.6, y + 0.15, r.z - hl + 44), project(r.x + i * 6 - 1.6, y + 0.15, r.z - hl + 44),
    ], 'rgba(245,245,240,0.92)');
  }
  for (let z = r.z - hl + 70; z < r.z + hl - 40; z += 64) {
    poly(ctx, [
      project(r.x - 1.1, y + 0.15, z), project(r.x + 1.1, y + 0.15, z),
      project(r.x + 1.1, y + 0.15, z + 34), project(r.x - 1.1, y + 0.15, z + 34),
    ], 'rgba(245,245,240,0.85)');
  }
  // Edge lights and a sequenced approach rabbit to the south.
  for (let z = r.z - hl; z <= r.z + hl; z += 76) {
    for (const sx of [-hw - 3, hw + 3]) {
      const p = project(r.x + sx, y + 1, z);
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 0.55), 0, Math.PI * 2); ctx.fillStyle = '#ffd98a'; ctx.fill(); }
    }
  }
  for (let i = 0; i < 7; i++) {
    const p = project(r.x, y + 1.5, r.z - hl - 40 - i * 55);
    if (!p) continue;
    const lit = Math.floor(t * 2.2 - i) % 7 === 0;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.6, p.scale * (lit ? 1.5 : 0.7)), 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ffffff' : 'rgba(255,220,160,0.55)';
    ctx.fill();
  }
}

function drawHouses(ctx, palette, project) {
  for (const house of HOUSES) {
    const base = project(house.x, house.h, house.z);
    if (!base || base.depth > 2600) continue;
    const s = base.scale;
    const w = 13 * s, hgt = 8 * s;
    ctx.fillStyle = '#e8dcc4';
    ctx.fillRect(base.x - w / 2, base.y - hgt, w, hgt);
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - hgt);
    ctx.lineTo(base.x, base.y - hgt - 6.5 * s);
    ctx.lineTo(base.x + w * 0.62, base.y - hgt);
    ctx.closePath();
    ctx.fillStyle = '#a34a3a';
    ctx.fill();
    // Lit windows: the village is awake before the mail plane is.
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(base.x - w * 0.3, base.y - hgt * 0.62, Math.max(1.5, 2.2 * s), Math.max(1.5, 2.6 * s));
    ctx.fillRect(base.x + w * 0.14, base.y - hgt * 0.62, Math.max(1.5, 2.2 * s), Math.max(1.5, 2.6 * s));
  }
}

function drawLighthouse(ctx, palette, project, t) {
  const { x, z } = WORLD.lighthouse;
  const ground = terrainHeight(x, z);
  const base = project(x, ground, z);
  const top = project(x, ground + 46, z);
  if (!base || !top || base.depth > 3400) return;
  const w = Math.max(2, 5.5 * base.scale);
  for (let i = 0; i < 4; i++) {
    const y0 = base.y + (top.y - base.y) * (i / 4);
    const y1 = base.y + (top.y - base.y) * ((i + 1) / 4);
    ctx.fillStyle = i % 2 ? '#c8433a' : '#f2ede2';
    ctx.fillRect(base.x - w * (1 - i * 0.1), y1, w * 2 * (1 - i * 0.1), y0 - y1);
  }
  ctx.beginPath();
  ctx.arc(top.x, top.y - 3 * base.scale, Math.max(2, 3.4 * base.scale), 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9a8';
  ctx.fill();
  // Rotating beam, strongest at dusk.
  const beamA = t * 0.55;
  const reach = 620 * base.scale;
  const grad = ctx.createLinearGradient(top.x, top.y, top.x + Math.cos(beamA) * reach, top.y + Math.sin(beamA) * reach * 0.24);
  grad.addColorStop(0, 'rgba(255,233,168,0.34)');
  grad.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(top.x + Math.cos(beamA) * reach, top.y + Math.sin(beamA) * reach * 0.24 - 26 * base.scale);
  ctx.lineTo(top.x + Math.cos(beamA) * reach, top.y + Math.sin(beamA) * reach * 0.24 + 26 * base.scale);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
}

function drawTrees(ctx, f, palette, project, trees) {
  const visible = [];
  for (const tree of trees) {
    const dist = Math.hypot(tree.x - f.x, tree.z - f.z);
    if (dist < 1750) visible.push({ tree, dist });
  }
  visible.sort((a, b) => b.dist - a.dist);
  for (const { tree } of visible) {
    const p = project(tree.x, tree.h, tree.z);
    if (!p) continue;
    const s = p.scale * tree.s;
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(p.x - 0.7 * s, p.y - 4 * s, 1.4 * s, 4 * s);
    ctx.beginPath();
    ctx.moveTo(p.x - 5 * s, p.y - 3 * s);
    ctx.lineTo(p.x, p.y - 17 * s);
    ctx.lineTo(p.x + 5 * s, p.y - 3 * s);
    ctx.closePath();
    ctx.fillStyle = css(mix(palette.forest, [20, 60, 34], 0.35));
    ctx.fill();
  }
}

function drawRings(ctx, f, project, t) {
  f.mission.rings.forEach((ring, i) => {
    const isNext = i === f.ringIndex;
    const right = [Math.cos(ring.heading), 0, -Math.sin(ring.heading)];
    const pts = [];
    for (let k = 0; k <= 42; k++) {
      const a = k / 42 * Math.PI * 2;
      const px = ring.x + right[0] * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      const pz = ring.z + right[2] * Math.cos(a) * ring.radius;
      pts.push(project(px, py, pz));
    }
    if (pts.some((p) => !p)) return;
    const centre = project(ring.x, ring.y, ring.z);
    const pulse = isNext ? 1 + Math.sin(t * 4) * 0.16 : 1;
    const width = clamp(centre.scale * 1.5, 1.6, 13) * pulse;
    const colour = ring.passed ? 'rgba(110,255,170,' : isNext ? 'rgba(255,196,64,' : 'rgba(96,220,220,';
    // Glow pass, body pass, hot core.
    for (const [wMul, alpha] of [[3.1, 0.14], [1.7, 0.4], [1, 0.95]]) {
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = colour + (ring.passed ? alpha * 0.4 : alpha) + ')';
      ctx.lineWidth = width * wMul;
      ctx.stroke();
    }
    // Lantern beads around the rim.
    for (let k = 0; k < 12; k++) {
      const p = pts[k * 3.5 | 0];
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.2, width * 0.42), 0, Math.PI * 2);
      ctx.fillStyle = ring.passed ? 'rgba(160,255,200,0.7)' : 'rgba(255,236,180,0.95)';
      ctx.fill();
    }
    if (isNext) {
      // A pillar of light so the next gate reads across the whole bay.
      const foot = project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
      if (foot) {
        const grad = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
        grad.addColorStop(0, 'rgba(255,196,64,0.34)');
        grad.addColorStop(1, 'rgba(255,196,64,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(centre.scale * 2.4, 2, 18);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y);
        ctx.lineTo(foot.x, foot.y);
        ctx.stroke();
      }
    }
  });
}

function drawClouds(ctx, f, palette, project, clouds, t) {
  const sorted = [...clouds].sort((a, b) =>
    Math.hypot(b.x - f.x, b.z - f.z) - Math.hypot(a.x - f.x, a.z - f.z));
  for (const cloud of sorted) {
    const cx = cloud.x + ((t * cloud.drift) % 400);
    const p = project(cx, cloud.y, cloud.z);
    if (!p || p.depth < 320) continue;
    const r = cloud.r * p.scale;
    if (r < 6) continue;
    const warm = f.mission.palette !== 'morning';
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * r * 0.42, oy = Math.sin(k * 2.1) * r * 0.1;
      const grad = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.12, 0, p.x + ox, p.y + oy, r * 0.62);
      grad.addColorStop(0, warm ? 'rgba(255,226,204,0.5)' : 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,220,200,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r * 0.62, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawShadow(ctx, f, project) {
  const ground = Math.max(terrainHeight(f.x, f.z), 0);
  const p = project(f.x, ground + 0.6, f.z);
  if (!p) return;
  const alt = f.y - ground;
  const alpha = clamp(0.42 - alt / 900, 0, 0.42);
  if (alpha <= 0.01) return;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 15 * p.scale, 4.6 * p.scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(10,16,28,${alpha})`;
  ctx.fill();
}

// The plane herself, seen from the chase camera: cream fuselage, teal wings,
// a lantern stripe, spinning prop disc, blinking nav lights.
function drawPlane(ctx, W, H, f, t, view) {
  const s = Math.min(W, H) / 620;
  const cx = W / 2 - f.roll * 26 * s;
  const cy = H * 0.63 + f.pitch * 60 * s + Math.sin(t * 2.1) * 2.2 * s;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * 0.82);
  ctx.scale(s * 1.05, s * 0.88);

  const wing = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 16, -6);
    ctx.lineTo(side * 168, 16 + Math.abs(f.roll) * 6);
    ctx.lineTo(side * 172, 30);
    ctx.lineTo(side * 20, 22);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -8, 0, 34);
    g.addColorStop(0, '#2e8f86');
    g.addColorStop(1, '#1c5f5c');
    ctx.fillStyle = g;
    ctx.fill();
    // Lantern stripe and aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(side * 118, 9);
    ctx.lineTo(side * 140, 12);
    ctx.lineTo(side * 141, 26);
    ctx.lineTo(side * 119, 24);
    ctx.closePath();
    ctx.fillStyle = '#f2a65e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,40,40,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(side * 60, 4);
    ctx.lineTo(side * 166, 22);
    ctx.stroke();
    if (f.flaps) {
      ctx.fillStyle = '#174f4c';
      ctx.fillRect(side > 0 ? 34 : -96, 22, 62, 9);
    }
  };
  wing(-1); wing(1);

  // Tailplane and fin.
  ctx.beginPath();
  ctx.moveTo(-58, 74); ctx.lineTo(58, 74); ctx.lineTo(48, 88); ctx.lineTo(-48, 88);
  ctx.closePath();
  ctx.fillStyle = '#26756e';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, 40); ctx.lineTo(4, 6); ctx.lineTo(13, 44); ctx.lineTo(8, 86); ctx.lineTo(-8, 86);
  ctx.closePath();
  ctx.fillStyle = '#f2a65e';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1, 34, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3d6';
  ctx.fill();

  // Fuselage: a tapered body with the mail hatch and registration stripe.
  const body = ctx.createLinearGradient(-24, 0, 24, 0);
  body.addColorStop(0, '#cbb894');
  body.addColorStop(0.5, '#f6ecd4');
  body.addColorStop(1, '#b8a37e');
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.bezierCurveTo(19, -58, 24, -26, 21, 12);
  ctx.bezierCurveTo(18, 48, 11, 76, 5, 92);
  ctx.lineTo(-5, 92);
  ctx.bezierCurveTo(-11, 76, -18, 48, -21, 12);
  ctx.bezierCurveTo(-24, -26, -19, -58, 0, -64);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.fillStyle = '#c8433a';
  ctx.fillRect(-21, 30, 42, 7);
  ctx.fillStyle = 'rgba(70,52,34,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MAIL', 0, 58);

  // Canopy glass with a dawn reflection.
  const glass = ctx.createLinearGradient(-14, -46, 14, -8);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.55, '#4a7d99');
  glass.addColorStop(1, '#274b63');
  ctx.beginPath();
  ctx.ellipse(0, -27, 13.5, 21, 0, 0, Math.PI * 2);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-4.5, -36, 4.6, 9, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();

  // Propeller: translucent disc plus two blurred blades, speed by throttle.
  const spin = t * (14 + f.throttle * 46);
  ctx.beginPath();
  ctx.ellipse(0, -66, 46, 10.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,30,36,${0.10 + f.throttle * 0.13})`;
  ctx.fill();
  ctx.save();
  ctx.translate(0, -66);
  ctx.scale(1, 0.23);
  ctx.rotate(spin);
  ctx.fillStyle = 'rgba(24,24,30,0.5)';
  ctx.fillRect(-46, -3.4, 92, 6.8);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, -66, 6.4, 0, Math.PI * 2);
  ctx.fillStyle = '#8a6a44';
  ctx.fill();

  // Fixed gear legs and spats.
  ctx.strokeStyle = '#3a3f46';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 13, 18);
    ctx.lineTo(side * 27, 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(side * 28, 50, 7.5, 12, side * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#2e8f86';
    ctx.fill();
  }

  // Nav lights: port red, starboard green, tail strobe.
  const blink = (t % 1.4) < 0.12;
  const light = (x, y, colour, r = 4) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
    g.addColorStop(0, colour);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
  };
  light(-170, 24, 'rgba(255,70,60,0.95)');
  light(170, 24, 'rgba(70,255,140,0.95)');
  if (blink) light(0, 92, 'rgba(255,255,255,1)', 5);
  ctx.restore();
}

// Cockpit view: glareshield, panel, yoke and the nose over the terrain.
function drawCockpit(ctx, W, H, f, t) {
  const s = Math.min(W, H) / 620;
  // Nose and prop arc at the bottom centre.
  ctx.save();
  ctx.translate(W / 2, H * 0.86);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.ellipse(0, 26, 74, 62, 0, Math.PI, Math.PI * 2);
  const nose = ctx.createLinearGradient(0, -40, 0, 30);
  nose.addColorStop(0, '#f6ecd4');
  nose.addColorStop(1, '#a98f68');
  ctx.fillStyle = nose;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -34, 128, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,30,36,${0.08 + f.throttle * 0.1})`;
  ctx.fill();
  ctx.restore();

  // Panel with lit gauges (the tapes in instruments.js carry the numbers).
  const panelY = H * 0.845;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, panelY + 30 * s);
  ctx.quadraticCurveTo(W / 2, panelY - 58 * s, W, panelY + 30 * s);
  ctx.lineTo(W, H);
  ctx.closePath();
  const panel = ctx.createLinearGradient(0, panelY - 60 * s, 0, H);
  panel.addColorStop(0, '#2b3038');
  panel.addColorStop(1, '#14181f');
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,150,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const gauge = (gx, gy, r, frac, colour, label) => {
    ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1117'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,230,210,0.7)'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
      ctx.lineTo(gx + Math.cos(a) * r * 0.94, gy + Math.sin(a) * r * 0.94);
      ctx.strokeStyle = 'rgba(240,230,210,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(a) * r * 0.78, gy + Math.sin(a) * r * 0.78);
    ctx.strokeStyle = colour; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(240,230,210,0.85)';
    ctx.font = `600 ${Math.max(10, r * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, gx, gy + r * 0.52);
  };
  const gy = H * 0.935, gr = 44 * s;
  gauge(W * 0.16, gy, gr, f.speed / 120, '#ffd98a', 'KNOTS');
  gauge(W * 0.30, gy, gr, (f.y % 1000) / 1000, '#9fe8ff', 'ALT');
  gauge(W * 0.70, gy, gr, f.fuel / 100, f.fuel < 18 ? '#ff7a66' : '#a8e6a1', 'FUEL');
  gauge(W * 0.84, gy, gr, f.throttle, '#ffb066', 'THR');

  // Yoke that moves with the stick.
  ctx.save();
  ctx.translate(W / 2, H * 0.96);
  ctx.rotate(f.roll * 0.55);
  ctx.strokeStyle = '#0d0f13';
  ctx.lineWidth = 13 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-74 * s, -16 * s);
  ctx.quadraticCurveTo(0, 20 * s, 74 * s, -16 * s);
  ctx.stroke();
  ctx.restore();
}
