// HEAVY / LIGHT — chase-view renderer. Hand-rolled perspective projection on Canvas
// 2D: the world is a flat chart of islands, the camera sits behind and above the
// Moth, and every port, ring, storm column and falling crate is projected from its
// real chart position. Golden-hour light, saturated colours, dense layered terrain
// so the scene still reads when shrunk to a contact sheet.
import { SKY_PORTS, HOME_PORT, cargoTypeById, makeRng } from './data.js';
import {
  objectiveFor, modifiersFor, ringLabelVisible, stormLabelRangeM,
  DROP_RING_RADIUS_M, PICKUP_RING_RADIUS_M,
} from './engine.js';
import { islandFeatures, islandPeakM, portsByDistance, runwayGeometry } from './world.js';

const FOCAL = 780;

// Project a chart point (x east, y north, altitude metres) to screen space.
// Returns null behind the camera. scale = pixels per metre at that depth.
export function projectPoint(state, x, y, altitudeM, width, height) {
  const dx = x - state.x;
  const dy = y - state.y;
  const cosH = Math.cos(state.headingRad);
  const sinH = Math.sin(state.headingRad);
  const forward = dx * cosH + dy * sinH;
  const right = dx * sinH - dy * cosH;
  if (forward < -160) return null;
  const depth = Math.max(38, forward + 70);
  const horizonY = height * 0.40 - state.pitch * 340 + Math.sin(state.roll) * 26;
  const cameraAltM = state.altitudeM + 58;
  return {
    x: width / 2 + (right / depth) * FOCAL - Math.sin(state.roll) * 30,
    y: horizonY + ((cameraAltM - altitudeM) / depth) * FOCAL * 0.92,
    scale: FOCAL / depth,
    forward,
    right,
  };
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSkyAndSea(ctx, state, width, height, timeSec) {
  const horizonY = height * 0.40 - state.pitch * 340;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 60);
  sky.addColorStop(0, '#274690');
  sky.addColorStop(0.45, '#4f86c6');
  sky.addColorStop(0.78, '#f2a65a');
  sky.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizonY + 70);

  // Low golden sun ahead-left, with a halo that warms the whole frame.
  const sunX = width * 0.76 - Math.sin(state.headingRad) * 90;
  const sunY = horizonY - 118;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 260);
  halo.addColorStop(0, 'rgba(255,236,170,0.95)');
  halo.addColorStop(0.25, 'rgba(255,190,90,0.45)');
  halo.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 280, sunY - 280, 560, 560);
  ellipse(ctx, sunX, sunY, 44, 44, '#fff3c4');
  ellipse(ctx, sunX, sunY, 34, 34, '#ffe89a');

  // Layered clouds drifting against the heading, warm-lit undersides.
  const cloudRng = makeRng(4242);
  for (let i = 0; i < 26; i++) {
    const seedX = cloudRng();
    const seedY = cloudRng();
    const drift = ((seedX + timeSec * 0.004 * (0.4 + seedY)) % 1.25) - 0.12;
    const cx = drift * width - Math.sin(state.headingRad) * 140 * seedY;
    const cy = 34 + seedY * (horizonY - 90);
    const s = 0.42 + seedY * 0.85;
    ctx.fillStyle = 'rgba(255,214,178,0.85)';
    for (const [ox, oy, r] of [[0, 0, 42], [-38, 8, 30], [40, 9, 32], [8, -14, 30]]) {
      ellipse(ctx, cx + ox * s, cy + oy * s, r * s * 1.5, r * s * 0.52, 'rgba(255,222,190,0.88)');
    }
    ellipse(ctx, cx, cy - 8 * s, 52 * s, 20 * s, 'rgba(255,248,238,0.95)');
  }

  // Sea: deep teal at the horizon to bright lagoon turquoise under the aircraft.
  const sea = ctx.createLinearGradient(0, horizonY, 0, height);
  sea.addColorStop(0, '#1d6f8e');
  sea.addColorStop(0.35, '#1789a8');
  sea.addColorStop(0.72, '#12a5b4');
  sea.addColorStop(1, '#0e7d96');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Sun glitter path and moving wavelets so the water is never an empty slab.
  ctx.fillStyle = 'rgba(255,220,150,0.20)';
  ctx.beginPath();
  ctx.moveTo(sunX - 26, horizonY + 4);
  ctx.lineTo(sunX + 26, horizonY + 4);
  ctx.lineTo(sunX + 150, height);
  ctx.lineTo(sunX - 190, height);
  ctx.closePath();
  ctx.fill();
  const waveRng = makeRng(777);
  ctx.strokeStyle = 'rgba(220,250,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const wx = waveRng() * width;
    const wy = horizonY + 14 + Math.pow(waveRng(), 1.6) * (height - horizonY - 30);
    const len = 8 + (wy - horizonY) * 0.10;
    const slide = Math.sin(timeSec * 1.4 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(wx + slide, wy);
    ctx.lineTo(wx + slide + len, wy);
    ctx.stroke();
  }
}

