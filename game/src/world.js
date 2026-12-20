// world.js — the Vesper Isles: analytic terrain, runway, ring routes, towns, weather.
// Everything is deterministic: the same seed always builds the same archipelago,
// so a sortie can be learned, and screenshot states render identically.

export const WORLD = {
  size: 6400,            // metres, square, centred on the origin
  seaLevel: 0,
  runway: { x: 0, z: -1900, heading: 0, length: 760, width: 48, elevation: 14 },
  lighthouse: { x: -1150, z: -1350 },
};

// Island peaks: [x, z, height, radius]. Overlapping gaussians make ridges and
// saddles; the flat apron around the runway is carved back out afterwards.
const PEAKS = [
  [-1500, -1100, 210, 900], [-900, -600, 150, 700], [1300, -900, 260, 950],
  [1900, -200, 180, 760], [-1900, 300, 320, 1050], [-1100, 900, 240, 820],
  [300, 500, 130, 640], [1500, 1100, 340, 1100], [2300, 1700, 220, 800],
  [-400, 1900, 280, 980], [-2100, 2100, 190, 760], [900, 2300, 200, 860],
  [0, -300, 60, 520], [-2600, -300, 150, 700], [2700, 500, 160, 720],
  [600, -1500, 90, 560], [-700, -1700, 110, 600],
];

