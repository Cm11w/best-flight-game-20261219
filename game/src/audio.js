// HEAVY / LIGHT — procedural WebAudio: engine hum that follows throttle and weight,
// drop whistle, grade chimes, stall alarm and storm thunder. No audio files.
let context = null;
let engineOscillator = null;
let engineGain = null;
let engineFilter = null;
let muted = false;

export function ensureAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return context;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  context = new AudioCtor();
  engineOscillator = context.createOscillator();
  engineOscillator.type = 'sawtooth';
  engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = context.createGain();
  engineGain.gain.value = 0;
  engineOscillator.connect(engineFilter).connect(engineGain).connect(context.destination);
  engineOscillator.start();
  return context;
}

export function setMuted(value) {
  muted = value;
  if (engineGain && context) {
    engineGain.gain.setTargetAtTime(muted ? 0 : 0.045, context.currentTime, 0.1);
  }
}

// Engine pitch sags under a heavy load and rises when the crates leave: the
// heavy/light verb you can hear.
export function updateEngineSound(state) {
  if (!context || !engineOscillator) return;
  const heavySag = Math.min(1, Math.max(0, (state.cargoKg) / 420));
  const frequency = 52 + state.throttle * 88 - heavySag * 14 + state.balloonMs * 2.2;
  engineOscillator.frequency.setTargetAtTime(frequency, context.currentTime, 0.08);
  engineFilter.frequency.setTargetAtTime(300 + state.throttle * 700, context.currentTime, 0.1);
  if (!muted) {
    engineGain.gain.setTargetAtTime(state.phase === 'title' ? 0.012 : 0.05, context.currentTime, 0.15);
  }
}

function tone(frequency, seconds, type = 'sine', volume = 0.14, slideTo = null, delay = 0) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

export function playDropWhistle() {
  tone(1500, 0.85, 'sine', 0.10, 420);
}

export function playPickupClunk() {
  tone(120, 0.22, 'square', 0.16, 60);
  tone(240, 0.3, 'triangle', 0.12, 140, 0.05);
}

export function playGradeChime(grade) {
  if (grade === 'PERFECT') {
    tone(880, 0.22, 'sine', 0.16);
    tone(1174, 0.26, 'sine', 0.16, null, 0.12);
    tone(1568, 0.4, 'sine', 0.16, null, 0.24);
  } else if (grade === 'GOOD') {
    tone(784, 0.24, 'sine', 0.14);
    tone(1046, 0.34, 'sine', 0.14, null, 0.13);
  } else {
    tone(392, 0.35, 'triangle', 0.12, 294);
  }
}

export function playStallAlarm() {
  tone(980, 0.16, 'square', 0.07);
  tone(980, 0.16, 'square', 0.07, null, 0.2);
}

export function playThunder() {
  if (!context || muted) return;
  const seconds = 1.1;
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.8);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 180;
  const gain = context.createGain();
  gain.gain.value = 0.34;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start();
}

export function playLandingThump(grade) {
  if (grade === 'CRASH') {
    tone(90, 0.7, 'square', 0.22, 38);
    playThunder();
  } else if (grade === 'BUTTER') {
    tone(659, 0.25, 'sine', 0.15);
    tone(988, 0.42, 'sine', 0.15, null, 0.14);
  } else {
    tone(150, 0.3, 'triangle', 0.18, 80);
  }
}

export function playCoin() {
  tone(1320, 0.12, 'sine', 0.10);
  tone(1760, 0.2, 'sine', 0.10, null, 0.07);
}
