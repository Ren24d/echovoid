// The simulation. Pure function of (seed, input log): no DOM, no Math.random,
// no wall clock. The game clock is ticks; every timer counts down per step.
import { BEACON, BEACON_PAY, FIELD, HAZARD, HAZARD_ZONES, MAP, PING, PLANETS, RESOURCES, SCORE, SHIP, SITES, STEP, UPGRADES } from './config.js';
import { fork, int, range } from './rng.js';
import { thrustVector } from './input.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'playing';
export const SCREEN_UPGRADE = 'upgrade';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_LOSE = 'lose';

export const EVENT_PING = 1;
export const EVENT_REVEAL = 2;
export const EVENT_MAPPED = 4;
export const EVENT_SITE = 8;
export const EVENT_HIT = 16;
export const EVENT_FLARE_WARN = 32;
export const EVENT_FLARE_HIT = 64;
export const EVENT_LOW_FUEL = 128;
export const EVENT_WIN = 256;
export const EVENT_LOSE = 512;
export const EVENT_UPGRADE = 1024;
export const EVENT_BEACON_PAY = 2048;

const RESOURCE_LABEL = { fuel: 'Fuel', helium: 'Helium-3', ice: 'Water Ice', relic: 'Relic Shard' };

function clock(tick) {
  const s = Math.floor(tick / 60);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function addLog(world, text) {
  world.log.push({ tick: world.tick, text: `${clock(world.tick)} ${text}` });
  if (world.log.length > 40) world.log.shift();
}

export function createWorld(seed) {
  const planetsRng = fork(seed, 'planets');
  const sitesRng = fork(seed, 'sites');
  const hazardRng = fork(seed, 'hazards');
  const world = {
    seed,
    tick: 0,
    screen: SCREEN_TITLE,
    ship: { x: BEACON.x, y: BEACON.y, vx: 0, vy: 0, angle: 0 },
    fuel: RESOURCES.startFuel,
    hull: RESOURCES.startHull,
    maxFuel: RESOURCES.maxFuel,
    maxHull: RESOURCES.maxHull,
    helium: 0, ice: 0, relic: 0,
    fragments: 0,
    pingRadius: PING.radius,
    pingCost: PING.cost,
    thrustCostMul: 1,
    mapTimeMul: 1,
    harvestMul: 1,
    revealMul: 1,
    hazardMul: 1,
    planets: PLANETS.map((p) => ({
      ...p,
      x: p.x + range(planetsRng, -14, 14),
      y: p.y + range(planetsRng, -10, 10),
      radius: 15 + int(planetsRng, 9),
      revealed: false,
      everRevealed: false,
      revealUntil: 0,
      mapped: false,
      paid: false,
      mapProgress: 0,
    })),
    sites: SITES.map((s) => ({
      ...s,
      revealed: false,
      everRevealed: false,
      revealUntil: 0,
      discovered: false,
    })),
    rings: [],
    log: [],
    events: [],
    upgradesOwned: [],
    upgradeChoices: [],
    mapping: null,
    invulnerableUntil: 0,
    flareHitCycle: -1,
    flareWarnedCycle: -1,
    lowFuelWarned: false,
    hazardLogged: {},
    loseReason: null,
    winSeconds: 0,
    discoveries: 0,
    filed: 0,
    beaconPay: 0,
    lastPortReport: null,
    lastMapped: null,
    beltRocks: [],
    upgradeRng: fork(seed, 'upgrades'),
    inStorm: false,
  };
  for (let i = 0; i < 12; i += 1) {
    world.beltRocks.push({
      angle: hazardRng() * Math.PI * 2,
      orbit: 10 + hazardRng() * (HAZARD_ZONES.belt.r - 16),
      speed: 0.0016 + hazardRng() * 0.0022,
      size: 4 + hazardRng() * 7,
    });
  }
  return world;
}

export function resetWorld(world) {
  const fresh = createWorld(world.seed);
  const keys = Object.keys(fresh);
  for (let i = 0; i < keys.length; i += 1) world[keys[i]] = fresh[keys[i]];
  world.screen = SCREEN_TITLE;
}

export function computeScore(world) {
  const sites = world.sites.filter((s) => s.discovered).length;
  const timeBonus = world.screen === SCREEN_WIN
    ? Math.max(0, SCORE.timeBonusWindowSec - Math.floor(world.winSeconds)) * SCORE.timeBonusPerSec
    : 0;
  return world.fragments * SCORE.perPlanet
    + sites * SCORE.perSite
    + Math.floor(world.fuel) * SCORE.perFuel
    + world.helium * SCORE.perHelium
    + world.ice * SCORE.perIce
    + world.relic * SCORE.perRelic
    + world.beaconPay
    + timeBonus;
}

function harvest(world, resource, amount) {
  const gained = Math.round(amount * world.harvestMul);
  if (resource === 'fuel') world.fuel = Math.min(world.maxFuel, world.fuel + gained);
  else if (resource === 'helium') world.helium += gained;
  else if (resource === 'ice') world.ice += gained;
  else if (resource === 'relic') world.relic += gained;
  return gained;
}

function damage(world, amount, cause) {
  if (world.tick < world.invulnerableUntil) return false;
  const taken = Math.max(1, Math.round(amount * world.hazardMul));
  world.hull -= taken;
  world.invulnerableUntil = world.tick + Math.round(HAZARD.invulnerableSeconds * 60);
  world.events.push({ type: EVENT_HIT, cause, amount: taken });
  addLog(world, `Hull hit: ${cause}, -${taken} hull.`);
  if (world.hull <= 0) {
    world.hull = 0;
    endGame(world, SCREEN_LOSE, 'hull');
  }
  return true;
}

function endGame(world, screen, reason) {
  world.screen = screen;
  if (screen === SCREEN_WIN) {
    world.winSeconds = world.tick / 60;
    world.events.push({ type: EVENT_WIN });
    addLog(world, 'CHART COMPLETE. All 7 Silent Worlds mapped.');
  } else {
    world.loseReason = reason;
    world.events.push({ type: EVENT_LOSE, reason });
    addLog(world, reason === 'fuel' ? 'Signal lost. The void keeps your chart.' : 'Hull breached. The void keeps your chart.');
  }
}

function offerUpgrade(world) {
  const pool = UPGRADES.filter((u) => !world.upgradesOwned.includes(u.id));
  const choices = [];
  const copy = pool.slice();
  while (choices.length < 3 && copy.length > 0) {
    const i = int(world.upgradeRng, copy.length);
    choices.push(copy.splice(i, 1)[0]);
  }
  world.upgradeChoices = choices;
  world.screen = SCREEN_UPGRADE;
  world.events.push({ type: EVENT_UPGRADE });
}

function mapPlanet(world, planet) {
  planet.mapped = true;
  planet.mapProgress = 0;
  planet.mappedTick = world.tick;
  world.fragments += 1;
  world.discoveries += 1;
  const gained = harvest(world, planet.resource, planet.amount);
  world.lastMapped = { name: planet.name, resource: planet.resource, gained };
  addLog(world, `Mapped ${planet.name}, ${planet.type} world, +${gained} ${RESOURCE_LABEL[planet.resource]}.`);
  addLog(world, planet.anomaly);
  world.events.push({ type: EVENT_MAPPED, planet: planet.name });
  if (world.fragments === PLANETS.length) {
    addLog(world, 'All 7 worlds charted. Return to Beacon.');
  }
  offerUpgrade(world);
}

// Chart decay (v3, the one consequence): a chart filed late is worth
// less. A chart pays 100 score when filed the moment it is mapped, then
// loses 3 per second it is carried unfiled, down to a floor of 20. Fuel
// pay never decays; only the score does. The filing decision stops being
// neutral: banking all seven and filing at the end now costs real
// score, while flying home early banks the full value. Deterministic:
// the value reads mappedTick and the game tick, never the clock.
export const CHART_DECAY_PER_SEC = 3;
export const CHART_VALUE_FLOOR = 20;

export function chartValue(world, planet) {
  if (!planet.mapped || planet.paid) return 0;
  const ageSec = Math.floor((world.tick - planet.mappedTick) / 60);
  return Math.max(CHART_VALUE_FLOOR, BEACON_PAY.scorePerChart - CHART_DECAY_PER_SEC * ageSec);
}

export function unfiledValue(world) {
  let total = 0;
  for (let i = 0; i < world.planets.length; i += 1) total += chartValue(world, world.planets[i]);
  return total;
}
function fileCharts(world) {
  const unpaid = world.planets.filter((p) => p.mapped && !p.paid);
  if (unpaid.length === 0) return;
  if (Math.hypot(world.ship.x - BEACON.x, world.ship.y - BEACON.y) >= MAP.beaconRadius) return;
  let fuelGained = 0;
  let scoreGained = 0;
  for (let i = 0; i < unpaid.length; i += 1) {
    const value = chartValue(world, unpaid[i]);
    unpaid[i].paid = true;
    const before = world.fuel;
    world.fuel = Math.min(world.maxFuel, world.fuel + BEACON_PAY.fuelPerChart);
    fuelGained += world.fuel - before;
    world.beaconPay += value;
    scoreGained += value;
    world.filed += 1;
  }
  const n = unpaid.length;
  addLog(world, `Port Report: ${n} chart${n === 1 ? '' : 's'} filed, +${Math.round(fuelGained)} fuel, +${scoreGained} score.`);
  world.events.push({ type: EVENT_BEACON_PAY, count: n, fuel: Math.round(fuelGained), score: scoreGained });
  world.lastPortReport = { count: n, fuel: Math.round(fuelGained), score: scoreGained };
  // Beacon re-locks the echo: every world the echo has ever found, still
  // unmapped, shows again with a fresh reveal. A returner pays a ping
  // once per world instead of once per leg: the reveal that died on the
  // detour home is back when the ship flies out again, so the last world
  // never strands the ship with fuel below one ping. Only a filer ever
  // gets this: a straight-line run files at the end, when no unmapped
  // world is left, and a run that never files gets nothing. Deterministic:
  // everRevealed and the tick are sim state, no clock, no random.
  const revealFor = Math.round(PING.revealSeconds * 60 * world.revealMul);
  let relocked = 0;
  for (let i = 0; i < world.planets.length; i += 1) {
    const p = world.planets[i];
    if (!p.mapped && p.everRevealed) {
      p.revealed = true;
      p.revealUntil = world.tick + revealFor;
      relocked += 1;
    }
  }
  for (let i = 0; i < world.sites.length; i += 1) {
    const s = world.sites[i];
    if (!s.discovered && s.everRevealed) {
      s.revealed = true;
      s.revealUntil = world.tick + revealFor;
    }
  }
  if (relocked > 0) addLog(world, `Beacon re-locked the echo on ${relocked} world${relocked === 1 ? '' : 's'}.`);
}

function sendPing(world) {
  if (world.fuel < world.pingCost) {
    addLog(world, 'Not enough fuel to ping.');
    return;
  }
  world.fuel -= world.pingCost;
  world.rings.push({ x: world.ship.x, y: world.ship.y, age: 0 });
  // A ping inside the dust storm no longer dies for nothing (v4): the
  // storm tears the echo, but the nearest world still answers, briefly.
  // Full price, one world only, half the reveal window, sites stay blind:
  // the storm is still a hazard that taxes a ping, it just cannot strand
  // a ship that paid 9 fuel and got silence back. Deterministic: nearest
  // by distance, no random, no clock. With no unmapped world in range the
  // old swallow stands.
  if (world.inStorm) {
    let nearest = null;
    let nearestD = Infinity;
    for (let i = 0; i < world.planets.length; i += 1) {
      const p = world.planets[i];
      if (p.mapped) continue;
      const d = Math.hypot(p.x - world.ship.x, p.y - world.ship.y);
      if (d <= world.pingRadius && d < nearestD) { nearestD = d; nearest = p; }
    }
    if (nearest) {
      const revealFor = Math.round(PING.revealSeconds * 60 * world.revealMul / 2);
      nearest.revealed = true;
      nearest.revealUntil = world.tick + revealFor;
      if (!nearest.everRevealed) {
        nearest.everRevealed = true;
        addLog(world, `Echo returned: ${nearest.name}, ${nearest.type} world.`);
        world.events.push({ type: EVENT_REVEAL, name: nearest.name });
      }
      addLog(world, `Dust storm tears the echo. Only ${nearest.name} returns.`);
      world.events.push({ type: EVENT_PING, found: 1, names: [nearest.name] });
      return;
    }
    world.events.push({ type: EVENT_PING, found: 0, names: [] });
    addLog(world, 'Dust storm swallows the echo. Nothing returns.');
    return;
  }
  let found = 0;
  const foundNames = [];
  const revealFor = Math.round(PING.revealSeconds * 60 * world.revealMul);
  for (let i = 0; i < world.planets.length; i += 1) {
    const p = world.planets[i];
    const d = Math.hypot(p.x - world.ship.x, p.y - world.ship.y);
    if (d <= world.pingRadius && !p.mapped) {
      p.revealed = true;
      p.revealUntil = world.tick + revealFor;
      if (!p.everRevealed) {
        p.everRevealed = true;
        found += 1;
        foundNames.push(p.name);
        addLog(world, `Echo returned: ${p.name}, ${p.type} world.`);
        world.events.push({ type: EVENT_REVEAL, name: p.name });
      }
    }
  }
  for (let i = 0; i < world.sites.length; i += 1) {
    const s = world.sites[i];
    const d = Math.hypot(s.x - world.ship.x, s.y - world.ship.y);
    if (d <= world.pingRadius && !s.discovered) {
      s.revealed = true;
      s.revealUntil = world.tick + revealFor;
    }
  }
  if (found === 0) addLog(world, 'Echo returned: only dark.');
  world.events.push({ type: EVENT_PING, found, names: foundNames });
}

function stepHazards(world) {
  const ship = world.ship;
  const belt = HAZARD_ZONES.belt;
  const beltDist = Math.hypot(ship.x - belt.x, ship.y - belt.y);
  if (beltDist < belt.r + 12) {
    for (let i = 0; i < world.beltRocks.length; i += 1) {
      const rock = world.beltRocks[i];
      const a = rock.angle + world.tick * rock.speed;
      const rx = belt.x + Math.cos(a) * rock.orbit;
      const ry = belt.y + Math.sin(a) * rock.orbit * 0.72;
      if (Math.hypot(ship.x - rx, ship.y - ry) < rock.size + SHIP.radius) {
        if (damage(world, HAZARD.asteroidDamage, 'asteroid belt')) {
          ship.vx += (ship.x - rx) * 2.2;
          ship.vy += (ship.y - ry) * 2.2;
        }
        break;
      }
    }
    if (!world.hazardLogged.belt) {
      world.hazardLogged.belt = true;
      world.discoveries += 1;
      addLog(world, 'Entered the asteroid belt. Rock and silence.');
    }
  }
  const well = HAZARD_ZONES.well;
  const wellDist = Math.hypot(ship.x - well.x, ship.y - well.y);
  if (wellDist < well.r && wellDist > 4) {
    const pull = well.pull * (1 - wellDist / well.r);
    ship.vx += ((well.x - ship.x) / wellDist) * pull * STEP;
    ship.vy += ((well.y - ship.y) / wellDist) * pull * STEP;
    if (!world.hazardLogged.well) {
      world.hazardLogged.well = true;
      world.discoveries += 1;
      addLog(world, 'Gravity well caught the ship. Thrust clear.');
    }
  }
  const storm = HAZARD_ZONES.storm;
  world.inStorm = Math.hypot(ship.x - storm.x, ship.y - storm.y) < storm.r;
  if (world.inStorm && !world.hazardLogged.storm) {
    world.hazardLogged.storm = true;
    world.discoveries += 1;
    addLog(world, 'Dust storm. The echo dies here.');
  }
  const cycle = world.tick % Math.round(HAZARD.flareCycleSeconds * 60);
  const warnAt = Math.round(HAZARD.flareCycleSeconds * 60) - Math.round(HAZARD.flareWarnSeconds * 60);
  const activeTicks = Math.round(HAZARD.flareActiveSeconds * 60);
  if (cycle >= warnAt && world.flareWarnedCycle !== world.tick - cycle) {
    world.flareWarnedCycle = world.tick - cycle;
    world.events.push({ type: EVENT_FLARE_WARN });
    addLog(world, 'Solar flare warning. Clear the marked sector.');
  }
  if (cycle < activeTicks) {
    const cycleId = world.tick - cycle;
    if (ship.x > HAZARD_ZONES.flare.x0 && ship.x < HAZARD_ZONES.flare.x1 && world.flareHitCycle !== cycleId) {
      world.flareHitCycle = cycleId;
      damage(world, HAZARD.flareDamage, 'solar flare');
    }
    if (!world.hazardLogged.flare) {
      world.hazardLogged.flare = true;
      world.discoveries += 1;
      addLog(world, 'Solar flare swept the sector. The hull remembers it.');
    }
  }
  const cometX = ((world.tick * 1.1) % 1500) - 110;
  const cometY = 240 + 110 * Math.sin(world.tick * 0.004);
  if (Math.hypot(ship.x - cometX, ship.y - cometY) < 24 + SHIP.radius) {
    if (damage(world, HAZARD.cometDamage, 'rogue comet')) {
      ship.vx += (ship.x - cometX) * 1.6;
      ship.vy += (ship.y - cometY) * 1.6;
    }
  }
  if (Math.abs(ship.x - cometX) < 60 && Math.abs(ship.y - cometY) < 60 && !world.hazardLogged.comet) {
    world.hazardLogged.comet = true;
    world.discoveries += 1;
    addLog(world, 'Rogue comet crossed the chart. It does not slow down.');
  }
}

function stepPlaying(world, input) {
  const ship = world.ship;
  const thrust = thrustVector(input);
  if (thrust) {
    ship.vx += thrust.x * SHIP.accel * STEP;
    ship.vy += thrust.y * SHIP.accel * STEP;
    world.fuel -= SHIP.thrustFuelPerSec * STEP * world.thrustCostMul;
  }
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.vx *= SHIP.damping;
  ship.vy *= SHIP.damping;
  ship.x += ship.vx * STEP;
  ship.y += ship.vy * STEP;
  if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > FIELD.width - SHIP.radius) { ship.x = FIELD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > FIELD.height - SHIP.radius) { ship.y = FIELD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.4; }
  if (speed > 8) ship.angle = Math.atan2(ship.vy, ship.vx);

  for (let i = world.rings.length - 1; i >= 0; i -= 1) {
    world.rings[i].age += 1;
    if (world.rings[i].age > 90) world.rings.splice(i, 1);
  }
  for (let i = 0; i < world.planets.length; i += 1) {
    const p = world.planets[i];
    if (p.revealed && !p.mapped && world.tick > p.revealUntil) p.revealed = false;
  }
  for (let i = 0; i < world.sites.length; i += 1) {
    const s = world.sites[i];
    if (s.revealed && !s.discovered && world.tick > s.revealUntil) s.revealed = false;
  }

  if (input.ping || input.pointerPing) sendPing(world);

  stepHazards(world);
  if (world.screen !== SCREEN_PLAY) return;

  for (let i = 0; i < world.sites.length; i += 1) {
    const s = world.sites[i];
    if (!s.discovered && Math.hypot(ship.x - s.x, ship.y - s.y) < MAP.siteRadius) {
      s.discovered = true;
      s.revealed = true;
      world.discoveries += 1;
      const gained = harvest(world, s.resource, s.amount);
      addLog(world, `Found ${s.name}, +${gained} ${RESOURCE_LABEL[s.resource]}.`);
      world.events.push({ type: EVENT_SITE, name: s.name });
    }
  }

  let near = null;
  for (let i = 0; i < world.planets.length; i += 1) {
    const p = world.planets[i];
    if (p.mapped || !p.revealed) continue;
    if (Math.hypot(ship.x - p.x, ship.y - p.y) < MAP.orbitRadius) { near = p; break; }
  }
  if (near) {
    world.mapping = near.name;
    near.mapProgress += STEP / (MAP.mapSeconds * world.mapTimeMul);
    if (near.mapProgress >= 1) {
      world.mapping = null;
      mapPlanet(world, near);
      return;
    }
  } else {
    world.mapping = null;
    for (let i = 0; i < world.planets.length; i += 1) {
      if (!world.planets[i].mapped) world.planets[i].mapProgress = 0;
    }
  }

  fileCharts(world);
  if (world.fragments === PLANETS.length
    && Math.hypot(ship.x - BEACON.x, ship.y - BEACON.y) < MAP.beaconRadius
    && world.fuel >= 1) {
    endGame(world, SCREEN_WIN, null);
    return;
  }

  if (world.fuel <= 0) {
    world.fuel = 0;
    endGame(world, SCREEN_LOSE, 'fuel');
    return;
  }
  if (!world.lowFuelWarned && world.fuel < 20) {
    world.lowFuelWarned = true;
    world.events.push({ type: EVENT_LOW_FUEL });
    addLog(world, 'Fuel low. Find a forge world or fly home.');
  }
}

