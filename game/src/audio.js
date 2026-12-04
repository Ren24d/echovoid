// WebAudio bleeps, one function per event, no audio assets. The audio clock
// never feeds back into the sim. Created lazily on the first user gesture;
// headless screenshot runs never touch it.
export function createAudio() {
  return { ctx: null, enabled: true };
}

export function ensureAudio(audio) {
  if (audio.ctx || typeof window === 'undefined') return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ctx = new AC();
  } catch {
    audio.ctx = null;
  }
}

function tone(audio, freq, dur, type, gain) {
  if (!audio.ctx || !audio.enabled) return;
  try {
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  } catch {
    // Audio is decoration; a failure here must never break the game.
  }
}

export function playPing(audio) {
  tone(audio, 880, 0.35, 'sine', 0.05);
  tone(audio, 1320, 0.2, 'sine', 0.03);
}

export function playMapped(audio) {
  tone(audio, 523, 0.18, 'triangle', 0.06);
  tone(audio, 659, 0.18, 'triangle', 0.06);
  tone(audio, 784, 0.3, 'triangle', 0.06);
}

export function playHit(audio) {
  tone(audio, 110, 0.2, 'square', 0.06);
}

export function playWin(audio) {
  tone(audio, 523, 0.2, 'triangle', 0.06);
  tone(audio, 659, 0.2, 'triangle', 0.06);
  tone(audio, 784, 0.2, 'triangle', 0.06);
  tone(audio, 1046, 0.45, 'triangle', 0.06);
}

export function playLose(audio) {
  tone(audio, 220, 0.5, 'sine', 0.05);
  tone(audio, 165, 0.8, 'sine', 0.05);
}
