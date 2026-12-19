// HEAVY / LIGHT — world data: 36 named sky-ports, 144 contracts (36 ports x 4 cargo
// types), 24 drifting storm cells and 12 hangar upgrades. Every count in the title is
// a real array here; the engine, HUD and minimap all read these same tables.

// Deterministic seeded random so a seed always builds the same archipelago.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cargo types: kilograms per crate is the whole game. Medicine is light and precious,
// machinery is a flying anchor. Fragile cargo loses pay when the drop lands far out.
export const CARGO_TYPES = [
  { id: 'medicine', name: 'Medicine', icon: '✚', kgPerCrate: 25, payPerKm: 46, fragility: 0.9, color: '#ff5d73' },
  { id: 'mail', name: 'Mail sacks', icon: '✉', kgPerCrate: 40, payPerKm: 30, fragility: 0.25, color: '#ffd166' },
  { id: 'mangoes', name: 'Mangoes', icon: '●', kgPerCrate: 60, payPerKm: 38, fragility: 0.6, color: '#ff9f1c' },
  { id: 'machinery', name: 'Machinery', icon: '⚙', kgPerCrate: 90, payPerKm: 58, fragility: 0.1, color: '#8ecae6' },
];

// 36 sky-ports on a 7,200 x 5,200 metre chart. x east, y north, r = island radius.
// Type drives the landmark the renderer draws: harbour cranes, a volcano cone, a
// lighthouse, mesa cliffs, lagoon shallows, market awnings and more.
const PORT_ROWS = [
  ['Kite Home', 'harbour', -2600, -1500, 420, '#ffb703'],
  ['Brass Harbour', 'harbour', -1750, -900, 340, '#fb8500'],
  ['Mango Market', 'market', -950, -1450, 360, '#ff9f1c'],
  ['Lagoon Post', 'lagoon', -250, -950, 320, '#2ec4b6'],
  ['Cinder Peak', 'volcano', 650, -1350, 430, '#e63946'],
  ['Salt Mesa', 'mesa', 1550, -900, 380, '#e76f51'],
  ['Lantern Rock', 'lighthouse', 2450, -1400, 300, '#f4f1de'],
  ['Far Beacon', 'lighthouse', 3250, -750, 290, '#ffe66d'],
  ['Turtle Cove', 'lagoon', -3050, -350, 330, '#06d6a0'],
  ['Copper Quay', 'harbour', -2150, 150, 350, '#bc6c25'],
  ['Papaya Town', 'market', -1250, -350, 370, '#ef476f'],
  ['Driftwood Bay', 'lagoon', -350, 250, 340, '#118ab2'],
  ['Ember Isle', 'volcano', 550, -250, 400, '#d62828'],
  ['High Table', 'mesa', 1450, 350, 390, '#f4a261'],
  ['Gull Spire', 'lighthouse', 2350, -150, 300, '#caf0f8'],
  ['Anchor Flats', 'harbour', 3150, 450, 360, '#4361ee'],
  ['Rain Garden', 'market', -2850, 950, 350, '#80b918'],
  ['Mist Lagoon', 'lagoon', -1950, 1350, 330, '#48cae4'],
  ['Old Foundry', 'harbour', -1050, 850, 380, '#9d4edd'],
  ['Summit Post', 'mesa', -150, 1450, 400, '#e9c46a'],
  ['Ashen Crown', 'volcano', 750, 950, 420, '#6a040f'],
  ['Coral Market', 'market', 1650, 1550, 360, '#ff70a6'],
  ['Windmill Cay', 'mesa', 2550, 1050, 340, '#70d6ff'],
  ['North Light', 'lighthouse', 3350, 1650, 300, '#fff3b0'],
  ['Palm Post', 'lagoon', -2450, 2050, 320, '#52b788'],
  ['Ironwood Dock', 'harbour', -1550, 2450, 370, '#606c38'],
  ['Saffron Stalls', 'market', -650, 2050, 350, '#faa307'],
  ['Cloud Mesa', 'mesa', 250, 2550, 410, '#dee2e6'],
  ['Smoker Reef', 'volcano', 1150, 2150, 390, '#370617'],
  ['Jade Harbour', 'harbour', 2050, 2550, 360, '#40916c'],
  ['Pearl Lagoon', 'lagoon', 2950, 2250, 330, '#90e0ef'],
  ['Kettle Rock', 'mesa', -3350, 1550, 310, '#cb997e'],
  ['Fig Tree Port', 'market', -3350, -1250, 330, '#95d5b2'],
  ['Compass Cay', 'lighthouse', 350, 450, 310, '#ffd60a'],
  ['Ballast Bay', 'harbour', -1550, -2050, 380, '#3a86ff'],
  ['Featherweight', 'lagoon', 1250, -2050, 340, '#ffafcc'],
];

export const SKY_PORTS = PORT_ROWS.map((row, index) => ({
  id: index,
  name: row[0],
  type: row[1],
  x: row[2],
  y: row[3],
  radius: row[4],
  color: row[5],
  // A deterministic landmark seed so trees and houses never move between frames.
  seed: 1000 + index * 137,
}));

export const HOME_PORT = SKY_PORTS[0];

