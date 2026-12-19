// HEAVY / LIGHT — HUD and screens. Every number is read from live engine state:
// altitude, speed, heading, the giant WEIGHT gauge with its stall zone, throttle,
// fuel and hull bars, the active contract, three contract offers, the command
// banner and a minimap of all 36 ports and 24 storm cells. Clickable regions are
// registered each frame for the mouse.
import { SKY_PORTS, HOME_PORT, UPGRADES, cargoTypeById } from './data.js';
import {
  totalWeightKg, stallSpeedKt, objectiveFor, modifiersFor, nearestStorm, offerFigures,
} from './engine.js';
import { compassPoint, headingDegrees } from './world.js';

export const clickRegions = [];

function panel(ctx, x, y, w, h, fill = 'rgba(9,22,42,0.82)') {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,255,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = '#ffffff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function bar(ctx, x, y, w, h, fraction, color, label, valueText) {
  text(ctx, label, x, y - 5, 13, '#bcd8f5', 'left', 800);
  text(ctx, valueText, x + w, y - 5, 13, '#ffffff', 'right', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color;
  const filled = Math.max(0, Math.min(1, fraction)) * w;
  if (filled > 2) {
    ctx.beginPath(); ctx.roundRect(x, y, filled, h, h / 2); ctx.fill();
  }
}

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// Compass strip across the top with the live heading in the centre notch.
function drawCompass(ctx, state, width) {
  const w = 440;
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 46);
  const heading = headingDegrees(state.headingRad);
  for (let deg = -60; deg <= 60; deg += 15) {
    const mark = ((Math.round(heading / 15) * 15 + deg) % 360 + 360) % 360;
    const offset = (mark - heading + 540) % 360 - 180;
    const mx = width / 2 + offset * 3.4;
    if (mx < x + 14 || mx > x + w - 14) continue;
    const label = mark % 90 === 0 ? compassPoint(mark) : String(mark).padStart(3, '0');
    text(ctx, label, mx, y + 30, mark % 90 === 0 ? 19 : 13, mark % 90 === 0 ? '#ffd60a' : '#bcd8f5', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(mx - 1, y + 36, 2, 6);
  }
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 9, y + 2); ctx.lineTo(width / 2 + 9, y + 2); ctx.lineTo(width / 2, y + 15);
  ctx.closePath(); ctx.fill();
  text(ctx, `HDG ${String(Math.round(heading)).padStart(3, '0')}° ${compassPoint(heading)}`, width / 2, y + 64, 15, '#ffffff', 'center', 900);
}

// Score block: earnings, contracts, combo, sortie clock, wind for the leg.
function drawScoreBlock(ctx, state) {
  panel(ctx, 16, 14, 258, 104);
  text(ctx, 'HEAVY / LIGHT', 32, 42, 21, '#ffd60a', 'left', 900);
  text(ctx, `KITE-9 · $${state.earnings.toLocaleString('en-US')} earned`, 32, 68, 17, '#ffffff', 'left', 800);
  const windDeg = Math.round(headingDegrees(state.windHeadingRad));
  text(ctx, `${state.contractsDone} contracts · combo ×${state.combo} · ${fmtTime(state.sortieSec)}`, 32, 90, 14, '#bcd8f5');
  // Storm Compass fitted: nearest cell with relative-bearing arrow and range
  // beside the wind. Without it this line is wind only, no storm readout.
  const near = modifiersFor(state.ownedUpgrades).stormCompass ? nearestStorm(state) : null;
  if (near) {
    text(ctx, `⚡${near.arrow} ${near.storm.name} ${(near.distanceM / 1000).toFixed(1)} km · wind ${String(windDeg).padStart(3, '0')}° ${state.windKt} kt`,
      32, 110, 13, '#ffe66d');
  } else {
    text(ctx, `Wind ${String(windDeg).padStart(3, '0')}° at ${state.windKt} kt`, 32, 110, 14, '#8ecae6');
  }
}

