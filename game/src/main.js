// main.js — LANTERN MAIL: screens, input, game loop and screenshot states.
// Fly the dawn mail over the Vesper Isles: light every lantern ring in order,
// mind fuel and hull, then land back on runway 36 and roll to a stop.

import { MISSIONS, scatterTrees, scatterClouds, terrainHeight } from './world.js';
import { newFlight, stepFlight, scoreSortie, say } from './flight.js';
import { createRenderer } from './render.js';
import { drawHud } from './instruments.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('sky');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
const renderer = createRenderer(canvas, scatterTrees(), scatterClouds());
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let screen = 'menu';           // menu | fly | debrief | crash
let missionIndex = 0;
let flight = attractFlight(0);
let cockpit = false;
let paused = false;
let muted = false;
let clock = 0;
let lastRingCount = 0, wasAirborne = false, stallHornAt = 0;
const keys = new Set();
const mouse = { x: 0, y: 0, down: false, seen: false };
let menuButtons = [];
let bestScore = Number(localStorage.getItem('lantern-mail-best') || 0);

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

// The title-screen aeroplane, circling the bay on its own.
function attractFlight(index) {
  const f = newFlight(MISSIONS[index]);
  f.x = -700; f.z = -300; f.y = 300;
  f.heading = 0.9; f.speed = 58; f.throttle = 0.66; f.airborne = true;
  f.fuel = 100; f.ringIndex = 0;
  return f;
}

function startMission(index) {
  missionIndex = index;
  const mission = structuredClone(MISSIONS[index]);
  flight = newFlight(mission);
  screen = 'fly';
  paused = false;
  lastRingCount = 0;
  wasAirborne = false;
  say(flight, 'THROTTLE UP (W) — rotate at 70 knots with ↑', clock);
  statusEl.textContent = `${mission.name}. ${mission.brief}`;
  audio.unlock();
}

function readControls() {
  const c = { pitchIn: 0, rollIn: 0, throttleIn: 0, brake: false };
  if (keys.has('ArrowUp')) c.pitchIn += 1;
  if (keys.has('ArrowDown')) c.pitchIn -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) c.rollIn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) c.rollIn += 1;
  if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) c.throttleIn += 1;
  if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) c.throttleIn -= 1;
  if (keys.has('Space')) c.brake = true;
  if (mouse.down && mouse.seen) {
    c.rollIn += Math.max(-1, Math.min(1, (mouse.x / innerWidth - 0.5) * 2.6));
    c.pitchIn += Math.max(-1, Math.min(1, (0.5 - mouse.y / innerHeight) * 2.6));
  }
  c.pitchIn = Math.max(-1, Math.min(1, c.pitchIn));
  c.rollIn = Math.max(-1, Math.min(1, c.rollIn));
  return c;
}

function update(dt) {
  clock += dt;
  if (screen === 'menu') {
    const f = flight;
    f.heading += dt * 0.11;
    f.roll += ((-0.34) - f.roll) * dt * 2;
    f.x += Math.sin(f.heading) * f.speed * dt;
    f.z += Math.cos(f.heading) * f.speed * dt;
    f.y = 300 + Math.sin(clock * 0.24) * 26;
    f.pitch = Math.sin(clock * 0.24 + 1.2) * 0.05;
    return;
  }
  if (screen !== 'fly' || paused) return;
  stepFlight(flight, readControls(), dt, clock);
  audio.update(flight);

  if (flight.ringsHit > lastRingCount) {
    lastRingCount = flight.ringsHit;
    const ring = flight.mission.rings[flight.ringsHit - 1];
    audio.ringLit(ring ? ring.accuracy : 0.5);
  }
  if (wasAirborne && !flight.airborne && !flight.crashed) audio.thump(flight.touchdownRate > 3.4);
  wasAirborne = flight.airborne;
  if (flight.stallWarn && clock > stallHornAt) { audio.stallHorn(); stallHornAt = clock + 0.9; }
  if (flight.crashed) { screen = 'crash'; audio.crash(); }
  if (flight.finished) {
    screen = 'debrief';
    audio.fanfare();
    const total = scoreSortie(flight).total;
    if (total > bestScore) { bestScore = total; localStorage.setItem('lantern-mail-best', String(total)); }
  }
}