// One island: sand rim, green body, landmark by type, trees, houses, boats, foam.
function drawIsland(ctx, state, port, width, height, timeSec) {
  const centre = projectPoint(state, port.x, port.y, 0, width, height);
  if (!centre || centre.forward < -port.radius) return;
  const rx = port.radius * centre.scale;
  if (rx < 3 || centre.x < -rx * 2.2 || centre.x > width + rx * 2.2) return;
  const ry = rx * 0.34;
  const peak = islandPeakM(port);
  const peakPx = peak * centre.scale * 0.92;

  // Foam ring and shallow lagoon shelf.
  ellipse(ctx, centre.x, centre.y + ry * 0.12, rx * 1.14, ry * 1.22, 'rgba(190,245,240,0.55)');
  ellipse(ctx, centre.x, centre.y, rx * 1.05, ry * 1.08, '#7fe0d4');
  // Sand rim, then grass body raised toward the peak.
  ellipse(ctx, centre.x, centre.y - ry * 0.06, rx, ry, '#f6d8a0');
  ellipse(ctx, centre.x, centre.y - ry * 0.16, rx * 0.88, ry * 0.86, '#57a773');
  ellipse(ctx, centre.x - rx * 0.1, centre.y - ry * 0.30, rx * 0.66, ry * 0.62, '#6fbf73');

  // Landmark silhouette by port type.
  const topY = centre.y - ry * 0.35 - peakPx;
  if (port.type === 'volcano') {
    ctx.fillStyle = '#6d4c41';
    ctx.beginPath();
    ctx.moveTo(centre.x - rx * 0.52, centre.y - ry * 0.2);
    ctx.lineTo(centre.x - rx * 0.10, topY);
    ctx.lineTo(centre.x + rx * 0.12, topY);
    ctx.lineTo(centre.x + rx * 0.54, centre.y - ry * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8d6e63';
    ctx.beginPath();
    ctx.moveTo(centre.x - rx * 0.10, topY);
    ctx.lineTo(centre.x + rx * 0.12, topY);
    ctx.lineTo(centre.x + rx * 0.30, centre.y - ry * 0.2);
    ctx.lineTo(centre.x + rx * 0.05, centre.y - ry * 0.2);
    ctx.closePath(); ctx.fill();
    ellipse(ctx, centre.x + rx * 0.01, topY, rx * 0.11, Math.max(2, ry * 0.12), '#ff6d00');
    // Smoke puffs rising from the crater.
    for (let i = 0; i < 4; i++) {
      const puff = (timeSec * 0.14 + i * 0.25) % 1;
      ellipse(ctx, centre.x + puff * rx * 0.22, topY - puff * peakPx * 0.55,
        rx * (0.05 + puff * 0.09), rx * (0.03 + puff * 0.05), `rgba(240,240,245,${0.75 - puff * 0.5})`);
    }
  } else if (port.type === 'mesa') {
    ctx.fillStyle = '#c97b4a';
    ctx.beginPath();
    ctx.moveTo(centre.x - rx * 0.55, centre.y - ry * 0.18);
    ctx.lineTo(centre.x - rx * 0.38, topY);
    ctx.lineTo(centre.x + rx * 0.38, topY);
    ctx.lineTo(centre.x + rx * 0.55, centre.y - ry * 0.18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e09f63';
    ctx.fillRect(centre.x - rx * 0.38, topY, rx * 0.76, Math.max(2, peakPx * 0.10));
    ctx.fillStyle = 'rgba(120,60,30,0.35)';
    ctx.fillRect(centre.x - rx * 0.47, centre.y - ry * 0.18 - peakPx * 0.45, rx * 0.94, Math.max(2, peakPx * 0.12));
  } else if (port.type === 'lighthouse') {
    const towerH = Math.max(14, peakPx * 1.15);
    const towerW = Math.max(5, rx * 0.07);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f8f9fa' : '#e63946';
      const segY = centre.y - ry * 0.3 - (towerH / 5) * (i + 1);
      ctx.fillRect(centre.x - towerW / 2, segY, towerW, towerH / 5 + 1);
    }
    ellipse(ctx, centre.x, centre.y - ry * 0.3 - towerH - 4, towerW * 0.75, towerW * 0.75, '#ffe66d');
    // Rotating light beam.
    const beamAngle = timeSec * 0.9 + port.id;
    ctx.fillStyle = 'rgba(255,240,170,0.20)';
    ctx.beginPath();
    ctx.moveTo(centre.x, centre.y - ry * 0.3 - towerH - 4);
    ctx.lineTo(centre.x + Math.cos(beamAngle) * rx * 1.7, centre.y - ry * 0.3 - towerH + Math.sin(beamAngle) * ry * 0.8);
    ctx.lineTo(centre.x + Math.cos(beamAngle) * rx * 1.7, centre.y - ry * 0.1 + Math.sin(beamAngle) * ry * 0.8);
    ctx.closePath(); ctx.fill();
  } else if (port.type === 'harbour') {
    // Two dock cranes over the waterline.
    ctx.strokeStyle = '#343a40';
    ctx.lineWidth = Math.max(2, rx * 0.018);
    for (const side of [-0.42, 0.36]) {
      const bx = centre.x + rx * side;
      const by = centre.y - ry * 0.12;
      const ch = Math.max(16, peakPx * 0.95);
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.lineTo(bx, by - ch);
      ctx.lineTo(bx + rx * 0.30 * Math.sign(side || 1), by - ch);
      ctx.moveTo(bx + rx * 0.24 * Math.sign(side || 1), by - ch);
      ctx.lineTo(bx + rx * 0.24 * Math.sign(side || 1), by - ch * 0.55);
      ctx.stroke();
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(bx + rx * 0.20 * Math.sign(side || 1), by - ch * 0.55, Math.max(4, rx * 0.07), Math.max(4, rx * 0.07));
    }
  } else if (port.type === 'market') {
    // Striped market awnings in the port colour.
    for (let i = 0; i < 6; i++) {
      const ax = centre.x + (i - 2.5) * rx * 0.17;
      const ay = centre.y - ry * 0.34 - (i % 2) * ry * 0.16;
      ctx.fillStyle = i % 2 ? '#ffffff' : port.color;
      ctx.beginPath();
      ctx.moveTo(ax - rx * 0.085, ay);
      ctx.lineTo(ax, ay - Math.max(6, ry * 0.34));
      ctx.lineTo(ax + rx * 0.085, ay);
      ctx.closePath(); ctx.fill();
    }
  } else if (port.type === 'lagoon') {
    ellipse(ctx, centre.x + rx * 0.18, centre.y - ry * 0.10, rx * 0.34, ry * 0.30, '#48cae4');
    ellipse(ctx, centre.x + rx * 0.18, centre.y - ry * 0.13, rx * 0.26, ry * 0.22, '#90e0ef');
  }

  // Trees and houses, projected at their real offsets, only when big enough to see.
  if (rx > 26) {
    const features = islandFeatures(port);
    for (const house of features.houses) {
      const p = projectPoint(state, port.x + house.dx, port.y + house.dy, 8, width, height);
      if (!p) continue;
      const w = Math.max(3, house.w * p.scale);
      ctx.fillStyle = '#fff8ec';
      ctx.fillRect(p.x - w / 2, p.y - w * 0.55, w, w * 0.55);
      ctx.fillStyle = house.roof;
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - w * 0.55);
      ctx.lineTo(p.x, p.y - w * 1.02);
      ctx.lineTo(p.x + w * 0.62, p.y - w * 0.55);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(p.x - w * 0.12, p.y - w * 0.38, w * 0.24, w * 0.26);
    }
    for (const tree of features.trees) {
      const p = projectPoint(state, port.x + tree.dx, port.y + tree.dy, 10, width, height);
      if (!p) continue;
      const s = Math.max(2.5, 15 * tree.size * p.scale);
      ctx.strokeStyle = '#7a4a21';
      ctx.lineWidth = Math.max(1.4, s * 0.14);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(p.x + tree.lean * s, p.y - s * 0.6, p.x + tree.lean * s * 1.6, p.y - s);
      ctx.stroke();
      ctx.strokeStyle = '#1b7a43';
      ctx.lineWidth = Math.max(1.6, s * 0.16);
      for (let f = 0; f < 5; f++) {
        const a = -0.4 - f * 0.55;
        ctx.beginPath();
        ctx.moveTo(p.x + tree.lean * s * 1.6, p.y - s);
        ctx.quadraticCurveTo(
          p.x + tree.lean * s * 1.6 + Math.cos(a) * s * 0.55, p.y - s + Math.sin(a) * s * 0.4 - s * 0.22,
          p.x + tree.lean * s * 1.6 + Math.cos(a) * s * 0.85, p.y - s + Math.sin(a) * s * 0.4 + s * 0.12);
        ctx.stroke();
      }
    }
    for (const boat of features.boats) {
      const p = projectPoint(state, port.x + boat.dx, port.y + boat.dy, 0, width, height);
      if (!p) continue;
      const s = Math.max(3, 22 * p.scale);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s * 1.5);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(p.x + s * 0.8, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8d5524';
      ctx.fillRect(p.x - s * 0.7, p.y, s * 1.5, s * 0.28);
    }
  }

  // Port name flag for nearby ports, in the port colour.
  if (centre.forward > 0 && centre.forward < 2400 && rx > 34) {
    const labelY = Math.min(centre.y - ry - peakPx - 16, centre.y - ry * 0.9 - 26);
    ctx.font = '700 15px system-ui, sans-serif';
    const text = `${port.name} · ${port.type}`;
    const tw = ctx.measureText(text).width;
    // Keep the whole flag on screen: ports near the frame edge used to clip
    // their names ("ron Stalls · market" on the cover shot).
    const labelX = Math.max(tw / 2 + 11, Math.min(width - tw / 2 - 11, centre.x));
    ctx.fillStyle = 'rgba(10,25,47,0.72)';
    ctx.beginPath();
    ctx.roundRect(labelX - tw / 2 - 9, labelY - 17, tw + 18, 24, 8);
    ctx.fill();
    ctx.fillStyle = port.color;
    ctx.fillRect(labelX - tw / 2 - 9, labelY - 17, 5, 24);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(text, labelX + 2, labelY);
  }
}

