// flight.js — the mail plane: state, physics, stall, damage, mission scoring.
// A forgiving arcade model with honest trade-offs: climb costs speed, speed
// buys turn rate, flaps buy lift at the price of drag, fuel is a decision.

import { WORLD, terrainHeight, onRunway } from './world.js';

export const PLANE = {
  stallSpeed: 27, rotateSpeed: 36, maxSpeed: 118, cruise: 62,
  maxPitch: 0.62, maxRoll: 1.15,
};

export function newFlight(mission) {
  const r = WORLD.runway;
  return {
    mission,
    x: r.x, z: r.z - r.length / 2 + 60, y: r.elevation + 2.2,
    heading: 0, pitch: 0, roll: 0, speed: 0, vy: 0,
    throttle: 0, flaps: false, brake: false, gearDown: true,
    fuel: mission.fuel, hull: 100, engineOn: true,
    airborne: false, landed: false, crashed: false, finished: false,
    ringIndex: 0, ringsHit: 0, ringScore: 0, time: 0, airTime: 0,
    gustPhase: Math.random() * 10, message: '', messageUntil: 0,
    stallWarn: false, terrainWarn: false, touchdownRate: 0, bestLanding: null,
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// controls: { pitchIn, rollIn, throttleIn, brake } each in [-1, 1] / boolean.
export function stepFlight(f, controls, dt, now) {
  if (f.crashed || f.finished) return;
  f.time += dt;
  const wind = f.mission.wind;
  f.gustPhase += dt * (0.6 + wind * 0.5);
  const gust = Math.sin(f.gustPhase * 1.7) * wind + Math.sin(f.gustPhase * 4.3) * wind * 0.45;

  // Throttle and engine.
  f.throttle = clamp(f.throttle + controls.throttleIn * dt * 0.55, 0, 1);
  if (f.fuel <= 0) { f.fuel = 0; f.engineOn = false; }
  const thrust = f.engineOn ? f.throttle : 0;
  if (f.engineOn && f.throttle > 0.02) f.fuel = Math.max(0, f.fuel - dt * (0.10 + f.throttle * 0.34));

  // Attitude: pitch and roll chase the stick, slower when slow (mushy controls).
  const authority = clamp(f.speed / 46, 0.25, 1);
  const pitchTarget = controls.pitchIn * PLANE.maxPitch * authority;
  f.pitch += (pitchTarget - f.pitch) * Math.min(1, dt * 2.6);
  const rollTarget = controls.rollIn * PLANE.maxRoll * authority + gust * 0.05;
  f.roll += (rollTarget - f.roll) * Math.min(1, dt * 3.2);

  // Coordinated turn: banked lift turns the nose; faster turns wider.
  if (f.airborne && f.speed > 8) {
    f.heading += Math.tan(f.roll) * 9.81 / Math.max(24, f.speed) * dt;
  } else if (!f.airborne && f.speed > 4) {
    f.heading += controls.rollIn * dt * 0.35; // nose-wheel steering on the strip
  }

  // Energy: thrust and gravity trade against drag, flaps and the air brake.
  const drag = 0.0017 * f.speed * f.speed + (f.flaps ? 1.7 : 0) + (controls.brake && f.airborne ? 5.5 : 0);
  const accel = thrust * 15.5 - drag - Math.sin(f.pitch) * 9.81 * (f.airborne ? 1 : 0.15);
  f.speed = clamp(f.speed + accel * dt, 0, PLANE.maxSpeed);
  if (!f.airborne && controls.brake) f.speed = Math.max(0, f.speed - dt * 16);

  // Lift, stall and vertical speed.
  const liftSpeed = PLANE.stallSpeed - (f.flaps ? 6 : 0);
  f.stallWarn = f.airborne && f.speed < liftSpeed + 5;
  if (f.airborne) {
    f.airTime += dt;
    let vy = Math.sin(f.pitch) * f.speed * 0.92;
    if (f.speed < liftSpeed) {
      vy = Math.min(vy - (liftSpeed - f.speed) * 0.85, -1.5 - (liftSpeed - f.speed) * 0.6);
      f.pitch -= dt * 0.5;                       // nose drops on its own
    }
    vy += gust * 1.6;                            // squall lift and sink
    f.vy += (vy - f.vy) * Math.min(1, dt * 2.2);
  } else {
    f.vy = 0;
    if (f.speed >= PLANE.rotateSpeed && controls.pitchIn > 0.25) {
      f.airborne = true;
      f.vy = 3.5;
      say(f, 'AIRBORNE — climb out over the bay', now);
    }
  }

  // Move.
  const fx = Math.sin(f.heading), fz = Math.cos(f.heading);
  f.x += fx * f.speed * dt + gust * dt * 2.2;
  f.z += fz * f.speed * dt;
  f.y += f.vy * dt;
  const bound = WORLD.size / 2 + 400;
  f.x = clamp(f.x, -bound, bound);
  f.z = clamp(f.z, -bound, bound);

  // Ground contact: a landing, a bounce, or a crash — read from the numbers.
  const ground = Math.max(terrainHeight(f.x, f.z), WORLD.seaLevel);
  const clearance = f.y - ground;
  f.terrainWarn = f.airborne && clearance < 42 && f.vy < -3;
  if (f.airborne && clearance <= 2.2) {
    const sink = -f.vy;
    const gentle = sink < 5.5 && Math.abs(f.roll) < 0.42 && f.pitch > -0.22;
    if (gentle && f.speed > 18) {
      f.airborne = false;
      f.y = ground + 2.2;
      f.pitch = 0; f.roll *= 0.3; f.vy = 0;
      f.touchdownRate = sink;
      const onStrip = onRunway(f.x, f.z, 6);
      if (!onStrip) { damage(f, 9, 'ROUGH FIELD LANDING', now); }
      else if (sink > 3.4) { damage(f, 5, 'HARD ARRIVAL — the mail felt that', now); }
      else say(f, sink < 1.6 ? 'GREASED IT — butter on the strip' : 'TOUCHDOWN — roll out and brake', now);
      if (onStrip) f.bestLanding = sink;
    } else if (sink < 11 && f.speed > 30) {
      f.y = ground + 2.2;
      f.vy = Math.abs(f.vy) * 0.45;               // bounce, with a bill
      damage(f, 14, 'BOUNCED — go around or commit', now);
    } else {
      crash(f, ground <= 1 ? 'DITCHED IN THE BAY' : 'STRUCK THE HILLSIDE', now);
    }
  }
  if (!f.airborne) {
    f.y = Math.max(terrainHeight(f.x, f.z), WORLD.seaLevel) + 2.2;
    if (!onRunway(f.x, f.z, 30) && f.speed > 26) damage(f, dt * 6, 'ROUGH GROUND', now);
    // Sortie complete: every ring lit, back on the strip, rolled to a stop.
    if (f.ringsHit >= f.mission.rings.length && onRunway(f.x, f.z, 10) && f.speed < 2 && f.airTime > 20) {
      f.finished = true;
      f.landed = true;
    }
  }

  // Rings: crossing near the centre scores by accuracy.
  const ring = f.mission.rings[f.ringIndex];
  if (ring && f.airborne) {
    const dx = f.x - ring.x, dy = f.y - ring.y, dz = f.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < ring.radius) {
      const accuracy = 1 - dist / ring.radius;
      ring.passed = true;
      ring.accuracy = accuracy;
      f.ringsHit += 1;
      f.ringIndex += 1;
      f.ringScore += Math.round(400 + accuracy * 600);
      say(f, accuracy > 0.8 ? 'DEAD CENTRE — the lantern flares' : 'RING LIT — mail away', now);
      f.ringFlash = now;
    }
  }
}

export function damage(f, amount, why, now) {
  if (f.crashed) return;
  f.hull = Math.max(0, f.hull - amount);
  say(f, why, now);
  if (f.hull <= 0) crash(f, 'THE AIRFRAME GIVES UP', now);
}

export function crash(f, why, now) {
  f.crashed = true;
  f.crashReason = why;
  f.hull = Math.min(f.hull, 12);
  say(f, why, now);
}

export function say(f, text, now) {
  f.message = text;
  f.messageUntil = now + 3.4;
}

// Final debrief numbers for the end screen.
export function scoreSortie(f) {
  const timeBonus = Math.max(0, Math.round((f.mission.par - f.time) * 6));
  const fuelBonus = Math.round(f.fuel * 9);
  const hullBonus = Math.round(f.hull * 7);
  const landingBonus = f.bestLanding === null ? 0 : Math.max(0, Math.round(500 - f.bestLanding * 110));
  const total = f.ringScore + timeBonus + fuelBonus + hullBonus + landingBonus;
  const grade = !f.finished ? '—' : total > 8200 ? 'S' : total > 6800 ? 'A' : total > 5200 ? 'B' : total > 3600 ? 'C' : 'D';
  return { ringScore: f.ringScore, timeBonus, fuelBonus, hullBonus, landingBonus, total, grade };
}
