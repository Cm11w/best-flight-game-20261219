# HEAVY / LIGHT — every crate you drop makes you climb: 144 contracts, 36 sky-ports, 24 storm cells

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![make.fun rank](https://make.fun/badge/best-flight-game-20261219-1200/Cm11w/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![make.fun reward](https://make.fun/badge/best-flight-game-20261219-1200/Cm11w/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

**144 contracts · 36 sky-ports · 24 storm cells · 12 hangar upgrades**

You fly the Moth, callsign KITE-9, a small cargo kite over a golden-hour
archipelago. The core verb is ballast: cargo is not a counter, it is weight.
Winch crates aboard on a low pass and the aircraft instantly gets heavy —
stall speed climbs, bank authority fades, sink grows, and you must add throttle
and climb gently. Drop the crates on the gold ring and she gets light in the
same second and balloons upward, so you push the nose down and ease the
throttle or overshoot into a stall. Every pickup and every drop changes the
physics and the next decision: route, altitude, approach speed, landing.

## The systems are real

- **36 named sky-ports** (harbour, mesa, volcano, lagoon, lighthouse, market)
  on a 7.6 × 5.6 km chart, each with its landmark, trees, houses and boats.
- **144 contracts** = 36 ports × 4 cargo types (medicine 25 kg/crate, mail
  40 kg, mangoes 60 kg, machinery 90 kg, each with its own pay rate and
  fragility). At every port you choose from 3 offers: near + light + safe,
  balanced, or far + heavy + rich. That choice is the game.
- **24 named storm cells** drift across the chart. Inside one, wind shoves
  you sideways, turbulence shakes the roll and the hull wears down — but
  contracts whose real route crosses a cell pay storm-pay, computed by
  sampling the route segment.
- **12 hangar upgrades** (bigger engine, long wing, drop tank, riveted hull,
  parachute brake, storm compass, fast winch, trim ballast, feather prop,
  ring lights, port radio, springs seat), each wired to a real engine number.
  The storm compass puts the nearest cell's arrow, name and range on the HUD
  and keeps storm name labels readable to 3 km (1.4 km without it); ring
  lights keep the objective ring label readable to 2.6 km (1.4 km without)
  and draw the ring brighter; the port radio makes offer cards quote exact
  pay, storm-pay and range instead of rounded estimates.
- Fuel burn grows with throttle and weight; hull, sortie clock, earnings,
  combo and best drop grade are tracked. Drop grading (PERFECT / GOOD / FAR /
  LOST AT SEA) is measured from where each parachuted crate actually lands,
  with wind drift and fragile-cargo docking. Landing home is graded
  BUTTER / GOOD / HARD / CRASH from sink rate, alignment and speed.

## How to fly

| Input | Action |
|---|---|
| Enter / click FLY | Start the sortie |
| 1 / 2 / 3 or click a card | Choose a contract |
| W / S | Throttle up / down |
| A / D or ← / → | Bank left / right |
| ↑ / ↓ | Pitch up / down |
| Space | Drop the crates (then nose down!) |
| G | Landing gear |
| H | Head home to land (press again to cancel) |
| U | Hangar upgrades |
| P | Pause |
| M | Mute |
| R | Fly again |
| Mouse drag | Bank and pitch |

Loop: choose a contract, low-pass the blue pickup ring to get HEAVY, fly the
leg (thread storms for storm-pay or skirt them), lead the gold drop ring and
release, ride the balloon, choose the next contract at the new port, and land
on the Kite Home runway before fuel or hull runs out.

## Layout

- `game/index.html` — the page; static, offline, no network requests.
- `game/src/data.js` — 36 ports, 144 contracts, 24 storms, 12 upgrades, cargo types.
- `game/src/engine.js` — pure deterministic flight physics: weight, stall,
  bank, climb, balloon, pickup, drop, storm effects, landing grades.
- `game/src/world.js` — island features, runway geometry, compass helpers.
- `game/src/render.js` — chase-view perspective renderer: archipelago, rings,
  storm columns, parachuted crates, the Moth large in frame.
- `game/src/hud.js` — compass, ALT/SPD/HDG instruments, attitude ball, the
  giant WEIGHT gauge with stall zone, contract offers, banner, minimap,
  title / end / hangar screens.
- `game/src/audio.js` — procedural WebAudio: engine hum that sags when heavy,
  drop whistle, grade chimes, stall alarm, thunder.
- `game/src/input.js` — keyboard and mouse (drag to bank, click the cards).
- `game/src/shots.js` — deterministic screenshot presets (`?shot=1..4`).
- `game/src/main.js` — fixed-step loop and state machine.
- `main.ts` / `serve.ts` / `vendor/makefun-game.ts` — hand-in and local serve.

Run locally with `node serve.ts`, then open the printed localhost address.
Hand in with `MAKEFUN_OUTPUT_DIR=out node main.ts`.
