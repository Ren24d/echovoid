// The screenshot scenes behind ?shot=title|ping|discovery|win&seed=1. Each
// one plays the real rules forward from a fresh world for a fixed number of
// steps, steered by a simple autopilot, so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { BEACON, HAZARD_ZONES, STEP } from './config.js';
import { createInput } from './input.js';
import { SCREEN_PLAY, SCREEN_UPGRADE, SCREEN_WIN, stepWorld } from './world.js';
const TITLE_SECONDS = 5;
const LIMIT_SECONDS = 600;

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Steer the ship toward a point with an arrive behavior: full speed far
// away, gentle braking close in, full stop on arrival.
function steer(input, world, target) {
  const ship = world.ship;
  const d = dist(ship, target);
  const speed = Math.min(150, Math.max(0, d * 0.9));
  const dx = d > 1 ? (target.x - ship.x) / d : 0;
  const dy = d > 1 ? (target.y - ship.y) / d : 0;
  const tx = dx * speed - ship.vx;
  const ty = dy * speed - ship.vy;
  if (tx < -8) input.left = true;
  if (tx > 8) input.right = true;
  if (ty < -8) input.up = true;
  if (ty > 8) input.down = true;
}

// The autopilot: pick the nearest unmapped planet (a forge world first when
// fuel runs low), ping when it is in range but unseen, brake to map it,
// pick the first upgrade card, then fly home to the Beacon. It never files
// charts mid-run: a detour home costs thrust and lets the current reveal
// expire, which wastes a ping, so the autopilot banks every chart and
// files all seven on the final return. A human player may still choose a
// mid-run return whenever the Beacon is close or the tank is desperate;
// the mechanic is in the game, the autopilot just stages the safe line.
export function autopilot(world, forcedName) {
  const input = createInput();
  if (world.screen === SCREEN_UPGRADE) {
    input.choice = 0;
    return input;
  }
  if (world.screen !== SCREEN_PLAY) return input;
  const ship = world.ship;
  let target = null;
  if (world.fragments === 7) {
    target = BEACON;
  } else if (forcedName) {
    target = world.planets.find((p) => p.name === forcedName) || null;
  } else {
    let bestD = Infinity;
    for (let i = 0; i < world.planets.length; i += 1) {
      const p = world.planets[i];
      if (p.mapped) continue;
      let d = dist(ship, p);
      if (world.fuel < 30 && p.resource === 'fuel') d *= 0.5;
      if (d < bestD) { bestD = d; target = p; }
    }
  }
  if (!target) return input;
  // Skirt the asteroid belt instead of pushing straight through it: when
  // the belt lies between the ship and its target, aim at a waypoint on
  // the near side of a circle around the belt, tangent toward the target.
  // A radial push-away oscillates at the boundary and burns fuel forever.
  const belt = HAZARD_ZONES.belt;
  const toTarget = { x: target.x - ship.x, y: target.y - ship.y };
  const toBelt = { x: belt.x - ship.x, y: belt.y - ship.y };
  const dBelt = Math.hypot(toBelt.x, toBelt.y);
  const beltAhead = dBelt > 1 && (toBelt.x * toTarget.x + toBelt.y * toTarget.y) > 0;
  if (dBelt < belt.r + 60 && beltAhead) {
    let tx = -toBelt.y / dBelt;
    let ty = toBelt.x / dBelt;
    if (tx * toTarget.x + ty * toTarget.y < 0) { tx = -tx; ty = -ty; }
    const waypoint = { x: belt.x + tx * (belt.r + 45), y: belt.y + ty * (belt.r + 45) };
    steer(input, world, waypoint);
    return input;
  }
  if (target.name && !target.revealed && !target.mapped
    && dist(ship, target) <= world.pingRadius - 20 && world.fuel > world.pingCost + 8) {
    input.ping = true;
  }
  steer(input, world, target);
  return input;
}

// Set `world` to the named scene and return the screen to draw over it
// plus the staged payoff banner (the live loop never runs in shot mode,
// so the banner has to come from the staging). Non-title scenes press
// Enter first, exactly as a player would, so the autopilot plays the
// real game from the title screen onward.
export function stageShot(name, world) {
  if (name === 'title') {
    for (let i = 0; i < TITLE_SECONDS / STEP; i += 1) stepWorld(world, createInput());
    return { screen: 'title', banner: null };
  }
  const start = createInput();
  start.confirm = true;
  stepWorld(world, start);
  if (name === 'ping') {
    // Fly to the midpoint between KESTREL'S REST and VIREO, then ping once:
    // one ring, two worlds revealed, the fuel gauge visibly down.
    const midpoint = { x: 410, y: 227 };
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      const input = createInput();
      steer(input, world, midpoint);
      if (dist(world.ship, midpoint) < 180 && world.fuel > 25 && world.rings.length === 0) input.ping = true;
      stepWorld(world, input);
      if (world.rings.length > 0 && world.rings[0].age >= 18) break;
      if (world.screen !== SCREEN_PLAY) break;
    }
    const found = world.planets.filter((p) => p.everRevealed);
    const names = found.map((p) => p.name).join(' · ');
    return {
      screen: world.screen,
      banner: found.length > 0
        ? { title: `ECHO FOUND ${found.length} WORLD${found.length === 1 ? '' : 'S'}`, sub: names }
        : { title: 'ECHO: ONLY DARK', sub: `PING COST ${world.pingCost} FUEL` },
    };
  }
  if (name === 'discovery') {
    // Map KESTREL'S REST, the nearest world: a ping from the Beacon
    // reveals only it, so the upgrade cards in the bottom third never
    // cover a revealed planet. The payoff line on the upgrade screen
    // carries this scene's numbers, so no banner is staged here.
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      stepWorld(world, autopilot(world, "KESTREL'S REST"));
      if (world.screen === SCREEN_UPGRADE) break;
      if (world.screen !== SCREEN_PLAY) break;
    }
    return { screen: world.screen, banner: null };
  }
  for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
    stepWorld(world, autopilot(world));
    if (world.screen === SCREEN_WIN) break;
    if (world.screen !== SCREEN_PLAY && world.screen !== SCREEN_UPGRADE) break;
  }
  const last = world.lastPortReport;
  return {
    screen: world.screen,
    banner: last
      ? { title: `PORT REPORT: +${last.fuel} FUEL, +${last.score} SCORE`, sub: `${last.count} CHART${last.count === 1 ? '' : 'S'} FILED AT THE BEACON` }
      : null,
  };
}