function hashNoise(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Smooth value noise for crags and colour variation.
export function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hashNoise(xi, zi), b = hashNoise(xi + 1, zi);
  const c = hashNoise(xi, zi + 1), d = hashNoise(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function terrainHeight(x, z) {
  let h = -26; // seabed
  for (const [px, pz, ph, pr] of PEAKS) {
    const dx = x - px, dz = z - pz;
    const d2 = (dx * dx + dz * dz) / (pr * pr);
    if (d2 < 4) h += ph * Math.exp(-d2 * 1.65);
  }
  if (h > 2) h += (noise2(x / 260, z / 260) - 0.5) * 34 + (noise2(x / 70, z / 70) - 0.5) * 9;
  // Flatten the airfield apron so the strip sits on honest ground.
  const r = WORLD.runway;
  const ax = Math.abs(x - r.x), az = Math.abs(z - r.z);
  const apron = Math.max(ax / 340, az / 620);
  if (apron < 1.6) {
    const t = Math.min(1, Math.max(0, (apron - 0.72) / 0.8));
    const s = t * t * (3 - 2 * t);
    h = r.elevation * (1 - s) + h * s;
  }
  return h;
}

export function onRunway(x, z, pad = 0) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 + pad && Math.abs(z - r.z) <= r.length / 2 + pad;
}

// Colour of a terrain facet from its height, steepness and a stable dither.
export function terrainColour(h, slope, x, z, palette) {
  const dith = noise2(x / 130, z / 130) * 0.16 - 0.08;
  let c;
  if (h < 1.2) c = palette.shallow;
  else if (h < 7) c = palette.sand;
  else if (h < 95) c = palette.grass;
  else if (h < 190) c = palette.forest;
  else if (h < 275) c = palette.rock;
  else c = palette.snow;
  if (slope > 0.62 && h > 20) c = palette.rock;
  const shade = 1 + dith - Math.min(0.34, slope * 0.3);
  return [Math.min(255, c[0] * shade), Math.min(255, c[1] * shade), Math.min(255, c[2] * shade)];
}

// Palettes per mission: dawn, morning, storm dusk.
export const PALETTES = {
  dawn: {
    skyTop: '#1d2a5e', skyMid: '#7a5a8f', skyLow: '#f2a65e', sun: '#ffd9a0',
    fog: [242, 166, 110], shallow: [64, 140, 158], sand: [232, 199, 142],
    grass: [96, 152, 84], forest: [52, 110, 70], rock: [128, 106, 96], snow: [245, 240, 235],
    sea: [38, 96, 138],
  },
  morning: {
    skyTop: '#2e6fd8', skyMid: '#7db8ec', skyLow: '#dff2fb', sun: '#fff6d8',
    fog: [205, 232, 246], shallow: [72, 170, 178], sand: [238, 214, 158],
    grass: [104, 172, 88], forest: [56, 126, 76], rock: [138, 120, 108], snow: [250, 250, 252],
    sea: [36, 116, 168],
  },
  dusk: {
    skyTop: '#141233', skyMid: '#4a2c5e', skyLow: '#c85a4a', sun: '#ff9a66',
    fog: [150, 88, 92], shallow: [44, 92, 116], sand: [196, 156, 116],
    grass: [62, 108, 66], forest: [36, 80, 56], rock: [96, 78, 76], snow: [226, 214, 220],
    sea: [26, 66, 104],
  },
};

// Ring routes. Each ring: centre, radius, and the heading you should cross it on.
function ring(x, y, z, headingDeg, radius = 30) {
  return { x, y, z, heading: headingDeg * Math.PI / 180, radius, passed: false, accuracy: 0 };
}

export const MISSIONS = [
  {
    id: 'dawn-ring-run', name: '1 · DAWN RING RUN', palette: 'dawn',
    brief: 'Eight mail rings over the waking isles, then bring her home.',
    fuel: 100, wind: 0.25, par: 240,
    rings: [
      ring(0, 150, -900, 0), ring(650, 190, -350, 40), ring(1250, 260, 250, 20),
      ring(700, 210, 950, -50), ring(-250, 180, 1250, -80), ring(-1150, 300, 750, -130),
      ring(-1450, 220, -150, 180), ring(-700, 160, -1050, 130),
    ],
  },
  {
    id: 'canyon-post', name: '2 · CANYON POST', palette: 'morning',
    brief: 'Low gates between the peaks. Tight fuel — throttle discipline pays.',
    fuel: 62, wind: 0.5, par: 210,
    rings: [
      ring(-500, 120, -1150, -35, 26), ring(-1250, 190, -500, -20, 26),
      ring(-1750, 260, 350, 10, 26), ring(-1050, 210, 1050, 55, 26),
      ring(-150, 150, 1550, 85, 26), ring(850, 230, 1450, 120, 26),
      ring(1550, 320, 800, 165, 26), ring(1150, 180, -150, -160, 26),
      ring(450, 130, -950, -150, 26),
    ],
  },
  {
    id: 'storm-lanterns', name: '3 · STORM LANTERNS', palette: 'dusk',
    brief: 'Dusk squalls are up. Light every lantern ring and land in the gusts.',
    fuel: 85, wind: 1.6, par: 260,
    rings: [
      ring(500, 200, -1050, 30, 34), ring(1500, 300, -250, 10, 34),
      ring(2050, 240, 800, -40, 34), ring(1100, 360, 1650, -95, 34),
      ring(-100, 300, 2050, -110, 34), ring(-1250, 340, 1300, -150, 34),
      ring(-1900, 260, 200, 175, 34), ring(-1100, 190, -800, 120, 34),
    ],
  },
];

// Deterministic scatter: pine trees on the slopes, houses by the strip, clouds.
export function scatterTrees() {
  const trees = [];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 2600 && trees.length < 900; i++) {
    const x = (rnd() - 0.5) * 6000, z = (rnd() - 0.5) * 6000;
    const h = terrainHeight(x, z);
    if (h > 16 && h < 210 && !onRunway(x, z, 160)) trees.push({ x, z, h, s: 0.7 + rnd() * 0.9 });
  }
  return trees;
}

export function scatterClouds() {
  const clouds = [];
  let seed = 987654;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 6200, z: (rnd() - 0.5) * 6200,
      y: 430 + rnd() * 320, r: 130 + rnd() * 240, drift: 2 + rnd() * 4,
    });
  }
  return clouds;
}

export const HOUSES = [
  [-150, -2150], [-185, -1980], [-140, -1820], [165, -2080], [195, -1900],
  [150, -1720], [-230, -2280], [240, -2260], [-120, -1600], [130, -1560],
].map(([x, z]) => ({ x, z, h: terrainHeight(x, z), rot: hashNoise(x, z) * 0.9 - 0.45 }));
