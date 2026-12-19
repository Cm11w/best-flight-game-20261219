// HEAVY / LIGHT — deterministic screenshot presets (?shot=1..4). Each preset puts
// the real engine into a named moment with a fixed seed and frozen clock, so the
// four screenshots are honest renders of the game itself: cover, title, the
// light-after-drop moment with contract offers, and the runway final.
import { SKY_PORTS, HOME_PORT } from './data.js';
import { refreshOffers, RUNWAY_HEADING_RAD } from './engine.js';

function portByName(name) {
  return SKY_PORTS.find((p) => p.name === name);
}

function baseFlight(state) {
  state.timeSec = 42;
  state.sortieSec = 187;
  state.hintUntilSec = 0;
  state.bannerUntilSec = 999;
  state.paused = false;
  state.hangarOpen = false;
}

// Shot 1, the cover: HEAVY with 300 kg of mangoes slung under the belly, the gold
// drop ring 680 m ahead over Driftwood Bay, storm Wraith on the right shoulder,
// full HUD and the heavy command banner. The verb, readable at thumbnail size.
function shotCover(state) {
  baseFlight(state);
  const contract = state.contracts.find(
    (c) => SKY_PORTS[c.originId].name === 'Copper Quay' && SKY_PORTS[c.destinationId].name === 'Driftwood Bay');
  state.activeContract = contract;
  state.phase = 'carry';
  state.currentPortId = contract.originId;
  state.cratesAboard = contract.crates;
  state.cargoKg = contract.cargoKg;
  const dest = portByName('Driftwood Bay');
  state.x = dest.x - 560;
  state.y = dest.y - 400;
  state.headingRad = Math.PI / 4;
  state.altitudeM = 168;
  state.speedKt = 84;
  state.throttle = 0.86;
  state.roll = -0.16;
  state.pitch = 0.05;
  state.verticalSpeedMs = 1.8;
  state.fuelKg = 118;
  state.hull = 92;
  state.earnings = 1240;
  state.contractsDone = 2;
  state.combo = 1;
  state.windHeadingRad = 2.4;
  state.windKt = 11;
  state.banner = 'HEAVY 1038 kg — CLIMB GENTLY · DROP RING 690 m';
}

// Shot 2, the title over a live light flight toward the island chain.
function shotTitle(state) {
  baseFlight(state);
  state.phase = 'title';
  state.activeContract = null;
  state.cratesAboard = 0;
  state.cargoKg = 0;
  const dest = portByName('Driftwood Bay');
  state.x = dest.x - 520;
  state.y = dest.y - 430;
  state.headingRad = Math.atan2(430, 520);
  state.altitudeM = 205;
  state.speedKt = 82;
  state.throttle = 0.7;
  state.roll = 0.14;
  state.pitch = 0.03;
  state.fuelKg = 150;
  state.hull = 100;
  state.earnings = 0;
  state.contractsDone = 0;
  state.banner = '';
  state.bannerUntilSec = 0;
}

// Shot 3, the release: crates under parachutes beside the aircraft, LIGHT banner,
// balloon surge on the vertical speed, and the three next contracts to choose.
function shotDrop(state) {
  baseFlight(state);
  state.phase = 'choose';
  state.activeContract = null;
  state.currentPortId = portByName('Driftwood Bay').id;
  refreshOffers(state);
  const dest = portByName('Driftwood Bay');
  state.x = dest.x - 270;
  state.y = dest.y - 270;
  state.headingRad = Math.PI / 4;
  state.altitudeM = 168;
  state.speedKt = 88;
  state.throttle = 0.55;
  state.roll = 0.20;
  state.pitch = -0.06;
  state.verticalSpeedMs = 6.4;
  state.balloonMs = 5.2;
  state.cratesAboard = 0;
  state.cargoKg = 0;
  state.fuelKg = 104;
  state.hull = 88;
  state.earnings = 1685;
  state.contractsDone = 3;
  state.combo = 2;
  state.bestDropGrade = 'PERFECT';
  // Three crates just released, staggered ahead-right under striped canopies.
  const forward = { x: Math.cos(state.headingRad), y: Math.sin(state.headingRad) };
  const right = { x: Math.sin(state.headingRad), y: -Math.cos(state.headingRad) };
  state.fallingCrates = [0, 1, 2].map((i) => ({
    x: state.x + forward.x * (195 + i * 46) + right.x * (92 + i * 36),
    y: state.y + forward.y * (195 + i * 46) + right.y * (92 + i * 36),
    altitudeM: 142 - i * 17,
    vx: 4, vy: 4,
    kg: 60,
    contractId: state.contracts.find(
      (c) => SKY_PORTS[c.destinationId].name === 'Driftwood Bay' && c.cargoId === 'mangoes').id,
    swayPhase: i * 1.7,
  }));
  state.banner = 'LIGHT 724 kg — NOSE DOWN, EASE THROTTLE!';
}

// Shot 4, the final: gear down, aligned with the Kite Home strip, low fuel,
// earnings banked, runway lights ahead.
function shotRunway(state) {
  baseFlight(state);
  state.phase = 'return';
  state.activeContract = null;
  state.cratesAboard = 0;
  state.cargoKg = 0;
  state.currentPortId = HOME_PORT.id;
  state.headingRad = RUNWAY_HEADING_RAD;
  state.x = HOME_PORT.x - Math.cos(RUNWAY_HEADING_RAD) * 640;
  state.y = HOME_PORT.y - Math.sin(RUNWAY_HEADING_RAD) * 640;
  state.altitudeM = 72;
  state.speedKt = 64;
  state.throttle = 0.38;
  state.roll = 0.03;
  state.pitch = -0.045;
  state.verticalSpeedMs = -1.7;
  state.gearDown = true;
  state.fuelKg = 34;
  state.hull = 81;
  state.earnings = 2180;
  state.contractsDone = 5;
  state.combo = 2;
  state.bestDropGrade = 'PERFECT';
  state.sortieSec = 402;
  state.banner = 'FINAL — KITE HOME RUNWAY · GEAR DOWN · 64 kt';
}

export const SHOT_PRESETS = {
  1: shotCover,
  2: shotTitle,
  3: shotDrop,
  4: shotRunway,
};

export function applyShotPreset(state, shotNumber) {
  const preset = SHOT_PRESETS[shotNumber];
  if (!preset) return false;
  preset(state);
  return true;
}