// Active contract panel: route, crates, kilograms, pay including storm bonus.
function drawContractPanel(ctx, state, width) {
  const x = width - 308;
  panel(ctx, x, 14, 292, 132);
  const contract = state.activeContract;
  if (!contract && state.phase === 'return') {
    text(ctx, 'LANDING AT KITE HOME', x + 18, 48, 17, '#80ffdb', 'left', 900);
    text(ctx, `$${state.earnings.toLocaleString('en-US')} banked · ${state.contractsDone} contracts done`, x + 18, 78, 15, '#dbeafe');
    text(ctx, 'Slow, level, aligned: BUTTER +$260.', x + 18, 102, 15, '#dbeafe');
    text(ctx, 'Gear down (G) before the strip.', x + 18, 124, 14, '#8ecae6');
    return;
  }
  if (state.phase === 'choose' || !contract) {
    // In choose the panel always reads as choosing at the current port, even
    // while the last drop's crates are still falling — never as delivering
    // the contract that was just dropped.
    const port = SKY_PORTS[state.currentPortId];
    const falling = state.fallingCrates.length;
    text(ctx, 'CHOOSE CONTRACT 1 / 2 / 3', x + 18, 48, 17, '#ffd60a', 'left', 900);
    text(ctx, `At ${port.name}${falling ? ` · ${falling} crates falling` : ''}`, x + 18, 76, 15, '#dbeafe');
    text(ctx, modifiersFor(state.ownedUpgrades).radio
      ? '📻 Radio: exact pay, storm-pay, range.'
      : 'No radio: offers are ~estimates.', x + 18, 100, 15, '#dbeafe');
    text(ctx, 'H home · H again cancels · U hangar', x + 18, 124, 14, '#8ecae6');
    return;
  }
  const origin = SKY_PORTS[contract.originId];
  const dest = SKY_PORTS[contract.destinationId];
  const cargo = cargoTypeById(contract.cargoId);
  const objective = objectiveFor(state);
  text(ctx, state.phase === 'return'
    ? 'HEADING HOME · H CANCELS'
    : state.phase === 'pickup' ? 'PICK UP CARGO' : 'DELIVER CARGO', x + 18, 42, 15, '#8ecae6', 'left', 900);
  text(ctx, `${origin.name} → ${dest.name}`, x + 18, 70, 17, '#ffffff', 'left', 900);
  text(ctx, `${contract.crates}× ${cargo.name} · ${contract.cargoKg} kg · ${(contract.distanceM / 1000).toFixed(1)} km`, x + 18, 96, 15, '#dbeafe');
  const stormText = contract.stormBonus > 0 ? ` incl. $${contract.stormBonus} storm-pay ⚡` : '';
  text(ctx, `Pay $${contract.pay}${stormText}`, x + 18, 120, 16, '#ffd60a', 'left', 900);
  if (objective) {
    text(ctx, `${Math.round(objective.distanceM)} m`, x + 274, 42, 17, '#80ffdb', 'right', 900);
  }
}

