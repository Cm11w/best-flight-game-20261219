// HEAVY / LIGHT — flight engine. Pure state and physics, no DOM, so the same code
// runs in the browser and in a headless determinism test. The core verb: cargo is
// ballast. Picking crates up makes the Moth heavy, slow to bank and quick to stall;
// dropping them makes her light in the same second and she balloons upward until
// the pilot pushes the nose down and eases the throttle.
import {
  SKY_PORTS, HOME_PORT, CARGO_TYPES, UPGRADES,
  buildStormCells, buildContracts, cargoTypeById, makeRng, distanceBetween,
} from './data.js';

export const AIRFRAME_KG = 620;
export const BASE_FUEL_KG = 150;
export const KT_TO_MS = 0.514444;
export const DROP_RING_RADIUS_M = 95;
export const PICKUP_RING_RADIUS_M = 130;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Upgrade effects, read fresh from the owned set so buying one changes flight at once.
export function modifiersFor(owned) {
  const has = (id) => owned.includes(id);
  return {
    power: has('engine') ? 1.18 : 1,
    stallCutKt: has('wing') ? 7 : 0,
    fuelCapacityKg: BASE_FUEL_KG + (has('tank') ? 70 : 0),
    hullMax: 100 + (has('hull') ? 45 : 0),
    chuteDrift: has('chute') ? 0.5 : 1,
    stormCompass: has('compass'),
    pickupCeilingM: 150 + (has('winch') ? 40 : 0),
    balloonScale: has('ballast') ? 0.6 : 1,
    throttleRate: has('prop') ? 1.1 : 0.55,
    ringSightM: has('lights') ? 2600 : 1400,
    radio: has('radio'),
    seat: has('seat'),
  };
}