// One fixed step. Returns the events fired this step; main.js consumes them
// for sound, particles and shake, which never feed back into the sim.
// The world clock is frozen while paused: tick, flare cycle, comet and
// every hazard timer all derive from it, so none of them advance.
export function stepWorld(world, input) {
  world.events = [];
  if (world.screen === SCREEN_PAUSED) {
    if (input.pause || input.confirm) world.screen = SCREEN_PLAY;
    return world.events;
  }
  world.tick += 1;
  if (world.screen === SCREEN_TITLE) {
    if (input.confirm || input.pointerDown) {
      world.screen = SCREEN_PLAY;
      addLog(world, 'Expedition launched. Send a ping to reveal the dark.');
    }
    return world.events;
  }
  if (world.screen === SCREEN_UPGRADE) {
    let pick = input.choice;
    if (input.pointerDown) pick = upgradeAtPoint(world, input.pointerX, input.pointerY);
    if (pick >= 0 && pick < world.upgradeChoices.length) {
      const chosen = world.upgradeChoices[pick];
      chosen.apply(world);
      world.upgradesOwned.push(chosen.id);
      addLog(world, `Upgrade fitted: ${chosen.name}.`);
      world.upgradeChoices = [];
      world.screen = SCREEN_PLAY;
    }
    return world.events;
  }
  if (world.screen === SCREEN_WIN || world.screen === SCREEN_LOSE) {
    if (input.restart) {
      const seed = world.seed;
      resetWorld(world);
      world.seed = seed;
      world.screen = SCREEN_PLAY;
      addLog(world, 'Expedition launched. Send a ping to reveal the dark.');
    }
    return world.events;
  }
  if (input.pause) {
    world.screen = SCREEN_PAUSED;
    return world.events;
  }
  stepPlaying(world, input);
  return world.events;
}