// The giant WEIGHT gauge: the one number that decides stall, bank and climb.
// Green light, amber working, red heavy, with the live stall speed beside it.
function drawWeightGauge(ctx, state, width) {
  const x = width - 308;
  const y = 300;
  const w = 292;
  panel(ctx, x, y, w, 234);
  const weight = totalWeightKg(state);
  const stall = stallSpeedKt(state);
  text(ctx, 'WEIGHT', x + 18, y + 34, 16, '#8ecae6', 'left', 900);
  const zone = weight >= 940 ? '#ff5d73' : weight >= 800 ? '#ffb703' : '#80ffdb';
  const mood = weight >= 940 ? 'HEAVY — CLIMB GENTLY' : weight >= 800 ? 'WORKING LOAD' : 'LIGHT — SHE BALLOONS';
  text(ctx, `${weight} kg`, x + w - 18, y + 52, 44, zone, 'right', 900);
  text(ctx, mood, x + 18, y + 74, 15, zone, 'left', 900);
  // Gauge track 600..1250 kg with coloured zones and a needle.
  const gx = x + 18;
  const gw = w - 36;
  const gy = y + 88;
  const zones = [[600, 800, '#2ec4b6'], [800, 940, '#ffb703'], [940, 1250, '#e63946']];
  for (const [lo, hi, color] of zones) {
    ctx.fillStyle = color;
    const zx = gx + (lo - 600) / 650 * gw;
    const zw = (hi - lo) / 650 * gw;
    ctx.beginPath(); ctx.roundRect(zx, gy, zw, 18, 5); ctx.fill();
  }
  const needleX = gx + Math.max(0, Math.min(1, (weight - 600) / 650)) * gw;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(needleX - 8, gy - 8); ctx.lineTo(needleX + 8, gy - 8); ctx.lineTo(needleX, gy + 4);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(needleX - 2, gy, 4, 18);
  text(ctx, '600', gx, gy + 36, 12, '#bcd8f5');
  text(ctx, '1250 kg', gx + gw, gy + 36, 12, '#bcd8f5', 'right');
  const stallColor = state.stalled ? '#ff2e4d' : '#ffd60a';
  text(ctx, `STALL ${Math.round(stall)} kt`, x + 18, y + 152, 19, stallColor, 'left', 900);
  text(ctx, state.stalled ? 'STALLING!' : `${Math.round(state.speedKt - stall)} kt margin`, x + w - 18, y + 152, 16, stallColor, 'right', 900);

  const mods = modifiersFor(state.ownedUpgrades);
  bar(ctx, x + 18, y + 176, w - 36, 13, state.throttle, '#ffd60a', 'THROTTLE W/S', `${Math.round(state.throttle * 100)}%`);
  bar(ctx, x + 18, y + 208, (w - 48) / 2, 12, state.fuelKg / mods.fuelCapacityKg,
    state.fuelKg < 30 ? '#ff5d73' : '#4cc9f0', 'FUEL', `${Math.round(state.fuelKg)} kg`);
  bar(ctx, x + 30 + (w - 48) / 2, y + 208, (w - 48) / 2, 12, state.hull / mods.hullMax,
    state.hull < 35 ? '#ff5d73' : '#80ffdb', 'HULL', `${Math.max(0, Math.round(state.hull))}`);
}

// Flight instruments bottom-left: ALT, SPD, HDG big and lit, attitude ball,
// vertical speed. The three numbers the task demands, impossible to miss.
function drawInstruments(ctx, state, height) {
  const x = 16;
  const y = height - 238;
  panel(ctx, x, y, 248, 222);
  const altFt = Math.round(state.altitudeM * 3.28084);
  const heading = Math.round(headingDegrees(state.headingRad));
  const rows = [
    ['ALT', `${altFt.toLocaleString('en-US')} ft`, '#80ffdb'],
    ['SPD', `${Math.round(state.speedKt)} kt`, state.stalled ? '#ff2e4d' : '#ffd60a'],
    ['HDG', `${String(heading).padStart(3, '0')}° ${compassPoint(heading)}`, '#4cc9f0'],
  ];
  rows.forEach(([label, value, color], i) => {
    const ry = y + 42 + i * 46;
    text(ctx, label, x + 18, ry, 16, '#8ecae6', 'left', 900);
    text(ctx, value, x + 230, ry + 4, 30, color, 'right', 900);
    if (i < 2) {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 18, ry + 14, 212, 1.6);
    }
  });
  const vs = state.verticalSpeedMs;
  const vsText = `${vs >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(vs * 196.85))} ft/min`;
  text(ctx, vsText, x + 18, y + 196, 17, vs >= 0 ? '#80ffdb' : '#ffb703', 'left', 900);
  text(ctx, state.gearDown ? 'GEAR DOWN' : 'GEAR UP · G', x + 230, y + 196, 14, state.gearDown ? '#80ffdb' : '#bcd8f5', 'right', 800);

  // Attitude indicator: sky/ground ball that rolls and pitches with the aircraft.
  const ax = x + 308;
  const ay = y + 96;
  const ar = 62;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-state.roll);
  const pitchOffset = state.pitch * 120;
  ctx.fillStyle = '#4f86c6';
  ctx.fillRect(-ar - 10, -ar - 10 + pitchOffset, (ar + 10) * 2, ar + 10);
  ctx.fillStyle = '#b07d4f';
  ctx.fillRect(-ar - 10, pitchOffset, (ar + 10) * 2, ar + 10);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-ar - 10, pitchOffset - 1.6, (ar + 10) * 2, 3.2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(140,200,255,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol over the ball.
  ctx.strokeStyle = '#ffd60a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(ax - 40, ay); ctx.lineTo(ax - 14, ay); ctx.lineTo(ax - 14, ay + 10);
  ctx.moveTo(ax + 40, ay); ctx.lineTo(ax + 14, ay); ctx.lineTo(ax + 14, ay + 10);
  ctx.stroke();
  ellipseDot(ctx, ax, ay, 4.5, '#ffd60a');
  text(ctx, 'ATTITUDE', ax, ay + ar + 24, 13, '#bcd8f5', 'center', 800);
}