// Storm Compass readout: the nearest cell, its range and a relative-bearing
// arrow for the HUD. Without the compass the HUD shows none of this and storm
// name labels in the world only appear inside stormLabelRangeM.
export function nearestStorm(state) {
  let best = null;
  for (const storm of state.storms) {
    const dx = storm.x - state.x;
    const dy = storm.y - state.y;
    const distanceM = Math.hypot(dx, dy);
    if (!best || distanceM < best.distanceM) {
      const bearingRad = Math.atan2(dy, dx);
      let relativeRad = bearingRad - state.headingRad;
      relativeRad = ((relativeRad + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      // Positive relative bearing is to port (left) in chart coordinates.
      const arrows = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];
      const sector = ((Math.round(relativeRad / (Math.PI / 4)) % 8) + 8) % 8;
      best = { storm, distanceM, bearingRad, relativeRad, arrow: arrows[sector] };
    }
  }
  return best;
}

export function stormLabelRangeM(owned) {
  return modifiersFor(owned).stormCompass ? 3000 : 1400;
}

// Ring Lights: the objective ring label pill is readable out to ringSightM
// (1.4 km bare, 2.6 km lit) and the ring itself is drawn brighter when lit.
export function ringLabelVisible(distanceM, owned) {
  return distanceM <= modifiersFor(owned).ringSightM;
}

// Port Radio: with it, offer cards quote exact pay, exact storm-pay and the
// exact range. Without it the same card is an estimate: pay rounded to the
// nearest $10, range to the nearest half kilometre, storm-pay unknown.
export function offerFigures(contract, owned) {
  if (modifiersFor(owned).radio) {
    return {
      exact: true,
      payText: `$${contract.pay}`,
      distanceText: `${(contract.distanceM / 1000).toFixed(2)} km`,
      stormText: contract.stormBonus > 0 ? `⚡+$${contract.stormBonus} storm-pay` : 'calm route',
    };
  }
  return {
    exact: false,
    payText: `~$${Math.round(contract.pay / 10) * 10}`,
    distanceText: `~${(Math.round(contract.distanceM / 500) * 0.5).toFixed(1)} km`,
    stormText: contract.stormBonus > 0 ? '⚡ storm-pay ?' : 'calm route',
  };
}

// Total flying weight: airframe + fuel still aboard + crates slung under the belly.
export function totalWeightKg(state) {
  return Math.round(AIRFRAME_KG + state.fuelKg + state.cargoKg);
}

// Stall speed climbs with the square root of weight, like a real wing loading curve.
export function stallSpeedKt(state) {
  const mods = modifiersFor(state.ownedUpgrades);
  const ratio = totalWeightKg(state) / AIRFRAME_KG;
  return Math.max(26, 34 * Math.sqrt(ratio) * 1.18 - mods.stallCutKt);
}

// Bank authority fades as weight grows: a loaded Moth turns like a laden barge.
export function turnRateRadPerSec(state) {
  const heavy = clamp((totalWeightKg(state) - 700) / 500, 0, 1);
  return lerp(0.62, 0.34, heavy);
}

export function createGame(seed = 9) {
  const storms = buildStormCells(seed);
  const contracts = buildContracts(seed, storms);
  const state = {
    seed,
    rng: makeRng(seed ^ 0x9e37),
    phase: 'title', // title | choose | pickup | carry | return | landed | crashed
    returnFromPhase: null, // phase H interrupted, so H again can cancel home
    timeSec: 0,
    sortieSec: 0,
    // Aircraft state over the chart.
    x: HOME_PORT.x - 620,
    y: HOME_PORT.y - 260,
    altitudeM: 210,
    headingRad: Math.atan2(260, 620), // toward Kite Home and the first islands
    speedKt: 78,
    pitch: 0.02,
    roll: 0,
    throttle: 0.72,
    gearDown: false,
    verticalSpeedMs: 0,
    balloonMs: 0, // the upward surge stored by a drop, decaying over seconds
    stalled: false,
    // Cargo and contract state.
    cargoKg: 0,
    cratesAboard: 0,
    activeContract: null,
    offers: [],
    currentPortId: HOME_PORT.id,
    fallingCrates: [], // {x,y,altitudeM,kg,contractId} under parachutes
    // Resources and score.
    fuelKg: BASE_FUEL_KG,
    hull: 100,
    earnings: 0,
    contractsDone: 0,
    bestDropGrade: null,
    combo: 0,
    landingGrade: null,
    ownedUpgrades: [],
    // Weather for the current leg.
    windHeadingRad: 0.7,
    windKt: 9,
    storms,
    contracts,
    banner: '',
    bannerUntilSec: 0,
    lastEvent: '',
    paused: false,
    hangarOpen: false,
    muted: false,
    hintUntilSec: 10,
  };
  refreshOffers(state);
  return state;
}

// The three offers at the current port: its four contracts sorted so the choice reads
// near-light-safe, balanced, far-heavy-rich. Picking one is the core decision.
export function refreshOffers(state) {
  const here = state.contracts.filter((c) => c.originId === state.currentPortId);
  const sorted = [...here].sort((a, b) => a.cargoKg * a.distanceM - b.cargoKg * b.distanceM);
  state.offers = [sorted[0], sorted[1] || sorted[0], sorted[sorted.length - 1]];
  return state.offers;
}

export function setBanner(state, text, seconds = 4) {
  state.banner = text;
  state.bannerUntilSec = state.timeSec + seconds;
}

export function chooseContract(state, offerIndex) {
  const contract = state.offers[offerIndex];
  if (!contract || state.phase !== 'choose') return null;
  state.activeContract = contract;
  state.phase = 'pickup';
  const origin = SKY_PORTS[contract.originId];
  const dest = SKY_PORTS[contract.destinationId];
  const cargo = cargoTypeById(contract.cargoId);
  setBanner(state, `PICK UP ${contract.crates}× ${cargo.name.toUpperCase()} · ${contract.cargoKg} kg AT ${origin.name.toUpperCase()} — LOW PASS`, 5);
  state.lastEvent = `contract:${contract.id}:${origin.name}->${dest.name}`;
  return contract;
}

// Flying low through the blue pickup ring winches the crates aboard. Weight, stall
// speed and sink all jump in the same instant: HEAVY, more throttle, climb gently.
export function pickupCargo(state) {
  const contract = state.activeContract;
  if (!contract || state.phase !== 'pickup') return false;
  state.cratesAboard = contract.crates;
  state.cargoKg = contract.cargoKg;
  state.phase = 'carry';
  const dest = SKY_PORTS[contract.destinationId];
  setBanner(state, `HEAVY ${totalWeightKg(state)} kg — MORE THROTTLE, CLIMB GENTLY · DROP AT ${dest.name.toUpperCase()}`, 5);
  state.lastEvent = `pickup:${contract.cargoKg}kg`;
  return true;
}

// SPACE over the gold ring: crates leave under parachutes and the aircraft, suddenly
// hundreds of kilograms lighter, balloons upward. Nose down or overshoot and stall.
export function dropCargo(state) {
  const contract = state.activeContract;
  if (!contract || state.phase !== 'carry' || state.cratesAboard <= 0) return false;
  const mods = modifiersFor(state.ownedUpgrades);
  for (let i = 0; i < state.cratesAboard; i++) {
    state.fallingCrates.push({
      x: state.x + (state.rng() - 0.5) * 14,
      y: state.y + (state.rng() - 0.5) * 14,
      altitudeM: state.altitudeM - 6,
      vx: Math.cos(state.headingRad) * state.speedKt * KT_TO_MS * 0.22,
      vy: Math.sin(state.headingRad) * state.speedKt * KT_TO_MS * 0.22,
      kg: cargoTypeById(contract.cargoId).kgPerCrate,
      contractId: contract.id,
      swayPhase: state.rng() * Math.PI * 2,
    });
  }
  const shedKg = state.cargoKg;
  state.cratesAboard = 0;
  state.cargoKg = 0;
  // The balloon surge scales with how much ballast just left the belly.
  state.balloonMs = clamp(shedKg / 46, 2.4, 9.5) * mods.balloonScale;
  state.phase = 'choose';
  state.currentPortId = contract.destinationId;
  // The next leg starts now, not when the crates touch down: clear the old
  // contract and offer this port's contracts at once, so choosing while the
  // crates still fall picks from the destination port, never the origin.
  // Settlement stays keyed by each falling crate's contractId, so the old
  // contract still pays and counts exactly once when its last crate lands,
  // and it can never clear a newer contract chosen in the meantime.
  state.activeContract = null;
  state.returnFromPhase = null;
  refreshOffers(state);
  // New leg, new wind.
  state.windHeadingRad = state.rng() * Math.PI * 2;
  state.windKt = 5 + Math.floor(state.rng() * 14);
  setBanner(state, `LIGHT ${totalWeightKg(state)} kg — NOSE DOWN, EASE THROTTLE!`, 4.5);
  state.lastEvent = `drop:${shedKg}kg`;
  return true;
}

// A crate touches the sea or the island: grade by distance from the ring centre and
// pay out, with fragile cargo docked harder for a far landing.
export function gradeDrop(distanceM) {
  if (distanceM <= 34) return { grade: 'PERFECT', payScale: 1.25 };
  if (distanceM <= DROP_RING_RADIUS_M) return { grade: 'GOOD', payScale: 1 };
  if (distanceM <= 210) return { grade: 'FAR', payScale: 0.55 };
  return { grade: 'LOST AT SEA', payScale: 0.12 };
}

function settleFallingCrates(state, dt) {
  const mods = modifiersFor(state.ownedUpgrades);
  const windMs = state.windKt * KT_TO_MS * mods.chuteDrift;
  for (const crate of state.fallingCrates) {
    crate.altitudeM -= 9.5 * dt; // parachute descent
    crate.vx = lerp(crate.vx, Math.cos(state.windHeadingRad) * windMs, dt * 1.4);
    crate.vy = lerp(crate.vy, Math.sin(state.windHeadingRad) * windMs, dt * 1.4);
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
  }
  const landed = state.fallingCrates.filter((c) => c.altitudeM <= 0);
  state.fallingCrates = state.fallingCrates.filter((c) => c.altitudeM > 0);
  for (const crate of landed) {
    const contract = state.contracts[crate.contractId];
    const dest = SKY_PORTS[contract.destinationId];
    const dist = Math.hypot(crate.x - dest.x, crate.y - dest.y);
    const { grade, payScale } = gradeDrop(dist);
    const cargo = cargoTypeById(contract.cargoId);
    const fragilityDock = grade === 'FAR' || grade === 'LOST AT SEA' ? 1 - cargo.fragility * 0.35 : 1;
    const share = (contract.pay / contract.crates) * payScale * fragilityDock;
    state.earnings += Math.round(share);
    if (grade === 'PERFECT') state.combo += 1; else if (grade !== 'GOOD') state.combo = 0;
    const rank = { PERFECT: 3, GOOD: 2, FAR: 1, 'LOST AT SEA': 0 };
    if (!state.bestDropGrade || rank[grade] > rank[state.bestDropGrade]) state.bestDropGrade = grade;
    state.lastEvent = `crate-landed:${grade}:${Math.round(dist)}m`;
    if (state.phase === 'choose') {
      setBanner(state, `${grade} DROP · ${Math.round(dist)} m FROM RING · +$${Math.round(share)} — PICK THE NEXT CONTRACT 1/2/3`, 5);
    }
  }
  // A contract completes when its own last crate lands. The pilot may already
  // have chosen the next contract while these crates were still falling (the
  // drop banner invites exactly that), so completion is keyed by contract id
  // and must never clear or re-offer over a newer active contract — doing so
  // left phase 'pickup' with no contract and no objective: a soft-lock.
  for (const contractId of new Set(landed.map((c) => c.contractId))) {
    if (state.fallingCrates.some((c) => c.contractId === contractId)) continue;
    state.contractsDone += 1;
    // dropCargo already cleared this contract and refreshed the destination
    // offers; this only covers a state built by hand. It must not refresh
    // offers or touch wind over a newer contract chosen while crates fell.
    if (state.activeContract && state.activeContract.id === contractId) {
      state.activeContract = null;
    }
  }
}

// Storm influence at the aircraft: wind push, roll shake and hull wear, all scaled
// by how deep inside a cell the Moth is flying.
export function stormAt(state, x = state.x, y = state.y) {
  let strongest = null;
  for (const storm of state.storms) {
    const d = Math.hypot(x - storm.x, y - storm.y);
    const depth = clamp(1 - d / storm.radius, 0, 1);
    if (depth > 0 && (!strongest || depth > strongest.depth)) strongest = { storm, depth };
  }
  return strongest;
}

export function buyUpgrade(state, upgradeId) {
  const upgrade = UPGRADES.find((u) => u.id === upgradeId);
  if (!upgrade || state.ownedUpgrades.includes(upgradeId)) return false;
  if (state.earnings < upgrade.cost) return false;
  state.earnings -= upgrade.cost;
  state.ownedUpgrades.push(upgradeId);
  if (upgradeId === 'tank') state.fuelKg += 70;
  if (upgradeId === 'hull') state.hull += 45;
  state.lastEvent = `upgrade:${upgradeId}`;
  return true;
}

// H toggles heading home: press it in choose/pickup/carry to head for the
// runway, press it again while returning to cancel back to the interrupted
// phase with contract and cargo untouched.
export function toggleReturnHome(state) {
  if (state.phase === 'return') {
    const back = ['choose', 'pickup', 'carry'].includes(state.returnFromPhase)
      ? state.returnFromPhase
      : state.activeContract
        ? (state.cratesAboard > 0 ? 'carry' : 'pickup')
        : 'choose';
    state.phase = back;
    state.returnFromPhase = null;
    setBanner(state, back === 'carry'
      ? 'RETURN CANCELLED — DELIVER THE CARGO'
      : back === 'pickup'
        ? 'RETURN CANCELLED — PICK UP THE CARGO'
        : 'RETURN CANCELLED — CHOOSE A CONTRACT', 3.5);
    state.lastEvent = `return-cancelled:${back}`;
    return true;
  }
  if (state.phase === 'title' || state.phase === 'landed' || state.phase === 'crashed') return false;
  state.returnFromPhase = state.phase;
  state.phase = 'return';
  setBanner(state, 'HEADING HOME — LAND AT KITE HOME, GEAR DOWN (G) · H AGAIN CANCELS', 4);
  state.lastEvent = 'return:home';
  return true;
}

// Landing grade on the home runway from sink rate, heading alignment and speed.
export function gradeLanding(sinkMs, headingErrorDeg, speedKt) {
  if (sinkMs > 7.5 || headingErrorDeg > 38 || speedKt > 118) return 'CRASH';
  if (sinkMs <= 1.6 && headingErrorDeg <= 8 && speedKt <= 72) return 'BUTTER';
  if (sinkMs <= 3.4 && headingErrorDeg <= 18 && speedKt <= 92) return 'GOOD';
  return 'HARD';
}

export const RUNWAY_HEADING_RAD = Math.PI / 5; // Kite Home strip runs ENE

function checkLanding(state) {
  const home = HOME_PORT;
  const dist = Math.hypot(state.x - home.x, state.y - home.y);
  if (state.altitudeM > 4 || dist > 430) return;
  let err = Math.abs(((state.headingRad - RUNWAY_HEADING_RAD) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
  err = Math.min(err, Math.PI - err); // either runway direction counts
  const sink = Math.max(0, -state.verticalSpeedMs);
  const grade = gradeLanding(sink, err * 180 / Math.PI, state.speedKt);
  state.landingGrade = grade;
  if (grade === 'CRASH') {
    state.phase = 'crashed';
    state.hull = Math.max(0, state.hull - 60);
    setBanner(state, 'CRASHED ON THE STRIP — THE MOTH IS A KITE NOW', 8);
  } else {
    state.phase = 'landed';
    if (grade === 'HARD') state.hull -= modifiersFor(state.ownedUpgrades).seat ? 6 : 12;
    const bonus = grade === 'BUTTER' ? 260 : grade === 'GOOD' ? 140 : 40;
    state.earnings += bonus;
    setBanner(state, `${grade} LANDING · +$${bonus}`, 8);
  }
  state.lastEvent = `landing:${grade}`;
}

// One fixed physics step. Input: {throttleDelta, bank, pitchDelta, drop, choose}.
export function stepGame(state, input, dt) {
  if (state.paused || state.phase === 'title' || state.phase === 'landed' || state.phase === 'crashed') {
    state.timeSec += dt;
    return state;
  }
  const mods = modifiersFor(state.ownedUpgrades);
  state.timeSec += dt;
  state.sortieSec += dt;

  // Storms drift on their headings and wrap around the chart.
  for (const storm of state.storms) {
    storm.x += Math.cos(storm.driftHeading) * storm.driftSpeed * dt;
    storm.y += Math.sin(storm.driftHeading) * storm.driftSpeed * dt;
    if (storm.x > 3800) storm.x = -3800;
    if (storm.x < -3800) storm.x = 3800;
    if (storm.y > 2900) storm.y = -2900;
    if (storm.y < -2900) storm.y = 2900;
  }

  if (input.choose) chooseContract(state, input.choose - 1);
  if (input.drop) dropCargo(state);

  // Throttle and attitude answer at rates the upgrades can sharpen.
  state.throttle = clamp(state.throttle + (input.throttleDelta || 0) * mods.throttleRate * dt, 0, 1);
  const targetRoll = clamp((input.bank || 0), -1, 1) * 0.85;
  state.roll = lerp(state.roll, targetRoll, clamp(dt * 3.2, 0, 1));
  state.pitch = clamp(state.pitch + (input.pitchDelta || 0) * 0.55 * dt, -0.38, 0.38);
  if (!input.pitchDelta) state.pitch = lerp(state.pitch, 0.01, dt * 0.35);

  const storm = stormAt(state);
  if (storm) {
    // Turbulence shakes the roll and the cell shoves the aircraft sideways.
    state.roll += Math.sin(state.timeSec * 7.3) * 0.16 * storm.depth;
    state.x += Math.cos(storm.storm.driftHeading + 1.2) * 13 * storm.depth * dt;
    state.y += Math.sin(storm.storm.driftHeading + 1.2) * 13 * storm.depth * dt;
    state.hull -= 2.6 * storm.depth * dt;
    if (storm.depth > 0.45 && state.timeSec > state.bannerUntilSec) {
      setBanner(state, `STORM ${storm.storm.name.toUpperCase()} — HULL ${Math.max(0, Math.round(state.hull))} · STORM-PAY IS EARNED IN HERE`, 2.5);
    }
  }

  // Heading turns with bank, slower when heavy. Speed chases a target set by
  // throttle, pitch and weight: heavy and nose-high bleeds speed toward the stall.
  state.headingRad += Math.sin(state.roll) * turnRateRadPerSec(state) * dt * 1.55;
  const weight = totalWeightKg(state);
  const heavyDrag = clamp((weight - 700) / 520, 0, 1);
  const targetSpeed = (30 + state.throttle * 96 * mods.power) * (1 - heavyDrag * 0.16)
    - state.pitch * 86 + (state.balloonMs > 0 ? -4 : 0);
  state.speedKt = clamp(lerp(state.speedKt, targetSpeed, clamp(dt * 0.55, 0, 1)), 18, 150);

  const stall = stallSpeedKt(state);
  state.stalled = state.speedKt < stall;
  if (state.stalled) {
    state.pitch = lerp(state.pitch, -0.3, dt * 1.6); // nose drops on its own
    if (state.timeSec > state.bannerUntilSec) {
      setBanner(state, `STALL ${Math.round(state.speedKt)} kt BELOW ${Math.round(stall)} kt — NOSE DOWN, FULL THROTTLE`, 2);
    }
  }

  // Climb: pitch and power lift, weight sinks, a fresh drop balloons. This one
  // equation is the whole heavy/light decision, every second of the flight.
  const speedMs = state.speedKt * KT_TO_MS;
  const lift = Math.sin(state.pitch) * speedMs * (0.55 + state.throttle * 0.65) * mods.power;
  const sink = clamp((weight - 640) / 95, 0, 6.5) + (state.stalled ? 7.5 : 0)
    + (state.speedKt < stall + 12 ? 2.2 : 0);
  state.balloonMs = Math.max(0, state.balloonMs - dt * 1.35);
  state.verticalSpeedMs = lift - sink + state.balloonMs;
  state.altitudeM = clamp(state.altitudeM + state.verticalSpeedMs * dt, 0, 620);

  // Ground track plus wind drift.
  state.x += (Math.cos(state.headingRad) * speedMs + Math.cos(state.windHeadingRad) * state.windKt * KT_TO_MS * 0.4) * dt;
  state.y += (Math.sin(state.headingRad) * speedMs + Math.sin(state.windHeadingRad) * state.windKt * KT_TO_MS * 0.4) * dt;
  state.x = clamp(state.x, -3750, 3750);
  state.y = clamp(state.y, -2750, 2750);

  // Fuel burn grows with throttle and weight; an empty tank ends the argument.
  state.fuelKg = Math.max(0, state.fuelKg - dt * (0.32 + state.throttle * 0.85) * (0.8 + heavyDrag * 0.5));
  if (state.fuelKg <= 0) state.throttle = Math.max(0, state.throttle - dt * 0.2);
  if (state.fuelKg < 26 && state.phase !== 'return' && state.timeSec > state.bannerUntilSec) {
    setBanner(state, 'FUEL LOW — FINISH THIS DROP, THEN LAND AT KITE HOME (H)', 3);
  }

  // Pickup: low pass through the blue ring at the contract origin.
  if (state.phase === 'pickup' && state.activeContract) {
    const origin = SKY_PORTS[state.activeContract.originId];
    const d = Math.hypot(state.x - origin.x, state.y - origin.y);
    if (d < PICKUP_RING_RADIUS_M && state.altitudeM < mods.pickupCeilingM && state.altitudeM > 12) {
      pickupCargo(state);
    }
  }

  settleFallingCrates(state, dt);

  // Terrain and sea: touching down anywhere but the home strip hurts.
  if (state.altitudeM <= 1) {
    const homeDist = Math.hypot(state.x - HOME_PORT.x, state.y - HOME_PORT.y);
    if (homeDist <= 430 && state.gearDown) checkLanding(state);
    else if (state.verticalSpeedMs < -6 || state.speedKt > 105) {
      state.phase = 'crashed';
      state.landingGrade = 'CRASH';
      setBanner(state, 'DITCHED — THE SEA KEEPS THE CARGO', 8);
    } else {
      // A gentle belly touch on water or sand: bounce back up, hull pays.
      state.altitudeM = 6;
      state.pitch = 0.16;
      state.hull -= modifiersFor(state.ownedUpgrades).seat ? 5 : 10;
      setBanner(state, 'TOO LOW — THAT WAS THE SEA. CLIMB!', 3);
    }
  }
  if (state.hull <= 0 && state.phase !== 'crashed') {
    state.phase = 'crashed';
    state.landingGrade = 'CRASH';
    setBanner(state, 'HULL GONE — THE STORMS WIN THIS SORTIE', 8);
  }
  return state;
}

// Distance and bearing to the current objective, for HUD labels and the banner.
export function objectiveFor(state) {
  if (state.phase === 'pickup' && state.activeContract) {
    const port = SKY_PORTS[state.activeContract.originId];
    return { kind: 'pickup', port, distanceM: Math.hypot(state.x - port.x, state.y - port.y) };
  }
  if (state.phase === 'carry' && state.activeContract) {
    const port = SKY_PORTS[state.activeContract.destinationId];
    return { kind: 'drop', port, distanceM: Math.hypot(state.x - port.x, state.y - port.y) };
  }
  if (state.phase === 'return') {
    return { kind: 'runway', port: HOME_PORT, distanceM: Math.hypot(state.x - HOME_PORT.x, state.y - HOME_PORT.y) };
  }
  return null;
}

export { SKY_PORTS, HOME_PORT, CARGO_TYPES, UPGRADES, cargoTypeById, distanceBetween };