function panel(x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fillStyle = 'rgba(9,14,28,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,64,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function line(str, x, y, size, colour = '#f4ecd8', align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function drawMenu(W, H) {
  const x = Math.max(28, W * 0.045), y = H * 0.07;
  const w = Math.min(560, W * 0.52);
  panel(x, y, w, H * 0.86);
  line('LANTERN MAIL', x + 34, y + 66, 54, '#ffc440', 'left', 800);
  line('dawn sorties over the Vesper Isles', x + 36, y + 98, 20, '#7fe3e0');
  line('Light every lantern ring in order, mind your fuel', x + 36, y + 132, 17);
  line('and hull, then land on runway 36 and roll to a stop.', x + 36, y + 156, 17);

  menuButtons = [];
  MISSIONS.forEach((m, i) => {
    const by = y + 184 + i * 92;
    ctx.beginPath();
    ctx.roundRect(x + 30, by, w - 60, 78, 12);
    ctx.fillStyle = i === missionIndex ? 'rgba(255,196,64,0.20)' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = i === missionIndex ? '#ffc440' : 'rgba(244,236,216,0.3)';
    ctx.lineWidth = i === missionIndex ? 2.2 : 1.2;
    ctx.stroke();
    line(m.name, x + 52, by + 34, 22, '#f4ecd8', 'left', 750);
    line(m.brief, x + 52, by + 60, 15.5, 'rgba(244,236,216,0.82)');
    menuButtons.push({ x: x + 30, y: by, w: w - 60, h: 78, index: i });
  });

  const cy = y + 184 + 3 * 92 + 16;
  line('W / S throttle · ↑ ↓ pitch · A D or ← → bank', x + 36, cy, 16.5, '#f4ecd8');
  line('F flaps · Space brake · C cockpit · P pause · M mute', x + 36, cy + 26, 16.5);
  line('Hold the mouse to steer · wheel trims throttle', x + 36, cy + 52, 16.5);
  line('Click a sortie or press 1–3 · Enter flies the lit one', x + 36, cy + 86, 17, '#ffc440', 'left', 750);
  if (bestScore > 0) line(`Best sortie score: ${bestScore}`, x + 36, cy + 116, 16, '#7fe3e0');
}

function drawDebrief(W, H, crashed) {
  const s = scoreSortie(flight);
  const w = Math.min(620, W * 0.62), h = crashed ? 430 : 560;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(x, y, w, h);
  if (crashed) {
    line('SORTIE LOST', W / 2, y + 78, 46, '#ff7a66', 'center', 800);
    line(flight.crashReason || 'The mail did not get through.', W / 2, y + 122, 20);
    line(`Rings lit: ${flight.ringsHit} of ${flight.mission.rings.length}`, W / 2, y + 176, 20, '#7fe3e0');
    line('The isles forgive. The hillside, less so.', W / 2, y + 214, 17, 'rgba(244,236,216,0.85)');
  } else {
    line('MAIL DELIVERED', W / 2, y + 72, 46, '#ffc440', 'center', 800);
    line(`${flight.mission.name} · grade ${s.grade}`, W / 2, y + 112, 21, '#7fe3e0');
    const rows = [
      ['Lantern rings', s.ringScore], ['Time bonus', s.timeBonus],
      ['Fuel remaining', s.fuelBonus], ['Hull intact', s.hullBonus],
      ['Landing touch', s.landingBonus],
    ];
    rows.forEach(([label, value], i) => {
      line(label, x + 90, y + 172 + i * 44, 20);
      line(String(value), x + w - 90, y + 172 + i * 44, 20, '#f4ecd8', 'right', 750);
    });
    ctx.strokeStyle = 'rgba(255,196,64,0.5)';
    ctx.beginPath(); ctx.moveTo(x + 80, y + 172 + 5 * 44 - 26); ctx.lineTo(x + w - 80, y + 172 + 5 * 44 - 26); ctx.stroke();
    line('TOTAL', x + 90, y + 172 + 5 * 44 + 16, 24, '#ffc440', 'left', 800);
    line(String(s.total), x + w - 90, y + 172 + 5 * 44 + 16, 28, '#ffc440', 'right', 800);
    if (bestScore > 0) line(`Best: ${bestScore}`, W / 2, y + h - 74, 16, '#7fe3e0', 'center');
  }
  line('R fly it again · Esc back to the hangar', W / 2, y + h - 34, 17, '#f4ecd8', 'center', 700);
}