function ellipseDot(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// Minimap: all 36 ports in their colours, 24 storm cells, home star, objective
// ring and the aircraft arrow. The whole archipelago at a glance.
function drawMinimap(ctx, state, width) {
  const w = 292;
  const h = 138;
  const x = width - 308;
  const y = 158;
  panel(ctx, x, y, w, h);
  text(ctx, '36 SKY-PORTS · 24 STORMS', x + 16, y + 24, 13, '#8ecae6', 'left', 900);
  const mapX = x + 14;
  const mapY = y + 34;
  const mapW = w - 28;
  const mapH = h - 48;
  ctx.fillStyle = 'rgba(18,80,110,0.85)';
  ctx.beginPath(); ctx.roundRect(mapX, mapY, mapW, mapH, 9); ctx.fill();
  const toMap = (wx, wy) => [
    mapX + (wx + 3800) / 7600 * mapW,
    mapY + (2900 - wy) / 5800 * mapH,
  ];
  for (const storm of state.storms) {
    const [sx, sy] = toMap(storm.x, storm.y);
    ellipseDot(ctx, sx, sy, 6.5, 'rgba(70,80,120,0.9)');
    ellipseDot(ctx, sx, sy, 2.4, '#ffe66d');
  }
  for (const port of SKY_PORTS) {
    const [px, py] = toMap(port.x, port.y);
    ellipseDot(ctx, px, py, port.id === HOME_PORT.id ? 5 : 3.6, port.color);
  }
  const [hx, hy] = toMap(HOME_PORT.x, HOME_PORT.y);
  text(ctx, '★', hx, hy - 8, 15, '#ffd60a', 'center', 900);
  const objective = objectiveFor(state);
  if (objective) {
    const [ox, oy] = toMap(objective.port.x, objective.port.y);
    ctx.strokeStyle = objective.kind === 'drop' ? '#ffd60a' : '#4cc9f0';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(ox, oy, 9, 0, Math.PI * 2); ctx.stroke();
  }
  const [ax, ay] = toMap(state.x, state.y);
  // Aircraft arrow in map space: headingRad 0 = east = right on the chart.
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(-state.headingRad);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(10, 0); ctx.lineTo(-7, -6); ctx.lineTo(-3, 0); ctx.lineTo(-7, 6);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#14213d';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

// Command banner: the one instruction that matters right now, huge and centred.
function drawBanner(ctx, state, width) {
  let bannerText = '';
  const objective = objectiveFor(state);
  if (state.timeSec < state.bannerUntilSec && state.banner) bannerText = state.banner;
  else if (objective && objective.kind === 'drop' && objective.distanceM < 280) {
    bannerText = `DROP RING ${Math.round(objective.distanceM)} m — LEAD IT, SPACE TO DROP`;
  } else if (objective && objective.kind === 'pickup' && objective.distanceM < 620) {
    bannerText = `PICKUP RING ${Math.round(objective.distanceM)} m — LOW PASS, GET HEAVY`;
  } else if (state.phase === 'choose') bannerText = 'CHOOSE A CONTRACT — 1 NEAR+LIGHT · 2 BALANCED · 3 FAR+HEAVY';
  else if (state.phase === 'return') bannerText = 'LAND AT KITE HOME — GEAR DOWN (G), SLOW AND LEVEL';
  if (!bannerText) return;
  ctx.font = '900 25px system-ui, sans-serif';
  const tw = Math.min(640, ctx.measureText(bannerText).width);
  const bw = tw + 44;
  const bx = width / 2 - bw / 2;
  const by = 96;
  ctx.fillStyle = 'rgba(255,214,10,0.96)';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, 46, 14); ctx.fill();
  ctx.strokeStyle = '#14213d';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Shrink long banners to fit instead of overflowing the pill.
  let size = 25;
  while (ctx.measureText(bannerText).width > bw - 36 && size > 15) {
    size -= 1;
    ctx.font = `900 ${size}px system-ui, sans-serif`;
  }
  text(ctx, bannerText, width / 2, by + 32, size, '#14213d', 'center', 900);
}

// Three contract offer cards: the near-light-safe / balanced / far-heavy choice.
function drawOffers(ctx, state) {
  if (state.phase !== 'choose') return;
  const tags = ['1 · NEAR + LIGHT · SAFE', '2 · BALANCED', '3 · FAR + HEAVY · RICH'];
  const colors = ['#2ec4b6', '#ffd60a', '#ff5d73'];
  state.offers.forEach((contract, i) => {
    if (!contract) return;
    const x = 16;
    // Start below the command banner (y 96..142): at 132 the banner pill
    // covered the first card's top edge whenever a banner was up.
    const y = 152 + i * 118;
    const w = 372;
    const h = 106;
    panel(ctx, x, y, w, h, 'rgba(9,22,42,0.90)');
    ctx.fillStyle = colors[i];
    ctx.beginPath(); ctx.roundRect(x, y, 10, h, 5); ctx.fill();
    const origin = SKY_PORTS[contract.originId];
    const dest = SKY_PORTS[contract.destinationId];
    const cargo = cargoTypeById(contract.cargoId);
    // Port Radio decides whether these figures are exact or ~estimates.
    const figures = offerFigures(contract, state.ownedUpgrades);
    text(ctx, tags[i], x + 24, y + 30, 15, colors[i], 'left', 900);
    text(ctx, figures.payText, x + w - 18, y + 38, 30, '#ffd60a', 'right', 900);
    text(ctx, `${origin.name} → ${dest.name}`, x + 24, y + 58, 19, '#ffffff', 'left', 900);
    text(ctx, `${contract.crates}× ${cargo.name} · +${contract.cargoKg} kg · ${figures.distanceText} · ${figures.stormText}`,
      x + 24, y + 84, 15, '#dbeafe');
    clickRegions.push({ x, y, w, h, action: `choose-${i + 1}` });
  });
}

function drawControlsHint(ctx, state, width, height) {
  if (state.timeSec > state.hintUntilSec && state.phase !== 'title') return;
  const hint = 'W/S throttle · A/D bank · ↑/↓ pitch · SPACE drop · G gear · H home/cancel · U hangar · P pause · M mute · drag mouse to bank';
  ctx.font = '700 16px system-ui, sans-serif';
  const tw = ctx.measureText(hint).width;
  ctx.fillStyle = 'rgba(9,22,42,0.85)';
  ctx.beginPath(); ctx.roundRect(width / 2 - tw / 2 - 18, height - 44, tw + 36, 32, 10); ctx.fill();
  text(ctx, hint, width / 2, height - 22, 16, '#dbeafe', 'center', 700);
}

// Title screen over the live scene: premise, counts and controls in five seconds.
export function drawTitleScreen(ctx, state, width, height, best) {
  ctx.fillStyle = 'rgba(8,18,38,0.42)';
  ctx.fillRect(0, 0, width, height);
  const w = 760;
  const x = width / 2 - w / 2;
  const y = 86;
  panel(ctx, x, y, w, 470, 'rgba(9,22,42,0.92)');
  text(ctx, 'HEAVY / LIGHT', width / 2, y + 86, 76, '#ffd60a', 'center', 900);
  text(ctx, 'every crate you drop makes you climb', width / 2, y + 128, 30, '#80ffdb', 'center', 800);
  text(ctx, '144 contracts · 36 sky-ports · 24 storm cells', width / 2, y + 170, 25, '#ffffff', 'center', 900);
  const lines = [
    'You fly the Moth, callsign KITE-9, a cargo kite over an island chart.',
    'Pick a contract: near and light is safe, far and heavy pays big.',
    'Winch crates aboard and she sinks, banks slowly, stalls early.',
    'Drop them on the gold ring and she balloons upward — nose down!',
    'Thread storms for storm-pay, mind fuel and hull, land her home.',
  ];
  lines.forEach((line, i) => text(ctx, line, width / 2, y + 214 + i * 30, 19, '#dbeafe', 'center', 600));
  text(ctx, 'W/S throttle · A/D bank · ↑/↓ pitch · SPACE drop · 1/2/3 contract', width / 2, y + 382, 18, '#8ecae6', 'center', 800);
  text(ctx, 'G gear · H head home (again cancels) · U hangar (12 upgrades) · P pause · M mute', width / 2, y + 410, 18, '#8ecae6', 'center', 800);
  const bw = 340;
  const bx = width / 2 - bw / 2;
  const by = y + 428;
  // Button sits just below the panel edge for a clean tap target.
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, 58, 16); ctx.fill();
  text(ctx, '▶  FLY — ENTER', width / 2, by + 39, 27, '#14213d', 'center', 900);
  clickRegions.push({ x: bx, y: by, w: bw, h: 58, action: 'start' });
  if (best > 0) text(ctx, `Personal best sortie: $${best.toLocaleString('en-US')}`, width / 2, by + 92, 17, '#ffe9a8', 'center', 800);
}

