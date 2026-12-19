// HEAVY / LIGHT — main loop and state machine. Fixed-step physics from engine.js,
// scene from render.js, instruments from hud.js, procedural sound from audio.js.
// Title -> choose a contract -> pickup low pass (HEAVY) -> drop on the ring
// (LIGHT, balloon) -> choose again -> land home for the sortie grade.
import { createGame, stepGame, buyUpgrade, stormAt, refreshOffers, toggleReturnHome } from './engine.js';
import { drawScene } from './render.js';
import { drawHud, drawTitleScreen, drawEndScreen, drawHangar, clickRegions } from './hud.js';
import { createInput } from './input.js';
import { applyShotPreset } from './shots.js';
import {
  ensureAudio, setMuted, updateEngineSound, playDropWhistle, playPickupClunk,
  playGradeChime, playStallAlarm, playThunder, playLandingThump, playCoin,
} from './audio.js';

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = LOGICAL_WIDTH;
canvas.height = LOGICAL_HEIGHT;

// Fit the 8:5 stage into the window without stretching the instruments.
function fitStage() {
  const scale = Math.min(window.innerWidth / LOGICAL_WIDTH, window.innerHeight / LOGICAL_HEIGHT);
  canvas.style.width = `${Math.floor(LOGICAL_WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(LOGICAL_HEIGHT * scale)}px`;
}
window.addEventListener('resize', fitStage);
fitStage();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 9;
const shotNumber = Number(params.get('shot')) || 0;

let state = createGame(seed);
let personalBest = 0;
try {
  personalBest = Number(window.localStorage.getItem('heavy-light-best')) || 0;
} catch {
  personalBest = 0;
}
let bestSavedForSortie = false;
const frozenShot = shotNumber >= 1 && shotNumber <= 4;
if (frozenShot) applyShotPreset(state, shotNumber);

const input = createInput(canvas, { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT });
let pendingDrop = false;
let pendingChoose = 0;
let lastEventSeen = '';
let lastStallAlarmAt = -10;
let lastThunderAt = -10;

function startSortie() {
  ensureAudio();
  if (state.phase === 'title') {
    state.phase = 'choose';
    refreshOffers(state);
    state.hintUntilSec = state.timeSec + 10;
    state.banner = 'CHOOSE A CONTRACT — 1 NEAR+LIGHT · 2 BALANCED · 3 FAR+HEAVY';
    state.bannerUntilSec = state.timeSec + 5;
  }
}

function restartSortie() {
  const owned = state.ownedUpgrades;
  state = createGame(seed + Math.floor(Math.random() * 1000));
  state.ownedUpgrades = owned; // the hangar keeps what you fitted
  state.phase = 'choose';
  refreshOffers(state);
  state.hintUntilSec = state.timeSec + 10;
  bestSavedForSortie = false;
  lastEventSeen = '';
}

function handleAction(action) {
  ensureAudio();
  if (typeof action === 'object' && action.click) {
    const region = [...clickRegions].reverse().find((r) =>
      action.click.x >= r.x && action.click.x <= r.x + r.w
      && action.click.y >= r.y && action.click.y <= r.y + r.h);
    if (region) handleAction(region.action);
    return;
  }
  if (action === 'start') startSortie();
  else if (action === 'restart') restartSortie();
  else if (action === 'drop') {
    if (state.phase === 'carry') {
      pendingDrop = true;
      playDropWhistle();
    }
  } else if (action.startsWith('choose-')) {
    if (state.phase === 'title') startSortie();
    pendingChoose = Number(action.slice('choose-'.length));
  } else if (action === 'gear') {
    state.gearDown = !state.gearDown;
  } else if (action === 'home') {
    // H heads home; H again cancels back to the interrupted phase.
    toggleReturnHome(state);
  } else if (action === 'pause') {
    if (state.hangarOpen) {
      state.hangarOpen = false;
      state.paused = false;
    } else {
      state.paused = !state.paused;
    }
  } else if (action === 'hangar') {
    state.hangarOpen = !state.hangarOpen;
    state.paused = state.hangarOpen;
  } else if (action === 'mute') {
    state.muted = !state.muted;
    setMuted(state.muted);
  } else if (action.startsWith('buy-')) {
    if (buyUpgrade(state, action.slice('buy-'.length))) playCoin();
  }
}

// Sounds follow engine events, so what you hear is what the physics did.
function reactToEvents() {
  if (state.lastEvent === lastEventSeen) return;
  lastEventSeen = state.lastEvent;
  if (state.lastEvent.startsWith('pickup:')) playPickupClunk();
  else if (state.lastEvent.startsWith('crate-landed:')) {
    playGradeChime(state.lastEvent.split(':')[1]);
  } else if (state.lastEvent.startsWith('landing:')) {
    playLandingThump(state.lastEvent.split(':')[1]);
  }
}

function savePersonalBest() {
  if (bestSavedForSortie) return;
  if (state.phase !== 'landed' && state.phase !== 'crashed') return;
  bestSavedForSortie = true;
  if (state.earnings > personalBest) {
    personalBest = state.earnings;
    try {
      window.localStorage.setItem('heavy-light-best', String(personalBest));
    } catch {
      // Private browsing: the best simply does not persist.
    }
  }
}

let lastTimestamp = performance.now();
let accumulator = 0;
const STEP_SECONDS = 1 / 60;

function frame(timestamp) {
  const elapsed = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  if (!frozenShot) {
    const polled = input.poll();
    for (const action of polled.actions) handleAction(action);
    accumulator += elapsed;
    while (accumulator >= STEP_SECONDS) {
      stepGame(state, {
        throttleDelta: polled.throttleDelta,
        bank: polled.bank,
        pitchDelta: polled.pitchDelta,
        drop: pendingDrop,
        choose: pendingChoose,
      }, STEP_SECONDS);
      pendingDrop = false;
      pendingChoose = 0;
      accumulator -= STEP_SECONDS;
    }
    reactToEvents();
    savePersonalBest();
    updateEngineSound(state);
    if (state.stalled && state.timeSec - lastStallAlarmAt > 1.6) {
      lastStallAlarmAt = state.timeSec;
      playStallAlarm();
    }
    const storm = stormAt(state);
    if (storm && storm.depth > 0.5 && state.timeSec - lastThunderAt > 4) {
      lastThunderAt = state.timeSec;
      playThunder();
    }
  }

  const renderTime = frozenShot ? 12.34 : state.timeSec;
  drawScene(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT, renderTime);
  if (state.phase === 'title') {
    clickRegions.length = 0;
    drawTitleScreen(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT, personalBest);
  } else if (state.phase === 'landed' || state.phase === 'crashed') {
    drawHud(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawEndScreen(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT, personalBest);
  } else {
    drawHud(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
  if (state.hangarOpen) drawHangar(ctx, state, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const status = document.getElementById('status');
  if (status && !frozenShot) {
    status.textContent = `${state.phase}, weight ${Math.round(620 + state.fuelKg + state.cargoKg)} kilograms, `
      + `altitude ${Math.round(state.altitudeM * 3.28084)} feet, speed ${Math.round(state.speedKt)} knots, `
      + `earnings ${state.earnings} dollars`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