function draw() {
  const W = canvas.width, H = canvas.height;
  const { project } = renderer.draw(flight, { cockpit: cockpit && screen !== 'menu', time: clock });
  if (screen === 'menu') drawMenu(W, H);
  else {
    drawHud(ctx, W, H, flight, project, clock, cockpit);
    if (paused && screen === 'fly') {
      panel(W / 2 - 190, H / 2 - 70, 380, 140);
      line('PAUSED', W / 2, H / 2 - 8, 38, '#ffc440', 'center', 800);
      line('P to resume · R restart · Esc hangar', W / 2, H / 2 + 36, 17, '#f4ecd8', 'center');
    }
    if (screen === 'debrief') drawDebrief(W, H, false);
    if (screen === 'crash') drawDebrief(W, H, true);
  }
  if (muted) line('MUTED (M)', canvas.width - 24, 34, 15, 'rgba(244,236,216,0.8)', 'right');
}

// --- screenshot states: real frames of real play, posed deterministically ---
function poseShot(kind) {
  clock = 42.5;
  if (kind === 'start') {
    screen = 'menu';
    flight = attractFlight(0);
    flight.x = -620; flight.z = -520; flight.y = 310; flight.heading = 0.75; flight.roll = -0.3;
  } else if (kind === 'play') {
    startMission(0);
    const f = flight;
    f.mission.rings[0].passed = true; f.mission.rings[1].passed = true;
    f.ringIndex = 2; f.ringsHit = 2; f.ringScore = 1710; f.time = 96;
    f.x = 1005; f.z = -35; f.y = 242; f.heading = 0.55; f.pitch = 0.07; f.roll = -0.38;
    f.speed = 64; f.throttle = 0.72; f.fuel = 81; f.hull = 100; f.airborne = true; f.vy = 4.2;
    say(f, 'RING LIT — mail away', clock);
  } else if (kind === 'cockpit') {
    startMission(2);
    cockpit = true;
    const f = flight;
    f.mission.rings[0].passed = true;
    f.ringIndex = 1; f.ringsHit = 1; f.ringScore = 890; f.time = 74;
    f.x = 980; f.z = -620; f.y = 292; f.heading = 0.62; f.pitch = 0.04; f.roll = 0.3;
    f.speed = 71; f.throttle = 0.8; f.fuel = 63; f.hull = 88; f.airborne = true; f.vy = 2.6;
    say(f, 'Squall line ahead — keep her wings level', clock);
  } else if (kind === 'end') {
    startMission(0);
    const f = flight;
    f.mission.rings.forEach((r) => { r.passed = true; });
    f.ringIndex = 8; f.ringsHit = 8; f.ringScore = 6120; f.time = 231;
    f.x = 0; f.z = -1760; f.y = terrainHeight(0, -1760) + 2.2;
    f.heading = 0.04; f.speed = 0; f.throttle = 0; f.fuel = 34; f.hull = 92;
    f.airborne = false; f.finished = true; f.landed = true; f.bestLanding = 1.3; f.airTime = 220;
    f.message = '';
    screen = 'debrief';
    bestScore = Math.max(bestScore, scoreSortie(f).total);
  }
}

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  audio.unlock();
  if (e.code === 'KeyM') muted = audio.toggleMute();
  if (screen === 'menu') {
    if (e.code === 'Digit1') startMission(0);
    if (e.code === 'Digit2') startMission(1);
    if (e.code === 'Digit3') startMission(2);
    if (e.code === 'Enter') startMission(missionIndex);
    if (e.code === 'ArrowDown') { missionIndex = (missionIndex + 1) % 3; flight = attractFlight(missionIndex); }
    if (e.code === 'ArrowUp') { missionIndex = (missionIndex + 2) % 3; flight = attractFlight(missionIndex); }
    return;
  }
  if (e.code === 'KeyF' && screen === 'fly') {
    flight.flaps = !flight.flaps;
    say(flight, flight.flaps ? 'FLAPS DOWN — slow and floaty' : 'FLAPS UP — clean wing', clock);
  }
  if (e.code === 'KeyC') cockpit = !cockpit;
  if (e.code === 'KeyP' && screen === 'fly') paused = !paused;
  if (e.code === 'KeyR') startMission(missionIndex);
  if (e.code === 'Escape') { screen = 'menu'; flight = attractFlight(missionIndex); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; });
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true;
  if (screen === 'menu') {
    const dpr = canvas.width / innerWidth;
    const px = e.clientX * dpr, py = e.clientY * dpr;
    const hit = menuButtons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    if (hit) startMission(hit.index);
  }
});
addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  if (screen === 'fly') flight.throttle = Math.max(0, Math.min(1, flight.throttle - Math.sign(e.deltaY) * 0.06));
}, { passive: true });

if (shot) {
  poseShot(shot);
  draw();
  requestAnimationFrame(draw);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