export function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// 24 named storm cells. They drift slowly on fixed headings, push the aircraft with
// wind, shake the roll, eat hull, and pay storm-pay on contracts routed through them.
const STORM_NAMES = [
  'Anvil', 'Banshee', 'Cyclops', 'Dervish', 'Eel', 'Furnace', 'Gorgon', 'Hammer',
  'Inkpot', 'Jackal', 'Kraken', 'Loom', 'Maelstrom', 'Needle', 'Ogre', 'Piston',
  'Quarrel', 'Riptide', 'Sirocco', 'Tempest', 'Umbra', 'Vortex', 'Wraith', 'Zephyr',
];

export function buildStormCells(seed) {
  const rng = makeRng(seed ^ 0x5eed);
  return STORM_NAMES.map((name, index) => ({
    id: index,
    name,
    x: -3200 + rng() * 6600,
    y: -2200 + rng() * 4800,
    radius: 250 + rng() * 230,
    driftHeading: rng() * Math.PI * 2,
    driftSpeed: 2.2 + rng() * 2.6,
    strength: 0.55 + rng() * 0.45,
    phase: rng() * Math.PI * 2,
  }));
}

// How much of a route segment passes inside storm cells: 0 calm, 1 fully stormbound.
// Sampled along the segment so storm-pay is earned by the real route, not a label.
export function stormExposureOnRoute(from, to, storms) {
  let hits = 0;
  const samples = 24;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const px = from.x + (to.x - from.x) * t;
    const py = from.y + (to.y - from.y) * t;
    for (const storm of storms) {
      if (Math.hypot(px - storm.x, py - storm.y) < storm.radius) { hits++; break; }
    }
  }
  return hits / (samples + 1);
}

// 144 contracts: every port offers one contract per cargo type. The destination is a
// deterministic hop whose length grows with cargo weight, so the four offers at any
// port are a real choice: near and light and safe, or far and heavy and rich.
export function buildContracts(seed, storms) {
  const rng = makeRng(seed ^ 0xc0ffee);
  const contracts = [];
  for (const origin of SKY_PORTS) {
    const byDistance = SKY_PORTS
      .filter((p) => p.id !== origin.id)
      .sort((a, b) => distanceBetween(origin, a) - distanceBetween(origin, b));
    CARGO_TYPES.forEach((cargo, cargoIndex) => {
      // Medicine hops short, machinery hauls long: pick from widening distance bands.
      const bandStart = [0, 3, 7, 12][cargoIndex];
      const band = byDistance.slice(bandStart, bandStart + 6);
      const destination = band[Math.floor(rng() * band.length)];
      const distanceM = distanceBetween(origin, destination);
      const crates = 2 + Math.floor(rng() * 5); // 2..6 crates under the belly
      const cargoKg = crates * cargo.kgPerCrate;
      const exposure = stormExposureOnRoute(origin, destination, storms);
      const basePay = Math.round((distanceM / 1000) * cargo.payPerKm * crates * 0.62);
      const stormBonus = exposure < 0.12 ? 0 : Math.round(basePay * exposure * 0.85);
      contracts.push({
        id: contracts.length,
        originId: origin.id,
        destinationId: destination.id,
        cargoId: cargo.id,
        crates,
        cargoKg,
        distanceM: Math.round(distanceM),
        basePay,
        stormBonus,
        stormExposure: Math.round(exposure * 100) / 100,
        pay: basePay + stormBonus,
      });
    });
  }
  return contracts;
}

export function cargoTypeById(id) {
  return CARGO_TYPES.find((c) => c.id === id) || CARGO_TYPES[1];
}

// 12 hangar upgrades, each wired to a real number in the engine (see modifiersFor).
export const UPGRADES = [
  { id: 'engine', name: 'Bigger Engine', cost: 420, blurb: '+18% climb and top speed when heavy' },
  { id: 'wing', name: 'Long Wing', cost: 380, blurb: 'Stall speed 7 kt lower at every weight' },
  { id: 'tank', name: 'Drop Tank', cost: 300, blurb: '+70 kg fuel, longer sorties' },
  { id: 'hull', name: 'Riveted Hull', cost: 340, blurb: '+45 hull against storms and hard drops' },
  { id: 'chute', name: 'Parachute Brake', cost: 260, blurb: 'Crates drift half as far in wind' },
  { id: 'compass', name: 'Storm Compass', cost: 240, blurb: 'Nearest storm arrow, name and range on HUD' },
  { id: 'winch', name: 'Fast Winch', cost: 220, blurb: 'Pickup ring grabs from 40 m higher' },
  { id: 'ballast', name: 'Trim Ballast', cost: 280, blurb: 'Balloon-up after a drop is 40% gentler' },
  { id: 'prop', name: 'Feather Prop', cost: 320, blurb: 'Throttle answers twice as fast' },
  { id: 'lights', name: 'Ring Lights', cost: 180, blurb: 'Ring label readable from 2.6 km, brighter ring' },
  { id: 'radio', name: 'Port Radio', cost: 200, blurb: 'Offers show exact pay, storm-pay and range' },
  { id: 'seat', name: 'Springs Seat', cost: 160, blurb: 'Hard landings cost half the hull' },
];

export const WORLD = {
  widthM: 7600,
  heightM: 5600,
  seaLevelM: 0,
  maxAltitudeM: 620,
};