// The home runway strip with threshold bars, centreline dashes and edge lights.
function drawRunway(ctx, state, width, height, timeSec) {
  const geo = runwayGeometry();
  const pts = geo.corners.map((c) => projectPoint(state, c.x, c.y, 2, width, height));
  if (pts.some((p) => !p)) return;
  ctx.fillStyle = '#3d405b';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f8f9fa';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Centreline dashes between the thresholds.
  for (let i = 0; i < 9; i++) {
    const t0 = i / 9 + 0.02;
    const t1 = t0 + 0.055;
    const a = projectPoint(state,
      geo.thresholdNear.x + (geo.thresholdFar.x - geo.thresholdNear.x) * t0,
      geo.thresholdNear.y + (geo.thresholdFar.y - geo.thresholdNear.y) * t0, 3, width, height);
    const b = projectPoint(state,
      geo.thresholdNear.x + (geo.thresholdFar.x - geo.thresholdNear.x) * t1,
      geo.thresholdNear.y + (geo.thresholdFar.y - geo.thresholdNear.y) * t1, 3, width, height);
    if (!a || !b) continue;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, 5 * a.scale);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Pulsing edge lights so the strip reads from far out on final.
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    for (const cornerPair of [[0, 1], [3, 2]]) {
      const c0 = geo.corners[cornerPair[0]];
      const c1 = geo.corners[cornerPair[1]];
      const p = projectPoint(state, c0.x + (c1.x - c0.x) * t, c0.y + (c1.y - c0.y) * t, 4, width, height);
      if (!p) continue;
      const glow = 0.6 + 0.4 * Math.sin(timeSec * 4 - i * 0.8);
      ellipse(ctx, p.x, p.y, Math.max(2, 6 * p.scale) * glow, Math.max(2, 6 * p.scale) * glow, '#ffe66d');
    }
  }
}