// End screen: the sortie counted honestly — earnings, contracts, best drop,
// landing grade, personal best, and the way back into the sky.
export function drawEndScreen(ctx, state, width, height, best) {
  ctx.fillStyle = 'rgba(8,18,38,0.45)';
  ctx.fillRect(0, 0, width, height);
  const w = 680;
  const h = 500;
  const x = width / 2 - w / 2;
  const y = height / 2 - h / 2 - 30;
  panel(ctx, x, y, w, h, 'rgba(9,22,42,0.94)');
  const crashed = state.phase === 'crashed';
  text(ctx, crashed ? 'SORTIE LOST' : 'SORTIE COMPLETE', width / 2, y + 76, 52, crashed ? '#ff5d73' : '#80ffdb', 'center', 900);
  text(ctx, `$${state.earnings.toLocaleString('en-US')}`, width / 2, y + 150, 72, '#ffd60a', 'center', 900);
  text(ctx, 'total earnings', width / 2, y + 182, 18, '#bcd8f5', 'center', 700);
  const rows = [
    ['Contracts delivered', String(state.contractsDone)],
    ['Best drop grade', state.bestDropGrade || '—'],
    ['Best combo', `×${state.combo}`],
    ['Landing grade', state.landingGrade || '—'],
    ['Sortie time', fmtTime(state.sortieSec)],
    ['Hull remaining', `${Math.max(0, Math.round(state.hull))}`],
    ['Upgrades owned', `${state.ownedUpgrades.length} / 12`],
    ['Personal best', `$${Math.max(best, state.earnings).toLocaleString('en-US')}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 228 + i * 34;
    text(ctx, label, x + 70, ry, 19, '#bcd8f5', 'left', 700);
    text(ctx, value, x + w - 70, ry, 20, '#ffffff', 'right', 900);
  });
  const bw = 360;
  const bx = width / 2 - bw / 2;
  const by = y + h + 22;
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, 58, 16); ctx.fill();
  text(ctx, '↻  FLY AGAIN — R', width / 2, by + 39, 26, '#14213d', 'center', 900);
  clickRegions.push({ x: bx, y: by, w: bw, h: 58, action: 'restart' });
}

// Hangar: 12 upgrades bought with earnings, each with its real effect stated.
export function drawHangar(ctx, state, width, height) {
  ctx.fillStyle = 'rgba(8,18,38,0.62)';
  ctx.fillRect(0, 0, width, height);
  const w = 980;
  const h = 620;
  const x = width / 2 - w / 2;
  const y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 'rgba(9,22,42,0.96)');
  text(ctx, 'HANGAR — 12 UPGRADES', x + 36, y + 52, 34, '#ffd60a', 'left', 900);
  text(ctx, `$${state.earnings.toLocaleString('en-US')} to spend · U or P to close`, x + w - 36, y + 52, 19, '#80ffdb', 'right', 800);
  UPGRADES.forEach((upgrade, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = x + 30 + col * 312;
    const cy = y + 82 + row * 128;
    const cw = 296;
    const ch = 112;
    const owned = state.ownedUpgrades.includes(upgrade.id);
    const afford = state.earnings >= upgrade.cost;
    panel(ctx, cx, cy, cw, ch, owned ? 'rgba(20,80,60,0.92)' : 'rgba(18,38,68,0.95)');
    text(ctx, upgrade.name, cx + 16, cy + 34, 20, '#ffffff', 'left', 900);
    // Wrap the blurb to two lines by words.
    const words = upgrade.blurb.split(' ');
    let line = '';
    let lineY = cy + 60;
    for (const word of words) {
      if ((line + word).length > 34) {
        text(ctx, line.trim(), cx + 16, lineY, 15, '#bcd8f5', 'left', 600);
        line = '';
        lineY += 20;
      }
      line += `${word} `;
    }
    if (line.trim()) text(ctx, line.trim(), cx + 16, lineY, 15, '#bcd8f5', 'left', 600);
    text(ctx, owned ? '✓ FITTED' : `$${upgrade.cost}`, cx + cw - 16, cy + ch - 16, 19,
      owned ? '#80ffdb' : afford ? '#ffd60a' : '#ff8fa3', 'right', 900);
    if (!owned) clickRegions.push({ x: cx, y: cy, w: cw, h: ch, action: `buy-${upgrade.id}` });
  });
}

// Full HUD pass for flight; title/end/hangar overlays drawn by main over this.
export function drawHud(ctx, state, width, height) {
  clickRegions.length = 0;
  drawCompass(ctx, state, width);
  drawScoreBlock(ctx, state);
  drawContractPanel(ctx, state, width);
  drawMinimap(ctx, state, width);
  drawWeightGauge(ctx, state, width);
  drawInstruments(ctx, state, height);
  drawOffers(ctx, state);
  drawBanner(ctx, state, width);
  drawControlsHint(ctx, state, width, height);
  if (state.paused && !state.hangarOpen) {
    panel(ctx, width / 2 - 190, height / 2 - 56, 380, 112, 'rgba(9,22,42,0.94)');
    text(ctx, 'PAUSED', width / 2, height / 2 - 8, 40, '#ffd60a', 'center', 900);
    text(ctx, 'P to fly · U hangar · R restart', width / 2, height / 2 + 30, 17, '#dbeafe', 'center', 700);
  }
}
