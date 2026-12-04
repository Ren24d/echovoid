// Particles and floating text. Visual only, drawn from the seeded visual
// fork, so the same tick always draws the same burst and the screenshots
// stay byte reproducible.
import { PALETTE } from './palette.js';

export function createParticles() {
  return { list: [], texts: [] };
}

export function burst(particles, rng, x, y, count, color) {
  for (let i = 0; i < count; i += 1) {
    const a = rng() * Math.PI * 2;
    const speed = 30 + rng() * 130;
    particles.list.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0,
      maxLife: 30 + rng() * 40,
      size: 1.5 + rng() * 2.5,
      color: color || PALETTE.echo,
    });
  }
  if (particles.list.length > 240) particles.list.splice(0, particles.list.length - 240);
}

export function floatText(particles, x, y, text, color) {
  particles.texts.push({ x, y, text, life: 0, maxLife: 110, color: color || PALETTE.bone });
  if (particles.texts.length > 8) particles.texts.shift();
}

export function stepParticles(particles) {
  for (let i = particles.list.length - 1; i >= 0; i -= 1) {
    const p = particles.list[i];
    p.life += 1;
    p.x += p.vx / 60;
    p.y += p.vy / 60;
    p.vx *= 0.96;
    p.vy *= 0.96;
    if (p.life >= p.maxLife) particles.list.splice(i, 1);
  }
  for (let i = particles.texts.length - 1; i >= 0; i -= 1) {
    const t = particles.texts[i];
    t.life += 1;
    t.y -= 0.35;
    if (t.life >= t.maxLife) particles.texts.splice(i, 1);
  }
}

export function drawParticles(ctx, particles) {
  for (let i = 0; i < particles.list.length; i += 1) {
    const p = particles.list[i];
    ctx.globalAlpha = 1 - p.life / p.maxLife;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < particles.texts.length; i += 1) {
    const t = particles.texts[i];
    ctx.globalAlpha = Math.min(1, 2 * (1 - t.life / t.maxLife));
    ctx.fillStyle = t.color;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}
