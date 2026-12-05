// Wiring: fixed-timestep loop, DOM score hooks, shot staging, and the
// event fan-out to audio, particles and feel. The loop may read real time;
// the sim never does.
import { BEACON, FIELD, STEP } from './config.js';
import { attachInput, clearOneShots, createInput } from './input.js';
import { createWorld, computeScore, resetWorld, stepWorld, upgradeAtPoint, SCREEN_LOSE, SCREEN_WIN } from './world.js';
import { createStarfield, render } from './render.js';
import { createFeel, decayTrauma, feedback } from './feel.js';
import { burst, createParticles, floatText, stepParticles } from './particles.js';
import { createAudio, ensureAudio, playHit, playLose, playMapped, playPing, playWin } from './audio.js';
import { fork } from './rng.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const finalScoreEl = document.getElementById('final-score');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;
const shotName = params.get('shot');

const world = createWorld(seed);
const input = createInput();
const feel = createFeel();
const particles = createParticles();
const audio = createAudio();
const visualRng = fork(seed, 'visuals');
const starfield = createStarfield(visualRng);
const ui = { banner: null, bannerUntil: 0, pointerX: 0, pointerY: 0 };

feel.reducedMotion = window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

attachInput(input, canvas);
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  ui.pointerX = (e.clientX - r.left) * (canvas.width / r.width);
  ui.pointerY = (e.clientY - r.top) * (canvas.height / r.height);
});
canvas.addEventListener('pointerdown', () => ensureAudio(audio));
window.addEventListener('keydown', () => ensureAudio(audio));

let finalLogged = false;
let lastScreen = world.screen;

// Best score (v4): the best win score this browser has seen, kept in
// localStorage so it survives a page reload. Guarded: a sandbox without
// storage, or a blocked write, just means no best line, never a crash.
// Storage is runtime browser state, never sim state: the dossier build
// copies files only, so two main.ts runs still write identical bytes.
const BEST_KEY = 'echovoid-best';
let bestScore = 0;
try {
  const saved = window.localStorage.getItem(BEST_KEY);
  if (saved !== null) bestScore = Math.max(0, Number.parseInt(saved, 10) || 0);
} catch (e) {
  bestScore = 0;
}
ui.bestScore = bestScore;

function recordBest(score) {
  if (score <= bestScore) return;
  bestScore = score;
  ui.bestScore = score;
  try {
    window.localStorage.setItem(BEST_KEY, String(score));
  } catch (e) {
    // Storage unavailable: the best line just stays at the old value.
  }
}

function updateScoreDom() {
  const score = computeScore(world);
  scoreEl.textContent = String(score);
  // A restart starts a fresh run: the stale final score from the previous
  // game-over must not survive into the next one.
  if (finalLogged && world.screen !== SCREEN_WIN && world.screen !== SCREEN_LOSE) {
    finalLogged = false;
    finalScoreEl.textContent = '';
  }
  if ((world.screen === SCREEN_WIN || world.screen === SCREEN_LOSE) && !finalLogged) {
    finalLogged = true;
    finalScoreEl.textContent = String(score);
    console.log(`FINAL_SCORE=${score}`);
    if (world.screen === SCREEN_WIN) recordBest(score);
  }
  if (world.screen !== lastScreen) {
    statusEl.textContent = `ECHOVOID: ${world.screen}. Score ${score}.`;
    lastScreen = world.screen;
  }
}

function handleEvents(events) {
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (ev.type === 1) {
      playPing(audio);
      feedback(feel, 1, particles);
      // The ping payoff as the gold card: how many worlds the echo
      // found, named below the number. A ping that finds nothing says
      // so honestly instead of hiding.
      ui.banner = ev.found > 0
        ? { title: `ECHO FOUND ${ev.found} WORLD${ev.found === 1 ? '' : 'S'}`, sub: ev.names.join(' · ') }
        : { title: 'ECHO: ONLY DARK', sub: `PING COST ${world.pingCost} FUEL` };
      ui.bannerUntil = world.tick + 150;
    } else if (ev.type === 4) {
      const planet = world.planets.find((p) => p.name === ev.planet);
      if (planet) {
        burst(particles, visualRng, planet.x, planet.y, 30);
        floatText(particles, planet.x, planet.y - 34, 'PLANET MAPPED!', '#7DF9FF');
      }
      playMapped(audio);
      feedback(feel, 4, particles);
    } else if (ev.type === 8) {
      playPing(audio);
    } else if (ev.type === 16) {
      playHit(audio);
      feedback(feel, 16, particles);
    } else if (ev.type === 256) {
      playWin(audio);
      feedback(feel, 256, particles);
    } else if (ev.type === 512) {
      playLose(audio);
      feedback(feel, 512, particles);
    } else if (ev.type === 2048) {
      // Filing a Port Report is quiet by design: a floating line at the
      // Beacon and a soft tick, no shake, so the economy reads without
      // stealing the moment from the next decision. The banner carries
      // the payoff numbers, so the return trip is visible in the frame.
      floatText(particles, BEACON.x, BEACON.y - 34, `PORT REPORT +${ev.fuel} FUEL`, '#7DF9FF');
      ui.banner = { title: `PORT REPORT: +${ev.fuel} FUEL, +${ev.score} SCORE`, sub: `${ev.count} CHART${ev.count === 1 ? '' : 'S'} FILED AT THE BEACON` };
      ui.bannerUntil = world.tick + 150;
      playPing(audio);
    }
  }
}

function draw() {
  render(ctx, world, ui, starfield, particles, feel);
  // Upgrade cards are drawn on the canvas, so the pointer cursor is set
  // here from the same hit test the click uses.
  canvas.style.cursor = (world.screen === 'upgrade' && upgradeAtPoint(world, ui.pointerX, ui.pointerY) >= 0) ? 'pointer' : '';
  updateScoreDom();
}

if (shotName) {
  // Screenshot mode: stage the world synchronously, draw one frame, stop.
  // No loop runs, so the staged frame cannot drift before the capture.
  // The staged banner comes from the staging itself (the ping result, or
  // the last Port Report), because the live event fan-out above never
  // runs in this mode.
  const staged = stageShot(shotName, world);
  if (staged.banner) {
    ui.banner = staged.banner;
    ui.bannerUntil = world.tick + 150;
  }
  // Score the staged frame before drawing it: a staged win records its
  // own score as the best (fresh profile, nothing stored yet), so the win
  // screenshot shows the real BEST SCORE line instead of hiding it.
  updateScoreDom();
  draw();
  window.__ready = true;
} else {
  let last = performance.now();
  let acc = 0;
  const MAX_FRAME = 0.25;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.screen === 'playing') world.screen = 'paused';
  });
  function frame(now) {
    acc += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (feel.hitStopTicks > 0) {
      feel.hitStopTicks -= 1;
    } else {
      while (acc >= STEP) {
        const events = stepWorld(world, input);
        handleEvents(events);
        stepParticles(particles);
        decayTrauma(feel);
        clearOneShots(input);
        acc -= STEP;
      }
    }
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Exposed for headless verification: the live world, nothing more.
window.__game = { world, computeScore };
window.__ready = window.__ready || false;
if (!shotName) window.__ready = true;