// Which upgrade card, if any, the pointer sits on. Cards are laid out by
// render.js; this mirrors that layout so a click picks what the player sees.
export function upgradeAtPoint(world, x, y) {
  if (world.screen !== SCREEN_UPGRADE) return -1;
  const cards = upgradeCardRects(world.upgradeChoices.length);
  for (let i = 0; i < cards.length; i += 1) {
    const r = cards[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

// Cards sit in the bottom third (y 300), so the map above them stays open:
// the staged discovery shot maps KESTREL'S REST in the north of the map,
// and no revealed planet ever sits behind a card.
export function upgradeCardRects(count) {
  const widths = [300, 250, 250];
  const gap = 24;
  const total = widths.slice(0, count).reduce((a, b) => a + b, 0) + gap * (count - 1);
  let x = (FIELD.width - total) / 2;
  const rects = [];
  for (let i = 0; i < count; i += 1) {
    const h = i === 0 ? 150 : 140;
    rects.push({ x, y: 300, w: widths[i], h });
    x += widths[i] + gap;
  }
  return rects;
}

export function cometPosition(tick) {
  return { x: ((tick * 1.1) % 1500) - 110, y: 240 + 110 * Math.sin(tick * 0.004) };
}

export function flareState(tick) {
  const cycleLen = Math.round(HAZARD.flareCycleSeconds * 60);
  const cycle = tick % cycleLen;
  const warnAt = cycleLen - Math.round(HAZARD.flareWarnSeconds * 60);
  if (cycle >= warnAt) return 'warn';
  if (cycle < Math.round(HAZARD.flareActiveSeconds * 60)) return 'active';
  return 'idle';
}
