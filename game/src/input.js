// HEAVY / LIGHT — keyboard and mouse input. Keys are tracked as held state for
// smooth throttle, bank and pitch; one-shot actions (drop, choose, gear, pause)
// fire as events the main loop drains. Mouse drag banks and pitches; clicks hit
// the HUD regions registered during drawing.
export function createInput(canvas, logicalSize) {
  const held = new Set();
  const actions = [];
  let dragStart = null;
  let dragBank = 0;
  let dragPitch = 0;

  const ONE_SHOT = {
    ' ': 'drop',
    Enter: 'start',
    g: 'gear', G: 'gear',
    h: 'home', H: 'home',
    p: 'pause', P: 'pause',
    u: 'hangar', U: 'hangar',
    m: 'mute', M: 'mute',
    r: 'restart', R: 'restart',
    1: 'choose-1', 2: 'choose-2', 3: 'choose-3',
  };

  window.addEventListener('keydown', (event) => {
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
    }
    if (!event.repeat && ONE_SHOT[event.key]) actions.push(ONE_SHOT[event.key]);
    held.add(event.key.toLowerCase());
  });
  window.addEventListener('keyup', (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * logicalSize.width,
      y: (event.clientY - rect.top) / rect.height * logicalSize.height,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    const point = toLogical(event);
    dragStart = point;
    actions.push({ click: point });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragStart) return;
    const point = toLogical(event);
    dragBank = Math.max(-1, Math.min(1, (point.x - dragStart.x) / 190));
    dragPitch = Math.max(-1, Math.min(1, (dragStart.y - point.y) / 170));
  });
  const endDrag = () => { dragStart = null; dragBank = 0; dragPitch = 0; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Snapshot for one physics step, plus the drained one-shot actions.
  function poll() {
    const throttleDelta = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0);
    const bank = ((held.has('d') || held.has('arrowright')) ? 1 : 0)
      - ((held.has('a') || held.has('arrowleft')) ? 1 : 0) + dragBank;
    const pitchDelta = ((held.has('arrowup')) ? 1 : 0)
      - ((held.has('arrowdown')) ? 1 : 0) + dragPitch * 0.9;
    return {
      throttleDelta,
      bank: Math.max(-1, Math.min(1, bank)),
      pitchDelta: Math.max(-1, Math.min(1, pitchDelta)),
      actions: actions.splice(0, actions.length),
    };
  }

  return { poll };
}
