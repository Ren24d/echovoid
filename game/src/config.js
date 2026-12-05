// Every tuning number in one place. The playfield is a fixed 1280x480
// logical area, the same size as the screenshots, so no rule below depends
// on the window size.
export const FIELD = { width: 1280, height: 480 };

export const STEP = 1 / 60;

export const SHIP = {
  radius: 10,
  accel: 320,
  maxSpeed: 210,
  damping: 0.985,
  thrustFuelPerSec: 3.0,
  turnRate: 0,
};

export const PING = {
  cost: 9,
  radius: 420,
  radiusUpgraded: 630,
  revealSeconds: 12,
  ringSpeed: 520,
};

export const MAP = {
  orbitRadius: 52,
  mapSeconds: 2.0,
  siteRadius: 56,
  beaconRadius: 42,
};

export const RESOURCES = {
  startFuel: 60,
  startHull: 100,
  maxFuel: 100,
  maxHull: 100,
};

export const HAZARD = {
  asteroidDamage: 12,
  flareDamage: 10,
  cometDamage: 15,
  invulnerableSeconds: 1.0,
  flareCycleSeconds: 60,
  flareWarnSeconds: 3,
  flareActiveSeconds: 6,
};

export const SCORE = {
  perPlanet: 1000,
  perSite: 150,
  perFuel: 5,
  perHelium: 3,
  perIce: 3,
  perRelic: 15,
  timeBonusPerSec: 5,
  timeBonusWindowSec: 300,
};

// Port Report: each charted world pays out when the player files it at the
// Beacon. Returning home is the economy now, not just the win condition.
// v3: 8 fuel per chart. The v2 pay of 2 left a mid-run returner starved:
// the detours home cost about 20 fuel in extra thrust, the 14 fuel from
// seven filings never covered it, and QA v2 measured mid-run 0/4 wins
// (one run stalled on the last world with 6.9 fuel, less than a 9-fuel
// ping). Pay 6 flipped the Node harness to 2/2 mid-run wins but still
// measured 0/2 in the browser harness, where the driver pings and
// thrusts less efficiently; 8 is the top of the QA-suggested 6-8 range
// and is what the browser matrix needed. Eight per chart pays 56 for
// the set, so the returner arrives at the last world with fuel to ping
// and fly home; the straight-line run gets the same 56 only at the
// final filing, when the run is already won, and sloppy runs still die
// before filing anything. Tuned against the fuel harness in Dec 2026
// (see DESIGN.md).
export const BEACON_PAY = {
  fuelPerChart: 8,
  scorePerChart: 100,
};

// The seven Silent Worlds. Position is the authored anchor; the seeded
// jitter in world.js only nudges it, so the layout reads the same every run.
export const PLANETS = [
  { name: "KESTREL'S REST", type: 'garden', look: 'earth', resource: 'ice', amount: 12, x: 300, y: 118, anomaly: 'A garden under glass, still growing in the dark.' },
  { name: 'VIREO', type: 'garden', look: 'venus', resource: 'ice', amount: 10, x: 520, y: 336, anomaly: 'Vines of frozen light climb its night side.' },
  { name: 'THRENODY', type: 'forge', look: 'jupiter', resource: 'fuel', amount: 6, x: 720, y: 132, anomaly: 'Its furnaces burn with no one left to tend them.' },
  { name: 'EMBERFALL', type: 'forge', look: 'mars', resource: 'fuel', amount: 5, x: 906, y: 302, anomaly: 'Embers fall upward here, against the pull.' },
  { name: 'SALTGLASS', type: 'relic', look: 'mercury', resource: 'relic', amount: 8, x: 1080, y: 128, anomaly: 'Salt flats that remember every ship that landed.' },
  { name: 'NINTH LANTERN', type: 'ice', look: 'neptune', resource: 'helium', amount: 12, x: 1150, y: 362, anomaly: 'A lantern no one lit, burning cold and steady.' },
  { name: 'THE HOLLOW', type: 'relic', look: 'saturn', resource: 'relic', amount: 10, x: 640, y: 208, anomaly: 'Hollow all the way down, and something hums inside.' },
];

// Twelve sites. The first two sit on the direct line from the Beacon to
// SALTGLASS, so the discovery screenshot earns its three log entries.
export const SITES = [
  { name: 'Pale Buoy', x: 480, y: 198, resource: 'helium', amount: 2 },
  { name: 'Drift Chapel', x: 822, y: 172, resource: 'ice', amount: 2 },
  { name: 'Derelict Relay', x: 210, y: 300, resource: 'relic', amount: 2 },
  { name: 'Frozen Choir', x: 380, y: 60, resource: 'ice', amount: 2 },
  { name: 'Old Mine', x: 620, y: 400, resource: 'helium', amount: 2 },
  { name: 'Signal Grave', x: 780, y: 220, resource: 'relic', amount: 2 },
  { name: 'Cracked Moon', x: 1000, y: 210, resource: 'ice', amount: 2 },
  { name: 'Silent Array', x: 180, y: 120, resource: 'helium', amount: 2 },
  { name: 'Glass Wreck', x: 1050, y: 420, resource: 'relic', amount: 2 },
  { name: 'Hollow Beacon', x: 420, y: 250, resource: 'fuel', amount: 2 },
  { name: 'Tide Stone', x: 880, y: 60, resource: 'ice', amount: 2 },
  { name: 'Last Lantern', x: 1220, y: 240, resource: 'helium', amount: 2 },
];

export const BEACON = { x: 80, y: 240 };

// Nine upgrades. One of three is offered each time a planet is mapped.
export const UPGRADES = [
  { id: 'long-echo', name: 'Long Echo', desc: 'Ping radius +50%. See farther before you fly.', apply: (s) => { s.pingRadius = PING.radiusUpgraded; } },
  { id: 'efficient-thrusters', name: 'Efficient Thrusters', desc: 'Thrust burns 30% less fuel.', apply: (s) => { s.thrustCostMul = 0.7; } },
  { id: 'big-tank', name: 'Big Tank', desc: 'Max fuel +15, and fill 15 now.', apply: (s) => { s.maxFuel += 15; s.fuel = Math.min(s.maxFuel, s.fuel + 15); } },
  { id: 'hull-plating', name: 'Hull Plating', desc: 'Max hull +25, and repair 25 now.', apply: (s) => { s.maxHull += 25; s.hull = Math.min(s.maxHull, s.hull + 25); } },
  { id: 'quick-scanner', name: 'Quick Scanner', desc: 'Mapping a planet takes 40% less time.', apply: (s) => { s.mapTimeMul = 0.6; } },
  { id: 'echo-saver', name: 'Echo Saver', desc: 'Each ping costs 1 less fuel, down to 2.', apply: (s) => { s.pingCost = Math.max(2, s.pingCost - 1); } },
  { id: 'rich-harvest', name: 'Rich Harvest', desc: 'Every harvest yields 50% more.', apply: (s) => { s.harvestMul = 1.5; } },
  { id: 'beacon-sense', name: 'Beacon Sense', desc: 'Ping reveals last twice as long.', apply: (s) => { s.revealMul = 2; } },
  { id: 'comet-shield', name: 'Comet Shield', desc: 'All hazard damage cut in half.', apply: (s) => { s.hazardMul = 0.5; } },
];

export const HAZARD_ZONES = {
  belt: { x: 985, y: 195, r: 78 },
  well: { x: 420, y: 205, r: 92, pull: 46 },
  storm: { x: 822, y: 382, r: 88 },
  flare: { x0: 540, x1: 700 },
};