// Objective ring: gold drop ring or blue pickup ring, pulsing on the ground with a
// light beam and a distance label. This is the target the whole genre asks to see.
function drawObjectiveRing(ctx, state, width, height, timeSec) {
  const objective = objectiveFor(state);
  if (!objective) return;
  const port = objective.port;
  const centre = projectPoint(state, port.x, port.y, 4, width, height);
  if (!centre || centre.forward < -200) return;
  const isDrop = objective.kind === 'drop';
  const isRunway = objective.kind === 'runway';
  const radiusM = isDrop ? DROP_RING_RADIUS_M : PICKUP_RING_RADIUS_M;
  const pulse = 1 + Math.sin(timeSec * 3.4) * 0.07;
  const rx = Math.max(16, radiusM * centre.scale * pulse);
  const ry = rx * 0.34;
  const main = isDrop ? '#ffd60a' : isRunway ? '#80ffdb' : '#4cc9f0';

  // Ring Lights fitted: beam, disc and rim all burn brighter, and the label
  // pill below stays readable out to 2.6 km instead of 1.4 km.
  const lit = modifiersFor(state.ownedUpgrades).ringSightM > 1400;
  if (!isRunway) {
    // Vertical beam so the ring is findable over the island clutter.
    const beam = ctx.createLinearGradient(0, centre.y - 320 * centre.scale - 60, 0, centre.y);
    beam.addColorStop(0, 'rgba(255,214,10,0)');
    beam.addColorStop(1, isDrop
      ? `rgba(255,214,10,${lit ? 0.52 : 0.34})`
      : `rgba(76,201,240,${lit ? 0.52 : 0.34})`);
    ctx.fillStyle = beam;
    ctx.fillRect(centre.x - rx * 0.55, centre.y - 320 * centre.scale - 60, rx * 1.1, 320 * centre.scale + 60);
    // Filled disc, bright rim, inner perfect-drop circle.
    ellipse(ctx, centre.x, centre.y, rx, ry, isDrop
      ? `rgba(255,214,10,${lit ? 0.45 : 0.30})`
      : `rgba(76,201,240,${lit ? 0.45 : 0.30})`);
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(3, (lit ? 13.5 : 9) * centre.scale);
    ctx.beginPath(); ctx.ellipse(centre.x, centre.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 4 * centre.scale);
    ctx.beginPath(); ctx.ellipse(centre.x, centre.y, rx * 0.36, ry * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
    // Chevron markers pointing into the ring.
    ctx.fillStyle = main;
    for (let i = 0; i < 4; i++) {
      const a = timeSec * 1.2 + i * Math.PI / 2;
      const cx = centre.x + Math.cos(a) * rx * 1.18;
      const cy = centre.y + Math.sin(a) * ry * 1.18;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9); ctx.lineTo(cx + 8, cy + 7); ctx.lineTo(cx - 8, cy + 7);
      ctx.closePath(); ctx.fill();
    }
  }

  // Label pill: kind, port, live distance from real state. The ring label is
  // only readable inside ringSightM (Ring Lights extends it); the runway
  // label always shows so final approach never loses its marker.
  if (!isRunway && !ringLabelVisible(objective.distanceM, state.ownedUpgrades)) return;
  const distText = objective.distanceM >= 1000
    ? `${(objective.distanceM / 1000).toFixed(1)} km`
    : `${Math.round(objective.distanceM)} m`;
  const label = isDrop
    ? `DROP RING · ${port.name} · ${distText}`
    : isRunway
      ? `RUNWAY · ${port.name} · ${distText}`
      : `PICKUP RING · ${port.name} · ${distText}`;
  ctx.font = '800 19px system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const labelY = centre.y - ry - 54 - 40 * centre.scale;
  // The ring can sit at the frame edge on a wide turn; its label pill — the
  // one instruction the pilot is steering by — must never clip off screen.
  const labelX = Math.max(tw / 2 + 16, Math.min(width - tw / 2 - 16, centre.x));
  ctx.fillStyle = isDrop ? '#ffd60a' : isRunway ? '#80ffdb' : '#4cc9f0';
  ctx.beginPath();
  ctx.roundRect(labelX - tw / 2 - 14, labelY - 24, tw + 28, 34, 10);
  ctx.fill();
  ctx.fillStyle = '#14213d';
  ctx.textAlign = 'center';
  ctx.fillText(label, labelX, labelY);
}

