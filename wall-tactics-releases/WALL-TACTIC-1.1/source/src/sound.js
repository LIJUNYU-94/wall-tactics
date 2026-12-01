// Zero-dependency Web Audio API synthesizer for Wall Tactics 1.1
// Produces crisp flat-tactical sound effects offline with no external audio files.

let audioCtx = null;
let muted = false;

function getCtx() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isMuted() {
  return muted;
}

export function setMuted(val) {
  muted = Boolean(val);
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function createNoiseBuffer(ctx, durationSec) {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playTone(ctx, { type = 'sine', freqStart, freqEnd = null, start = 0, duration = 0.15, gain = 0.18 }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playNoise(ctx, { filterType = 'bandpass', freq = 1000, q = 1.5, start = 0, duration = 0.12, gain = 0.2 }) {
  const now = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, duration);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, now);
  filter.Q.setValueAtTime(q, now);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.02);
}

// ==================== PUBLIC SFX ====================

/** Crisp two-tone tactical chime when turns switch */
export function playTurnSwitch() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'triangle', freqStart: 523.25, start: 0, duration: 0.11, gain: 0.14 });
  playTone(ctx, { type: 'triangle', freqStart: 659.25, start: 0.08, duration: 0.16, gain: 0.16 });
}

/** Light click during dice tumble */
export function playDiceTick() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'square', freqStart: 780, freqEnd: 320, start: 0, duration: 0.035, gain: 0.05 });
}

/** Soldier produced: bright snappy military call */
export function playSoldierProduce() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'triangle', freqStart: 440, start: 0, duration: 0.09, gain: 0.15 });
  playTone(ctx, { type: 'triangle', freqStart: 554.37, start: 0.07, duration: 0.09, gain: 0.15 });
  playTone(ctx, { type: 'triangle', freqStart: 659.25, start: 0.14, duration: 0.16, gain: 0.18 });
}

/** Soldier attack: crisp tactical rifle pop */
export function playSoldierAttack() {
  const ctx = getCtx();
  if (!ctx) return;
  playNoise(ctx, { filterType: 'bandpass', freq: 1800, q: 1.2, start: 0, duration: 0.08, gain: 0.24 });
  playTone(ctx, { type: 'sawtooth', freqStart: 320, freqEnd: 95, start: 0, duration: 0.07, gain: 0.12 });
}

/** Soldier destroyed: low descending fall */
export function playSoldierDeath() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'sawtooth', freqStart: 280, freqEnd: 75, start: 0, duration: 0.24, gain: 0.16 });
  playNoise(ctx, { filterType: 'lowpass', freq: 500, q: 1, start: 0.02, duration: 0.18, gain: 0.14 });
}

/** Tank produced: heavy engine start + metallic lock */
export function playTankProduce() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'sawtooth', freqStart: 75, freqEnd: 155, start: 0, duration: 0.28, gain: 0.16 });
  playTone(ctx, { type: 'square', freqStart: 150, freqEnd: 110, start: 0.18, duration: 0.14, gain: 0.12 });
  playNoise(ctx, { filterType: 'bandpass', freq: 600, q: 2, start: 0.22, duration: 0.1, gain: 0.14 });
}

/** Tank movement: rhythmic low tread rumble */
export function playTankMove(steps = 1) {
  const ctx = getCtx();
  if (!ctx) return;
  const dur = Math.min(0.42, 0.14 + steps * 0.07);
  playTone(ctx, { type: 'sawtooth', freqStart: 68, freqEnd: 56, start: 0, duration: dur, gain: 0.12 });
  playNoise(ctx, { filterType: 'lowpass', freq: 260, q: 1.5, start: 0, duration: dur, gain: 0.22 });
}

/** Tank attack: heavy cannon blast */
export function playTankAttack() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'sine', freqStart: 165, freqEnd: 34, start: 0, duration: 0.3, gain: 0.34 });
  playNoise(ctx, { filterType: 'lowpass', freq: 720, q: 0.8, start: 0, duration: 0.28, gain: 0.32 });
}

/** Tank destroyed: heavy double explosion */
export function playTankDeath() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { type: 'sawtooth', freqStart: 130, freqEnd: 28, start: 0, duration: 0.38, gain: 0.28 });
  playNoise(ctx, { filterType: 'lowpass', freq: 520, q: 0.7, start: 0, duration: 0.42, gain: 0.34 });
  playNoise(ctx, { filterType: 'lowpass', freq: 380, q: 0.9, start: 0.14, duration: 0.36, gain: 0.26 });
}

/** Victory: triumphant fanfare arpeggio */
export function playVictory() {
  const ctx = getCtx();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, idx) => {
    playTone(ctx, {
      type: 'triangle',
      freqStart: f,
      start: idx * 0.11,
      duration: idx === notes.length - 1 ? 0.55 : 0.16,
      gain: 0.2,
    });
  });
  playTone(ctx, { type: 'sine', freqStart: 523.25, start: 0.33, duration: 0.55, gain: 0.12 });
  playTone(ctx, { type: 'sine', freqStart: 783.99, start: 0.33, duration: 0.55, gain: 0.12 });
}

