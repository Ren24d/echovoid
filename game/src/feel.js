// Game feel. Visual only: shake moves the camera, hit-stop stalls the
// frame loop, tweens scale UI. None of it writes to the simulation, so the
// sim gives the same result with feel fully disabled. Every effect returns
// to rest: shake decays to exactly 0, time scale to exactly 1.0.
export function createFeel() {
  return { trauma: 0, hitStopTicks: 0, reducedMotion: false };
}

export function addTrauma(feel, amount) {
  if (feel.reducedMotion) return;
  feel.trauma = Math.min(1, feel.trauma + amount);
}

export function addHitStop(feel, ticks) {
  feel.hitStopTicks = Math.max(feel.hitStopTicks, ticks);
}

// Trauma shake from summed sines of the tick, never Math.random: the same
// tick always shakes the same way, so screenshots stay reproducible.
export function shakeOffset(feel, tick) {
  if (feel.trauma <= 0 || feel.reducedMotion) return { x: 0, y: 0 };
  const t = feel.trauma * feel.trauma;
  const x = (Math.sin(tick * 0.9) + Math.sin(tick * 0.37 + 1.7)) * 9 * t;
  const y = (Math.cos(tick * 0.83) + Math.sin(tick * 0.41 + 0.6)) * 9 * t;
  return { x, y };
}

export function decayTrauma(feel) {
  feel.trauma = Math.max(0, feel.trauma - 0.028);
  if (feel.trauma < 0.001) feel.trauma = 0;
}

// Fire one bundle per event. Tiers stay proportional: a ping is medium, a
// discovery is large, a hull hit is medium, a quiet warning is small.
export function feedback(feel, eventType, particles, spawnBurst) {
  if (eventType === 1) {
    addTrauma(feel, 0.3);
  } else if (eventType === 4) {
    addTrauma(feel, 0.8);
    addHitStop(feel, 6);
    if (spawnBurst) spawnBurst(particles, 30);
  } else if (eventType === 16) {
    addTrauma(feel, 0.4);
    addHitStop(feel, 3);
  } else if (eventType === 256 || eventType === 512) {
    addTrauma(feel, 0.7);
    addHitStop(feel, 8);
  }
}

export function easeOutBack(t) {
  const c = 1.70158;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

export function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}
