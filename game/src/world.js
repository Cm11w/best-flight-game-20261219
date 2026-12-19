// HEAVY / LIGHT — world geometry: island shapes, landmark placement and the home
// runway. Everything is derived from each port's fixed seed, so the archipelago is
// identical on every frame and every machine; the renderer only projects it.
import { SKY_PORTS, HOME_PORT, makeRng } from './data.js';
import { RUNWAY_HEADING_RAD } from './engine.js';

// Peak height of an island by type: volcanoes and mesas stand tall enough to matter
// when a heavy Moth is sinking toward a pickup ring.
export function islandPeakM(port) {
  switch (port.type) {
    case 'volcano': return 150;
    case 'mesa': return 105;
    case 'lighthouse': return 62;
    case 'market': return 44;
    case 'harbour': return 38;
    default: return 30;
  }
}

// Deterministic decorations for one island: palm trees, houses, boats and rocks at
// fixed offsets inside the island radius. Cached per port after first build.
const featureCache = new Map();
export function islandFeatures(port) {
  if (featureCache.has(port.id)) return featureCache.get(port.id);
  const rng = makeRng(port.seed);
  const trees = [];
  const houses = [];
  const boats = [];
  const treeCount = 16 + Math.floor(rng() * 14);
  for (let i = 0; i < treeCount; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = (0.18 + rng() * 0.68) * port.radius;
    trees.push({ dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, size: 0.7 + rng() * 0.8, lean: rng() - 0.5 });
  }
  const houseCount = port.type === 'market' || port.type === 'harbour' ? 12 : 6;
  for (let i = 0; i < houseCount; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = (0.12 + rng() * 0.5) * port.radius;
    houses.push({
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist,
      w: 26 + rng() * 30,
      roof: ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#4361ee'][Math.floor(rng() * 5)],
    });
  }
  for (let i = 0; i < 5; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = port.radius * (1.08 + rng() * 0.35);
    boats.push({ dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, angle: rng() * Math.PI * 2 });
  }
  const features = { trees, houses, boats };
  featureCache.set(port.id, features);
  return features;
}

// The home runway: a 640 m strip through Kite Home on RUNWAY_HEADING_RAD, returned
// as four world corners plus threshold points so render and landing agree exactly.
export function runwayGeometry() {
  const halfLength = 320;
  const halfWidth = 26;
  const along = { x: Math.cos(RUNWAY_HEADING_RAD), y: Math.sin(RUNWAY_HEADING_RAD) };
  const across = { x: -along.y, y: along.x };
  const corner = (a, b) => ({
    x: HOME_PORT.x + along.x * a + across.x * b,
    y: HOME_PORT.y + along.y * a + across.y * b,
  });
  return {
    corners: [corner(-halfLength, -halfWidth), corner(halfLength, -halfWidth), corner(halfLength, halfWidth), corner(-halfLength, halfWidth)],
    thresholdNear: corner(-halfLength, 0),
    thresholdFar: corner(halfLength, 0),
    centreline: [corner(-halfLength, 0), corner(halfLength, 0)],
    headingRad: RUNWAY_HEADING_RAD,
  };
}

// Ports sorted far to near from the aircraft, for painter's-order rendering.
export function portsByDistance(state) {
  return SKY_PORTS
    .map((port) => ({ port, distanceM: Math.hypot(port.x - state.x, port.y - state.y) }))
    .sort((a, b) => b.distanceM - a.distanceM);
}

// Compass point name for a heading in degrees, for HUD readouts.
export function compassPoint(headingDeg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(((headingDeg % 360) + 360) % 360 / 45) % 8];
}

export function headingDegrees(headingRad) {
  // Chart north is +y; aviation heading counts clockwise from north.
  const deg = 90 - headingRad * 180 / Math.PI;
  return ((deg % 360) + 360) % 360;
}
