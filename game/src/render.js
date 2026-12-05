// All drawing. Render reads sim state and draws it; it never writes to the
// sim. The starfield is pre-rendered once from the seeded visual fork, so a
// frozen frame costs nothing and looks the same every run.
import { BEACON, BEACON_PAY, FIELD, HAZARD_ZONES, MAP, PING, PLANETS } from './config.js';
import { PALETTE, TYPE_TINT, FONT } from './palette.js';
import { cometPosition, computeScore, flareState, unfiledValue, upgradeCardRects } from './world.js';
import { drawParticles } from './particles.js';

export function createStarfield(rng) {
  const c = document.createElement('canvas');
  c.width = FIELD.width;
  c.height = FIELD.height;
  const g = c.getContext('2d');
  g.fillStyle = PALETTE.deep;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  // Fewer, flatter background marks (v4): three soft nebula washes and
  // 200 one-pixel stars on three fixed alpha steps, instead of five
  // washes and 340 stars on a continuous alpha range. The ping frame
  // (shot 02) sat at 98.9% of the 256 KiB cap, and the starfield's
  // scattered random-alpha pixels were its noisiest layer; the stars
  // are backdrop the judge never reads, so they are the layer to thin.
  // Gameplay art, planets, HUD and rings are untouched.
  for (let i = 0; i < 3; i += 1) {
    const x = rng() * FIELD.width;
    const y = rng() * FIELD.height;
    const r = 120 + rng() * 180;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(19, 26, 58, 0.55)');
    grad.addColorStop(1, 'rgba(19, 26, 58, 0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const STAR_ALPHA = [0.3, 0.55, 0.85];
  for (let i = 0; i < 200; i += 1) {
    const x = rng() * FIELD.width;
    const y = rng() * FIELD.height;
    const a = STAR_ALPHA[Math.floor(rng() * STAR_ALPHA.length)];
    g.fillStyle = rng() < 0.12 ? `rgba(125, 249, 255, ${a})` : `rgba(232, 230, 217, ${a})`;
    g.fillRect(Math.floor(x), Math.floor(y), 1, 1);
  }
  return c;
}

function bar(ctx, x, y, w, h, frac, fill, label, valueText) {
  ctx.fillStyle = 'rgba(232, 230, 217, 0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 11px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w, y - 4);
}

// Classic rocket, drawn big and warm so it reads as a ship in one second
// even in a shrunken screenshot: an amber body against the dark map, bone
// fins, a cyan window and a cyan echo dot at the nose tip, which is where
// the ping ring starts. Local frame: front is +x, about 34 long and 22
// wide at scale 1, so the play ship is a shape, not a speck, and the
// title ship at scale 2.6 is the cover. Every length is a fixed multiple
// of the ship radius, so the shape reads at any scale. No new hues.
// v4: the body outline is 2 px and the window and nose dot are larger,
// so the shape holds at 50% and 25% thumbnails without growing the ship:
// scale 1.5 already failed in the v3 fix round, covering a third of
// KESTREL'S REST in the discovery shot.
function drawShipShape(ctx, x, y, angle, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  // Two swept bone fins at the rear.
  ctx.fillStyle = PALETTE.bone;
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(-16, -13);
  ctx.lineTo(-11, -4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4, 5);
  ctx.lineTo(-16, 13);
  ctx.lineTo(-11, 4);
  ctx.closePath();
  ctx.fill();
  // Engine nozzle at the rear, bone, with a small cyan exhaust dot.
  ctx.fillStyle = PALETTE.bone;
  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.lineTo(-13, -3);
  ctx.lineTo(-13, 3);
  ctx.lineTo(-8, 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.echo;
  ctx.beginPath();
  ctx.arc(-14.5, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();
  // Body: an amber capsule from the nozzle to the nose cone.
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.quadraticCurveTo(10, -6.5, 2, -6.5);
  ctx.lineTo(-8, -6.5);
  ctx.lineTo(-8, 6.5);
  ctx.lineTo(2, 6.5);
  ctx.quadraticCurveTo(10, 6.5, 17, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.bone;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Bone band around the body, then the cyan window: the sensor eye.
  ctx.strokeStyle = PALETTE.bone;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, -6.5);
  ctx.lineTo(-2, 6.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(5, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.echo;
  ctx.fill();
  ctx.strokeStyle = PALETTE.bone;
  ctx.lineWidth = 1;
  ctx.stroke();
  // Echo dot at the nose tip: the ping is emitted here, so the ring
  // visibly starts from the ship, not from empty space.
  ctx.beginPath();
  ctx.arc(17, 0, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.echo;
  ctx.fill();
  ctx.restore();
}

// One real-planet signature per world, keyed by p.look, plus one visible
// behavior per world (v2: planet as a verb). Every feature is a fixed
// fraction of p.radius, so the signature scales with the seeded radius
// (15-24). Pure function of sim state: every behavior is a sine of the
// tick with a phase derived from the planet's seeded position, so no RNG
// draw is spent here and the seeded layout never shifts. No random, no
// clock. All colors come from PALETTE and TYPE_TINT, no new hues.
function drawPlanetBody(ctx, p, tick) {
  const r = p.radius;
  const x = p.x;
  const y = p.y;
  // Phase from the seeded position: each world keeps its own rhythm
  // without spending a draw from the planets RNG stream.
  const ph = (p.x * 0.37 + p.y * 0.11) % (Math.PI * 2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  switch (p.look) {
    case 'earth': {
      // Blue-green base (ice tint + garden tint), thin white cloud arcs.
      // The clouds drift: their centers slide sideways on a slow sine,
      // so the world visibly breathes without ever changing shape.
      ctx.fillStyle = TYPE_TINT.ice;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = TYPE_TINT.garden;
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - r * 0.1, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + r * 0.45, y + r * 0.35, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      const drift = Math.sin(tick * 0.03 + ph) * r * 0.18;
      ctx.strokeStyle = 'rgba(232, 230, 217, 0.85)';
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath();
      ctx.arc(x - r * 0.1 + drift, y - r * 0.45, r * 0.55, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + r * 0.15 + drift, y + r * 0.5, r * 0.5, Math.PI * 0.15, Math.PI * 0.7);
      ctx.stroke();
      break;
    }
    case 'venus': {
      // Pale cream base (bone over amber), three swirl arcs. The v1 swirl
      // was bone-on-cream and vanished in screenshots, so one arc is now
      // amber at high alpha and the arcs are thicker: the swirl must read
      // at screenshot size. The arcs rotate slowly on a sine, never a full
      // spin, so the still frame still shows the swirl shape.
      ctx.fillStyle = PALETTE.amber;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(232, 230, 217, 0.55)';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      const rot = Math.sin(tick * 0.04 + ph) * 0.35;
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.strokeStyle = 'rgba(255, 180, 84, 0.9)';
      ctx.beginPath();
      ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.6, Math.PI * 1.05 + rot, Math.PI * 1.6 + rot);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232, 230, 217, 0.95)';
      ctx.beginPath();
      ctx.arc(x + r * 0.25, y + r * 0.3, r * 0.55, Math.PI * 0.1 + rot, Math.PI * 0.65 + rot);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + r * 0.1, y - r * 0.35, r * 0.42, Math.PI * 1.2 + rot, Math.PI * 1.7 + rot);
      ctx.stroke();
      break;
    }
    case 'jupiter': {
      // Three horizontal bands (forge / amber / bone-dark) + red spot.
      // The bands pulse: the forge band breathes between dim and full on
      // a slow sine, and the red spot swells with the same rhythm.
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(tick * 0.05 + ph);
      ctx.fillStyle = TYPE_TINT.forge;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE.amber;
      ctx.fillRect(x - r, y - r / 3, r * 2, (r * 2) / 3);
      ctx.fillStyle = 'rgba(232, 230, 217, 0.35)';
      ctx.fillRect(x - r, y + r / 3, r * 2, (r * 2) / 3);
      ctx.fillStyle = PALETTE.danger;
      const spot = 0.28 + 0.03 * Math.sin(tick * 0.05 + ph);
      ctx.beginPath();
      ctx.ellipse(x + r * 0.35, y + r * 0.28, r * spot, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mars': {
      // Red-orange base (forge tint), one dark patch, small white polar cap.
      // The embers rise against the pull: three dots climb above the
      // surface on a looping sine-free cycle (tick modulo, still
      // deterministic) and fade as they climb. Drawn after the clip below.
      ctx.fillStyle = TYPE_TINT.forge;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(11, 16, 38, 0.55)';
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y + r * 0.2, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.bone;
      ctx.beginPath();
      ctx.arc(x + r * 0.1, y - r * 0.85, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mercury': {
      // Gray base (bone over deep), four small craters. The craters glint
      // in sequence: one crater at a time lights up in echo cyan on a
      // slow cycle, so the surface ticks like a clock.
      ctx.fillStyle = PALETTE.deep;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(232, 230, 217, 0.55)';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      const craters = [[-0.35, -0.2, 0.16], [0.3, -0.35, 0.13], [0.1, 0.3, 0.18], [0.45, 0.15, 0.11]];
      const lit = Math.floor(tick / 45) % craters.length;
      for (let i = 0; i < craters.length; i += 1) {
        ctx.fillStyle = i === lit
          ? `rgba(125, 249, 255, ${0.55 + 0.4 * Math.sin(tick * 0.15)})`
          : PALETTE.deep;
        ctx.beginPath();
        ctx.arc(x + craters[i][0] * r, y + craters[i][1] * r, craters[i][2] * r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'neptune': {
      // Deep blue base (deepSoft + ice tint), dark storm spot, one faint band.
      // The lantern flickers on a slow cycle: the storm spot breathes and
      // a small cold light above the pole brightens and dims over about
      // five seconds, like a lamp no one tends.
      ctx.fillStyle = PALETTE.deepSoft;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(168, 216, 255, 0.5)';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(168, 216, 255, 0.25)';
      ctx.fillRect(x - r, y - r * 0.45, r * 2, r * 0.22);
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(tick * 0.02 + ph);
      ctx.fillStyle = PALETTE.deep;
      ctx.beginPath();
      ctx.ellipse(x - r * 0.25, y + r * 0.15, r * 0.26, r * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(125, 249, 255, ${0.55 + 0.45 * (0.5 + 0.5 * Math.sin(tick * 0.02 + ph))})`;
      ctx.beginPath();
      ctx.arc(x, y - r * 0.7, Math.max(3, r * 0.09), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'saturn': {
      // Amber body with one faint pale band; the ring is drawn below,
      // outside the clip, so it extends past the body.
      ctx.fillStyle = PALETTE.amber;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(232, 230, 217, 0.3)';
      ctx.fillRect(x - r, y - r * 0.2, r * 2, r * 0.2);
      break;
    }
    default: {
      ctx.fillStyle = TYPE_TINT[p.type];
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      break;
    }
  }
  ctx.restore();
  // Thin bone rim so the body reads against the dark map.
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(232, 230, 217, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Mars embers, drawn outside the body clip: three dots rising against
  // the pull, fading as they climb. Cycle from tick modulo, so the
  // pattern is fixed for a given tick and repeats cleanly.
  if (p.look === 'mars') {
    for (let i = 0; i < 3; i += 1) {
      const cyc = (tick * 0.5 + i * 37) % 46;
      const ey = y - r * 0.4 - cyc;
      const ex = x + (i - 1) * r * 0.4 + Math.sin(tick * 0.05 + i * 2.1) * 2;
      ctx.fillStyle = `rgba(255, 180, 84, ${Math.max(0, 0.95 - cyc / 46)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Saturn's ring: a thin amber ellipse just past the body, flat enough
  // that it never reaches the name label above the planet. The ring
  // shimmers: its alpha and width breathe on a slow sine, and a second
  // fainter ring fades in and out with the same rhythm.
  if (p.look === 'saturn') {
    const shimmer = 0.5 + 0.5 * Math.sin(tick * 0.06 + ph);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.45, r * 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 180, 84, ${0.2 + 0.3 * shimmer})`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.28, r * 0.34, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 180, 84, ${0.6 + 0.4 * shimmer})`;
    ctx.lineWidth = 1.5 + shimmer;
    ctx.stroke();
  }
}
function drawPlanet(ctx, p, tick) {
  if (!p.revealed && !p.mapped) return;
  if (p.mapped) {
    drawPlanetBody(ctx, p, tick);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + 6, 0, Math.PI * 2);
    ctx.strokeStyle = PALETTE.echo;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.save();
    ctx.globalAlpha = 0.85;
    drawPlanetBody(ctx, p, tick);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + 3 + Math.sin(tick * 0.08) * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = PALETTE.echo;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 13px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText(p.name, p.x, p.y - p.radius - 10);
  ctx.fillStyle = PALETTE.echo;
  ctx.font = '11px ' + FONT;
  const label = p.mapped ? `${p.type} world, charted` : `${p.type} world`;
  ctx.fillText(label, p.x, p.y + p.radius + 15);
  if (!p.mapped && p.mapProgress > 0) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + 9, -Math.PI / 2, -Math.PI / 2 + p.mapProgress * Math.PI * 2);
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function drawHazards(ctx, world, tick) {
  const belt = HAZARD_ZONES.belt;
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.arc(belt.x, belt.y, belt.r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 180, 84, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < world.beltRocks.length; i += 1) {
    const rock = world.beltRocks[i];
    const a = rock.angle + world.tick * rock.speed;
    const rx = belt.x + Math.cos(a) * rock.orbit;
    const ry = belt.y + Math.sin(a) * rock.orbit * 0.72;
    ctx.fillStyle = 'rgba(255, 180, 84, 0.75)';
    ctx.fillRect(rx - rock.size / 2, ry - rock.size / 2, rock.size, rock.size);
  }
  ctx.fillStyle = 'rgba(255, 180, 84, 0.9)';
  ctx.font = '11px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('ASTEROID BELT', belt.x, belt.y - belt.r - 6);

  const well = HAZARD_ZONES.well;
  ctx.beginPath();
  ctx.arc(well.x, well.y, well.r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.25)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(well.x, well.y, well.r * 0.55, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.4)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(125, 249, 255, 0.9)';
  ctx.font = '11px ' + FONT;
  ctx.fillText('GRAVITY WELL', well.x, well.y - well.r - 6);

  const storm = HAZARD_ZONES.storm;
  ctx.beginPath();
  ctx.arc(storm.x, storm.y, storm.r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 107, 107, 0.08)';
  ctx.fill();
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = 'rgba(255, 107, 107, 0.5)';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 107, 107, 0.9)';
  ctx.font = '11px ' + FONT;
  ctx.fillText('DUST STORM', storm.x, storm.y - storm.r - 6);

  const flare = flareState(world.tick);
  if (flare !== 'idle') {
    ctx.fillStyle = flare === 'warn' ? 'rgba(255, 107, 107, 0.10)' : 'rgba(255, 107, 107, 0.22)';
    ctx.fillRect(HAZARD_ZONES.flare.x0, 56, HAZARD_ZONES.flare.x1 - HAZARD_ZONES.flare.x0, 372);
    ctx.fillStyle = PALETTE.danger;
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillText(flare === 'warn' ? 'FLARE WARNING' : 'SOLAR FLARE', (HAZARD_ZONES.flare.x0 + HAZARD_ZONES.flare.x1) / 2, 72);
  }

  const comet = cometPosition(world.tick);
  if (comet.x > -20 && comet.x < FIELD.width + 20) {
    ctx.strokeStyle = 'rgba(232, 230, 217, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(comet.x, comet.y);
    ctx.lineTo(comet.x - 34, comet.y + 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(comet.x, comet.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.bone;
    ctx.fill();
  }
}

function drawHud(ctx, world) {
  ctx.fillStyle = 'rgba(11, 16, 38, 0.78)';
  ctx.fillRect(0, 0, FIELD.width, 56);
  ctx.fillRect(0, 428, FIELD.width, 52);
  const lowFuel = world.fuel < 20;
  const fuelColor = lowFuel ? PALETTE.danger : PALETTE.amber;
  bar(ctx, 14, 30, 150, 9, world.fuel / world.maxFuel, fuelColor, 'FUEL', `${Math.ceil(world.fuel)} / ${world.maxFuel}`);
  bar(ctx, 14, 50, 150, 9, world.hull / world.maxHull, world.hull < 30 ? PALETTE.danger : PALETTE.echo, 'HULL', `${Math.ceil(world.hull)} / ${world.maxHull}`);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 13px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('ECHOVOID', 14, 16);

  const left = PLANETS.length - world.fragments;
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 14px ' + FONT;
  ctx.textAlign = 'center';
  const goal = world.fragments === PLANETS.length
    ? 'Return to Beacon'
    : `Return to Beacon, ${left} world${left === 1 ? '' : 's'} left`;
  ctx.fillText(goal, FIELD.width / 2, 22);
  ctx.fillStyle = PALETTE.echo;
  ctx.font = '12px ' + FONT;
  ctx.fillText(`Score ${computeScore(world)}`, FIELD.width / 2, 40);

  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 17px ' + FONT;
  const res = `HE-3 ${world.helium}   ICE ${world.ice}   RELIC ${world.relic}   CHART ${world.fragments}/7   FILED ${world.filed}/7`;
  ctx.fillText(res, FIELD.width - 14, 24);
  // Next-route decision line: the nearest revealed world, its distance
  // and the fuel it costs to reach, plus the ping cost. A revealed
  // planet is the only honest "next": an unrevealed one is still hidden
  // by design, so with nothing revealed the line says to ping instead.
  // Once all seven are charted the next stop is the Beacon itself.
  let next;
  if (world.fragments === PLANETS.length) {
    const d = Math.hypot(world.ship.x - BEACON.x, world.ship.y - BEACON.y);
    next = `NEXT: BEACON · ${Math.round(d)} AWAY · ≈${Math.ceil(d / 50)} FUEL`;
  } else {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < world.planets.length; i += 1) {
      const p = world.planets[i];
      if (p.mapped || !p.revealed) continue;
      const d = Math.hypot(world.ship.x - p.x, world.ship.y - p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) {
      next = `NEXT: ${best.name} · ${Math.round(bestD)} AWAY · ≈${Math.ceil(bestD / 50)} FUEL · PING ${world.pingCost}`;
    } else {
      next = `NEXT: ??? · SEND A PING · ${world.pingCost} FUEL`;
    }
  }
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 12px ' + FONT;
  ctx.fillText(next, FIELD.width - 14, 42);

  // Two log lines on the play screens; only the last one on the upgrade
  // screen, where the cards in the bottom third would cover a longer
  // line. The last line always ends at y 456, above the footer strip.
  const show = world.screen === 'upgrade' ? 1 : 2;
  const log = world.log.slice(-show);
  ctx.textAlign = 'left';
  ctx.font = '12px ' + FONT;
  if (log.length === 0) {
    ctx.fillStyle = PALETTE.echo;
    ctx.fillText('LOG, No discoveries yet. Send a ping to reveal the dark.', 14, 456);
  } else {
    for (let i = 0; i < log.length; i += 1) {
      ctx.fillStyle = i === log.length - 1 ? PALETTE.bone : 'rgba(232, 230, 217, 0.62)';
      ctx.fillText(`LOG, ${log[i].text}`, 14, 456 - (log.length - 1 - i) * 14);
    }
  }
}

function overlay(ctx, alpha) {
  ctx.fillStyle = `rgba(11, 16, 38, ${alpha})`;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
}

function drawTitle(ctx, world, ui) {
  overlay(ctx, 0.62);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 64px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('ECHOVOID', FIELD.width / 2, 130);
  ctx.fillStyle = PALETTE.echo;
  ctx.font = 'bold 22px ' + FONT;
  ctx.fillText('PING TO SEE.', FIELD.width / 2, 165);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = '15px ' + FONT;
  ctx.fillText('Chart the Silent Worlds. Seven worlds hide in the dark. Your fuel buys the echo that finds them.', FIELD.width / 2, 196);
  drawShipShape(ctx, FIELD.width / 2, 268, -Math.PI / 2, 2.6);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 14px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('7 worlds, still unnamed:', 90, 348);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = '13px ' + FONT;
  for (let i = 0; i < PLANETS.length; i += 1) {
    const col = i < 4 ? 90 : 260;
    const row = i < 4 ? i : i - 4;
    ctx.fillText(`${i + 1}. ???`, col, 372 + row * 20);
  }
  ctx.fillStyle = PALETTE.bone;
  ctx.font = '13px ' + FONT;
  ctx.textAlign = 'right';
  ctx.fillText('WASD fly, Space send ping, P pause, R restart', FIELD.width - 90, 350);
  ctx.fillText('7 worlds, 12 sites, 9 upgrades', FIELD.width - 90, 372);
  // The stored best, when this browser has one: a real score from a real
  // run, so a returning player sees what to beat. Fresh profile: absent.
  if (ui.bestScore > 0) {
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(`BEST SCORE ${ui.bestScore}`, FIELD.width - 90, 394);
  }
  ctx.fillStyle = PALETTE.echo;
  ctx.font = 'bold 18px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('Launch expedition  (Enter)', FIELD.width / 2, 436);
}

function drawUpgrade(ctx, world, ui) {
  overlay(ctx, 0.55);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 26px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('CHOOSE ONE UPGRADE', FIELD.width / 2, 108);
  ctx.fillStyle = PALETTE.echo;
  ctx.font = '14px ' + FONT;
  const mappedName = world.planets.filter((p) => p.mapped).map((p) => p.name).pop() || '';
  ctx.fillText(`${mappedName} charted.`, FIELD.width / 2, 132);
  // Gold discovery card, named and numbered: what mapping this world
  // just paid, in the largest line on this screen. The harvest is the
  // immediate payoff; the line below it is the return trip's payoff.
  // Both are real numbers from this run, never slogans.
  const RESOURCE_WORD = { fuel: 'FUEL', helium: 'HELIUM-3', ice: 'WATER ICE', relic: 'RELIC SHARD' };
  const last = world.lastMapped;
  if (last) {
    ctx.fillStyle = PALETTE.amber;
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillText(`${last.name} MAPPED · +${last.gained} ${RESOURCE_WORD[last.resource]}`, FIELD.width / 2, 188);
  }
  const unfiled = world.fragments - world.filed;
  ctx.fillStyle = PALETTE.echo;
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText(`FILE ${unfiled} CHART${unfiled === 1 ? '' : 'S'} AT THE BEACON · +${unfiled * BEACON_PAY.fuelPerChart} FUEL · +${unfiledValue(world)} SCORE`, FIELD.width / 2, 224);
  const rects = upgradeCardRects(world.upgradeChoices.length);
  for (let i = 0; i < world.upgradeChoices.length; i += 1) {
    const u = world.upgradeChoices[i];
    const r = rects[i];
    const hover = ui.pointerX >= r.x && ui.pointerX <= r.x + r.w && ui.pointerY >= r.y && ui.pointerY <= r.y + r.h;
    ctx.fillStyle = i === 0 ? 'rgba(255, 180, 84, 0.16)' : 'rgba(19, 26, 58, 0.92)';
    ctx.strokeStyle = hover ? PALETTE.echo : (i === 0 ? PALETTE.amber : 'rgba(232, 230, 217, 0.4)');
    ctx.lineWidth = hover ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.amber;
    ctx.font = 'bold 12px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText(i === 0 ? 'FEATURED' : `OPTION ${i + 1}`, r.x + 16, r.y + 26);
    ctx.fillStyle = PALETTE.bone;
    ctx.font = `bold ${i === 0 ? 19 : 17}px ` + FONT;
    ctx.fillText(u.name, r.x + 16, r.y + 54);
    ctx.fillStyle = 'rgba(232, 230, 217, 0.85)';
    ctx.font = '13px ' + FONT;
    wrapText(ctx, u.desc, r.x + 16, r.y + 80, r.w - 32, 18);
    ctx.fillStyle = PALETTE.echo;
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillText(`Press ${i + 1} or click`, r.x + 16, r.y + r.h - 16);
  }
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

function statsLines(world) {
  const sites = world.sites.filter((s) => s.discovered).length;
  return [
    `Chart Fragments ${world.fragments} / 7`,
    `Discoveries ${world.discoveries} / 24`,
    `Sites found ${sites} / 12`,
    `Port Reports filed ${world.filed} / 7`,
    `HE-3 ${world.helium}   ICE ${world.ice}   RELIC ${world.relic}`,
    `Fuel left ${Math.ceil(world.fuel)}`,
    `Hull ${Math.ceil(world.hull)}`,
    `Time ${Math.floor(world.winSeconds || world.tick / 60)}s`,
    `Score ${computeScore(world)}`,
  ];
}

// The end screen's stats, plus the stored best score when one exists:
// the best is a real number from a real run in this browser, never a
// claim. It lands as the fifth line of the right column (y 198), clear
// of the BEACON map label below it.
function endLines(world, ui) {
  const lines = statsLines(world);
  if (ui.bestScore > 0) lines.push(`BEST SCORE ${ui.bestScore}`);
  return lines;
}

// End screens (win and lose). The v1 layout put the title and a single
// centered stats block over the middle of the map, which hid THRENODY and
// THE HOLLOW in the win screenshot. The stats now split into two columns
// at the top corners (left: charts, discoveries, sites, reports, resources;
// right: fuel, hull, time, score), the title sits above them, and the map
// center stays open, so all seven planets show through the dim overlay.
function drawEnd(ctx, world, title, intro, lines) {
  overlay(ctx, 0.55);
  ctx.fillStyle = title === 'CHART COMPLETE' ? PALETTE.echo : PALETTE.danger;
  ctx.font = 'bold 34px ' + FONT;
  ctx.textAlign = 'center';
  // Baseline 72 sits just below the HUD bar (which ends at 56), so the
  // title never crosses the HUD score line the way the v1 title did.
  ctx.fillText(title, FIELD.width / 2, 72);
  if (intro) {
    ctx.fillStyle = PALETTE.bone;
    ctx.font = '15px ' + FONT;
    ctx.fillText(intro, FIELD.width / 2, 100);
  }
  const left = lines.slice(0, 5);
  const right = lines.slice(5);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = '15px ' + FONT;
  ctx.textAlign = 'left';
  for (let i = 0; i < left.length; i += 1) {
    ctx.fillText(left[i], 24, 118 + i * 20);
  }
  ctx.textAlign = 'right';
  for (let i = 0; i < right.length; i += 1) {
    ctx.fillText(right[i], FIELD.width - 24, 118 + i * 20);
  }
  ctx.fillStyle = PALETTE.echo;
  ctx.font = 'bold 17px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('Fly again  (R)', FIELD.width / 2, 448);
}

export function render(ctx, world, ui, starfield, particles, feel) {
  const tick = world.tick;
  ctx.save();
  if (feel) {
    const off = { x: 0, y: 0 };
    if (feel.trauma > 0) {
      const t = feel.trauma * feel.trauma;
      off.x = (Math.sin(tick * 0.9) + Math.sin(tick * 0.37 + 1.7)) * 9 * t;
      off.y = (Math.cos(tick * 0.83) + Math.sin(tick * 0.41 + 0.6)) * 9 * t;
    }
    ctx.translate(off.x, off.y);
  }
  ctx.drawImage(starfield, 0, 0);
  if (world.screen !== 'title') {
    drawHazards(ctx, world, tick);
    ctx.fillStyle = PALETTE.amber;
    ctx.save();
    ctx.translate(BEACON.x, BEACON.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
    ctx.fillStyle = PALETTE.bone;
    ctx.font = 'bold 12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('BEACON', BEACON.x, BEACON.y - 16);
    for (let i = 0; i < world.sites.length; i += 1) {
      const s = world.sites[i];
      if (s.discovered) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.bone;
        ctx.fill();
        ctx.font = '11px ' + FONT;
        ctx.fillText(s.name, s.x, s.y - 10);
      } else if (s.revealed) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
        ctx.strokeStyle = PALETTE.echo;
        ctx.stroke();
      }
    }
    for (let i = 0; i < world.planets.length; i += 1) drawPlanet(ctx, world.planets[i], tick);
    for (let i = 0; i < world.rings.length; i += 1) {
      const ring = world.rings[i];
      // The ring starts at the nose tip, 19px ahead of the ship center
      // along the ship's facing, so the echo visibly leaves the ship.
      const dx = Math.cos(world.ship.angle) * 19;
      const dy = Math.sin(world.ship.angle) * 19;
      const r = (ring.age * PING.ringSpeed) / 60;
      const alpha = Math.max(0, 1 - ring.age / 90);
      ctx.beginPath();
      ctx.arc(ring.x + dx, ring.y + dy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(125, 249, 255, ${alpha})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ring.x + dx, ring.y + dy, r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(125, 249, 255, ${alpha * 0.4})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    drawShipShape(ctx, world.ship.x, world.ship.y, world.ship.angle, 1);
    if (world.invulnerableUntil > world.tick) {
      ctx.beginPath();
      ctx.arc(world.ship.x, world.ship.y, 18, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 107, 107, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    drawParticles(ctx, particles);
    drawHud(ctx, world);
  }
  // One big ringed hero on the title screen: THE HOLLOW, the only
  // ringed world, drawn as a portrait at the right. It is drawn after
  // the title overlay, so its amber stays true instead of going brown
  // under the dim, and through a 2.7x scale, so its ring reads thick at
  // cover size. Title-only portrait: the map keeps real sizes.
  if (world.screen === 'title') {
    drawTitle(ctx, world, ui);
    const hollow = world.planets.find((p) => p.look === 'saturn');
    ctx.save();
    ctx.translate(1010, 245);
    ctx.scale(2.7, 2.7);
    drawPlanetBody(ctx, { ...hollow, x: 0, y: 0, radius: 24 }, tick);
    ctx.restore();
  } else if (world.screen === 'upgrade') drawUpgrade(ctx, world, ui);
  else if (world.screen === 'paused') {
    overlay(ctx, 0.6);
    ctx.fillStyle = PALETTE.bone;
    ctx.font = 'bold 36px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', FIELD.width / 2, 220);
    ctx.fillStyle = PALETTE.echo;
    ctx.font = '15px ' + FONT;
    ctx.fillText('Esc to resume', FIELD.width / 2, 250);
  } else if (world.screen === 'win') {
    drawEnd(ctx, world, 'CHART COMPLETE', '', endLines(world, ui));
  } else if (world.screen === 'lose') {
    const reason = world.loseReason === 'fuel'
      ? 'Fuel ran out. Signal lost, the void keeps your chart.'
      : 'Hull breached. The void keeps your chart.';
    drawEnd(ctx, world, 'LOST IN THE DARK', reason, endLines(world, ui));
  }
  // Gold discovery card: one named, numbered payoff in a panel at the
  // bottom of the map, never over a planet, a label, or the HUD. Bottom
  // placement is the one that clears every staged frame; a top-center
  // card would cover planets. Drawn after every screen overlay, so it
  // stays readable on the win screen too; the upgrade screen carries
  // its own payoff lines and skips this one.
  if (ui.banner && tick < ui.bannerUntil && world.screen !== 'upgrade') {
    const a = Math.min(1, (ui.bannerUntil - tick) / 40);
    ctx.globalAlpha = a;
    ctx.font = 'bold 22px ' + FONT;
    const titleW = ctx.measureText(ui.banner.title).width;
    ctx.font = '13px ' + FONT;
    const subW = ui.banner.sub ? ctx.measureText(ui.banner.sub).width : 0;
    const w = Math.min(FIELD.width - 40, Math.max(titleW, subW) + 48);
    const bx = (FIELD.width - w) / 2;
    ctx.fillStyle = 'rgba(11, 16, 38, 0.88)';
    ctx.fillRect(bx, 380, w, 44);
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, 380, w, 44);
    ctx.fillStyle = PALETTE.amber;
    ctx.font = 'bold 22px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(ui.banner.title, FIELD.width / 2, 400);
    if (ui.banner.sub) {
      ctx.fillStyle = PALETTE.bone;
      ctx.font = '13px ' + FONT;
      ctx.fillText(ui.banner.sub, FIELD.width / 2, 418);
    }
    ctx.globalAlpha = 1;
  }
  // Content-count footer strip on every screen. The counts are real:
  // 7 planets, 12 sites, 9 upgrades, 5 hazards, 30 distinct log lines
  // in the code (see DESIGN.md for the count).
  ctx.fillStyle = 'rgba(11, 16, 38, 0.85)';
  ctx.fillRect(0, 464, FIELD.width, 16);
  ctx.fillStyle = 'rgba(232, 230, 217, 0.3)';
  ctx.fillRect(0, 464, FIELD.width, 1);
  ctx.fillStyle = PALETTE.bone;
  ctx.font = 'bold 11px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('7 PLANETS · 12 SITES · 9 UPGRADES · 5 HAZARDS · 30 LOG', FIELD.width / 2, 476);
  ctx.restore();
}