// Storm columns: stacked dark anvils, rain shaft, lightning, name. Visible danger
// the player can choose to route through for storm-pay or skirt around.
function drawStorms(ctx, state, width, height, timeSec) {
  // Only the six nearest cells ahead get columns; the rest live on the minimap,
  // so the sky stays readable instead of walling off the whole archipelago.
  const ahead = state.storms
    .map((storm) => ({ storm, p: projectPoint(state, storm.x, storm.y, 0, width, height) }))
    .filter(({ p }) => p && p.forward > 650 && p.forward < 4600 && Math.abs(p.right) < p.forward * 1.05)
    .sort((a, b) => a.p.forward - b.p.forward)
    .slice(0, 6);
  for (const { storm } of ahead) {
    const base = projectPoint(state, storm.x, storm.y, 0, width, height);
    if (!base) continue;
    const rx = Math.min(148, storm.radius * base.scale * 0.34);
    if (rx < 14 || base.x < -rx * 2 || base.x > width + rx * 2) continue;
    const topY = base.y - Math.min(235, 460 * base.scale) - 26;
    // Rain shaft.
    const rain = ctx.createLinearGradient(0, topY + 60, 0, base.y);
    rain.addColorStop(0, 'rgba(70,90,130,0.10)');
    rain.addColorStop(1, 'rgba(70,90,130,0.42)');
    ctx.fillStyle = rain;
    ctx.beginPath();
    ctx.moveTo(base.x - rx * 0.55, topY + 70);
    ctx.lineTo(base.x + rx * 0.55, topY + 70);
    ctx.lineTo(base.x + rx * 0.85, base.y);
    ctx.lineTo(base.x - rx * 0.85, base.y);
    ctx.closePath(); ctx.fill();
    // Rotating anvil stack.
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const cy = base.y - t * (base.y - topY) - 26;
      const sway = Math.sin(timeSec * 0.7 + storm.phase + i * 0.9) * rx * 0.10;
      const shade = 38 + i * 9;
      ellipse(ctx, base.x + sway, cy, rx * (0.95 - t * 0.28), rx * (0.30 - t * 0.07),
        `rgba(${shade},${shade + 8},${shade + 30},0.74)`);
    }
    ellipse(ctx, base.x, topY + 18, rx * 1.05, rx * 0.26, 'rgba(52,64,92,0.88)');
    ellipse(ctx, base.x - rx * 0.3, topY + 4, rx * 0.55, rx * 0.18, 'rgba(84,100,134,0.9)');
    // Lightning fork on a deterministic flicker.
    const flicker = Math.sin(timeSec * 2.7 + storm.phase * 9) + Math.sin(timeSec * 7.1 + storm.id);
    if (flicker > 1.45) {
      ctx.strokeStyle = '#fff7ae';
      ctx.lineWidth = Math.max(2, rx * 0.03);
      ctx.beginPath();
      let lx = base.x + Math.sin(storm.phase) * rx * 0.3;
      let ly = topY + 60;
      ctx.moveTo(lx, ly);
      for (let s = 0; s < 5; s++) {
        lx += (Math.sin(storm.phase * (s + 2)) * rx * 0.16);
        ly += (base.y - topY) / 5.4;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    // Storm names: readable to 1.4 km bare, to 3 km with the Storm Compass.
    if (base.forward < stormLabelRangeM(state.ownedUpgrades) && base.x > 110 && base.x < width - 110) {
      ctx.font = '800 15px system-ui, sans-serif';
      const label = `⚡ STORM ${storm.name.toUpperCase()}`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(16,22,44,0.78)';
      ctx.beginPath();
      ctx.roundRect(base.x - tw / 2 - 10, topY - 30, tw + 20, 25, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe66d';
      ctx.textAlign = 'center';
      ctx.fillText(label, base.x, topY - 12);
    }
  }
}

// Crates under parachutes after a drop, drifting with the real wind.
function drawFallingCrates(ctx, state, width, height, timeSec) {
  state.fallingCrates.forEach((crate, crateIndex) => {
    const p = projectPoint(state, crate.x, crate.y, crate.altitudeM, width, height);
    if (!p || p.forward < -80) return;
    const s = clampSize(46 * p.scale, 10, 70);
    const sway = Math.sin(timeSec * 2.2 + crate.swayPhase) * s * 0.12;
    // Canopy stripes.
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#ff5d73';
      ctx.beginPath();
      ctx.ellipse(p.x + sway + (i - 1.5) * s * 0.34, p.y - s * 0.95, s * 0.20, s * 0.30, 0, Math.PI, 0);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20,30,50,0.8)';
    ctx.lineWidth = Math.max(1.2, s * 0.03);
    for (const side of [-0.62, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sway + side * s, p.y - s * 0.92);
      ctx.lineTo(p.x + sway, p.y - s * 0.28);
      ctx.stroke();
    }
    drawCrateBox(ctx, p.x + sway, p.y, s * 0.72, '#c98a4b');
    if (crateIndex === 1) {
      ctx.font = `800 ${Math.max(11, s * 0.30)}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(`${crate.kg} kg each`, p.x + sway, p.y + s * 0.68);
    }
  });
}

function clampSize(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function drawCrateBox(ctx, cx, cy, size, baseColor) {
  const w = size;
  const h = size * 0.78;
  ctx.fillStyle = baseColor;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h * 0.22);
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = Math.max(1.6, size * 0.05);
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy - h / 2); ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.moveTo(cx + w / 2, cy - h / 2); ctx.lineTo(cx - w / 2, cy + h / 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd60a';
  ctx.fillRect(cx - w * 0.16, cy - h * 0.14, w * 0.32, h * 0.28);
}

// Birds and a distant fellow courier, for a living sky.
function drawSkyLife(ctx, state, width, height, timeSec) {
  ctx.strokeStyle = 'rgba(20,35,60,0.75)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 9; i++) {
    const bx = ((i * 173 + timeSec * (14 + i * 2)) % (width + 160)) - 80;
    const by = 120 + (i % 4) * 44 + Math.sin(timeSec * 2 + i) * 7;
    const flap = Math.sin(timeSec * 9 + i * 1.8) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
    ctx.stroke();
  }
  // Distant courier crossing the frame with its own crate.
  const px = ((timeSec * 26) % (width + 420)) - 210;
  const py = height * 0.30 + Math.sin(timeSec * 0.8) * 16;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(0.34, 0.34);
  ctx.fillStyle = '#33506e';
  ctx.beginPath(); ctx.ellipse(0, 0, 58, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-95, -6, 190, 11);
  ctx.fillRect(-62, -30, 16, 28);
  drawCrateBox(ctx, 4, 34, 34, '#a9713a');
  ctx.restore();
}

// The Moth herself: big in frame, banking with the roll, prop spinning, crates
// slung under the belly while heavy, gear legs down on final.
export function drawAircraft(ctx, state, width, height, timeSec) {
  const cx = width / 2 - Math.sin(state.roll) * 34;
  const cy = height * 0.705 + Math.sin(timeSec * 2.1) * 3 - state.pitch * 46;
  const bank = state.roll * 0.82;
  const heavy = state.cargoKg > 0;
  const sag = heavy ? clampSize(state.cargoKg / 60, 0, 9) : 0;

  // Soft shadow blob far below on the sea when low.
  if (state.altitudeM < 240) {
    const shadowScale = clampSize(1 - state.altitudeM / 320, 0.25, 1);
    ellipse(ctx, cx + 30, height * 0.94, 210 * shadowScale, 30 * shadowScale, 'rgba(6,40,60,0.30)');
  }

  ctx.save();
  ctx.translate(cx, cy + sag);
  ctx.rotate(bank);

  // Tailplane and fin with the KITE-9 callsign.
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.moveTo(-58, 26); ctx.lineTo(-168, 62); ctx.lineTo(-178, 84); ctx.lineTo(-44, 52);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(58, 26); ctx.lineTo(168, 62); ctx.lineTo(178, 84); ctx.lineTo(44, 52);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c1121f';
  ctx.beginPath();
  ctx.moveTo(-14, 34); ctx.lineTo(-8, -58); ctx.lineTo(16, -66); ctx.lineTo(20, 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KITE-9', 3, -18);

  // Main wing, long and slightly dihedral, red tips and lit nav lamps.
  const wingGrad = ctx.createLinearGradient(-290, 0, 290, 0);
  wingGrad.addColorStop(0, '#f4a261');
  wingGrad.addColorStop(0.5, '#ffd9a0');
  wingGrad.addColorStop(1, '#f4a261');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-292, 34);
  ctx.quadraticCurveTo(-150, -2, -46, 2);
  ctx.lineTo(46, 2);
  ctx.quadraticCurveTo(150, -2, 292, 34);
  ctx.lineTo(282, 58);
  ctx.quadraticCurveTo(140, 30, 40, 30);
  ctx.lineTo(-40, 30);
  ctx.quadraticCurveTo(-140, 30, -282, 58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.moveTo(-292, 34); ctx.lineTo(-238, 22); ctx.lineTo(-232, 46); ctx.lineTo(-282, 58); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(292, 34); ctx.lineTo(238, 22); ctx.lineTo(232, 46); ctx.lineTo(282, 58); ctx.closePath(); ctx.fill();
  // Rib stripes along the wing.
  ctx.strokeStyle = 'rgba(160,90,40,0.45)';
  ctx.lineWidth = 3;
  for (let i = -5; i <= 5; i++) {
    if (i === 0) continue;
    ctx.beginPath();
    ctx.moveTo(i * 48, 6 + Math.abs(i) * 3.4);
    ctx.lineTo(i * 48, 32 + Math.abs(i) * 3.2);
    ctx.stroke();
  }
  const blink = Math.sin(timeSec * 5.2) > 0.2;
  ellipse(ctx, -288, 46, 8, 8, blink ? '#ff2e4d' : '#8d1d2c');
  ellipse(ctx, 288, 46, 8, 8, blink ? '#2eff8b' : '#1d7a4a');
  ellipse(ctx, 0, 84, 6, 6, blink ? '#ffffff' : '#b8c4d4');

  // Fuselage: cream body, teal belly stripe, rivet line.
  const bodyGrad = ctx.createLinearGradient(0, -72, 0, 78);
  bodyGrad.addColorStop(0, '#fff6e5');
  bodyGrad.addColorStop(0.55, '#ffe3b3');
  bodyGrad.addColorStop(1, '#f2b879');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 6, 57, 76, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1789a8';
  ctx.beginPath();
  ctx.ellipse(0, 40, 52, 40, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.ellipse(0, 34, 52, 34, 0, 0, Math.PI);
  ctx.fill();

  // Cockpit glass with the pilot silhouette and a lit instrument glow.
  ctx.fillStyle = '#173a5e';
  ctx.beginPath();
  ctx.ellipse(0, -34, 36, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(140,220,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-12, -46, 18, 13, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ellipse(ctx, 0, -30, 13, 14, '#5b3a29'); // pilot head
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.ellipse(0, -40, 14, 8, 0, Math.PI, 0); ctx.fill(); // cap
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(-20, -8, 40, 5); // instrument glow strip
  for (let i = 0; i < 5; i++) ellipse(ctx, -16 + i * 8, -5.5, 2.4, 2.4, i % 2 ? '#80ffdb' : '#ffe66d');

  // Engine cowling and spinning prop blur at the nose (top of frame, chase view).
  ellipse(ctx, 0, -70, 30, 17, '#c1121f');
  ctx.save();
  ctx.translate(0, -76);
  ctx.rotate(timeSec * (14 + state.throttle * 34));
  ctx.fillStyle = 'rgba(40,40,55,0.30)';
  ctx.beginPath(); ctx.ellipse(0, 0, 96, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(40,40,55,0.5)';
  ctx.beginPath(); ctx.ellipse(0, 0, 88, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ellipse(ctx, 0, -76, 10, 10, '#ffd60a');

  // Cargo sling: the visible ballast. Crates hang under the belly while heavy.
  if (heavy) {
    ctx.strokeStyle = '#4a3220';
    ctx.lineWidth = 4;
    const crateY = 108 + Math.sin(timeSec * 1.7) * 3;
    for (const side of [-30, 30]) {
      ctx.beginPath();
      ctx.moveTo(side, 58);
      ctx.lineTo(side * 0.55, crateY - 24);
      ctx.stroke();
    }
    const shown = Math.min(3, state.cratesAboard);
    for (let i = 0; i < shown; i++) {
      drawCrateBox(ctx, (i - (shown - 1) / 2) * 52, crateY, 50, '#c98a4b');
    }
    const cargo = state.activeContract ? cargoTypeById(state.activeContract.cargoId) : null;
    ctx.font = '900 19px system-ui, sans-serif';
    const label = `${state.cratesAboard}× ${cargo ? cargo.name.toUpperCase() : 'CARGO'} · ${state.cargoKg} kg`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = '#14213d';
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 12, crateY + 30, tw + 24, 30, 9);
    ctx.fill();
    ctx.fillStyle = '#ffd60a';
    ctx.fillText(label, 0, crateY + 51);
  }

  // Landing gear legs and wheels when down.
  if (state.gearDown) {
    ctx.strokeStyle = '#343a40';
    ctx.lineWidth = 6;
    for (const side of [-38, 38]) {
      ctx.beginPath(); ctx.moveTo(side, 56); ctx.lineTo(side * 1.25, 96); ctx.stroke();
      ellipse(ctx, side * 1.25, 104, 13, 16, '#212529');
      ellipse(ctx, side * 1.25, 104, 5, 6, '#adb5bd');
    }
  }

  ctx.restore();
}

// Full scene pass: sky, sea, islands far to near, runway, storms, ring, crates,
// sky life, then the aircraft large in the foreground.
export function drawScene(ctx, state, width, height, timeSec) {
  drawSkyAndSea(ctx, state, width, height, timeSec);
  for (const { port } of portsByDistance(state)) {
    drawIsland(ctx, state, port, width, height, timeSec);
  }
  drawStorms(ctx, state, width, height, timeSec);
  drawRunway(ctx, state, width, height, timeSec);
  drawObjectiveRing(ctx, state, width, height, timeSec);
  drawFallingCrates(ctx, state, width, height, timeSec);
  drawSkyLife(ctx, state, width, height, timeSec);
  drawAircraft(ctx, state, width, height, timeSec);
}

export { SKY_PORTS, HOME_PORT };
