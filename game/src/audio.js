// Synthesised WebAudio sounds: no audio files, everything is an oscillator
// or filtered noise shaped into card snaps, lantern chimes and soft thuds.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = !!value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
  if (muted) return;
  const ac = ensureContext(); if (!ac) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, gain = 0.08, freq = 1800, when = 0) {
  if (muted) return;
  const ac = ensureContext(); if (!ac) return;
  const t0 = ac.currentTime + when;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buffer;
  const filter = ac.createBiquadFilter(); filter.type = 'bandpass';
  filter.frequency.value = freq; filter.Q.value = 0.8;
  const amp = ac.createGain(); amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  unlock() { ensureContext(); },
  deal() { noiseBurst(0.09, 0.05, 2600); },
  flip() { noiseBurst(0.12, 0.07, 1500); tone(520, 0.08, 'triangle', 0.05, 0.02, 760); },
  play() { noiseBurst(0.07, 0.09, 900); tone(220, 0.1, 'triangle', 0.1, 0, 160); },
  hit(big = false) {
    noiseBurst(0.16, big ? 0.16 : 0.1, 420);
    tone(big ? 110 : 150, 0.22, 'sawtooth', big ? 0.12 : 0.07, 0, 55);
  },
  shield() { tone(392, 0.18, 'sine', 0.1); tone(587, 0.22, 'sine', 0.08, 0.05); },
  poison() { tone(330, 0.25, 'sine', 0.08, 0, 196); tone(247, 0.3, 'sine', 0.06, 0.08, 147); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'sine', 0.07, i * 0.07)); },
  draw() { noiseBurst(0.08, 0.05, 3200); },
  energy() { tone(880, 0.14, 'triangle', 0.08, 0, 1320); },
  chain(step = 1) { tone(440 + step * 110, 0.16, 'triangle', 0.09); tone(660 + step * 110, 0.18, 'sine', 0.06, 0.05); },
  denied() { tone(180, 0.14, 'square', 0.05); tone(150, 0.16, 'square', 0.05, 0.09); },
  turn() { tone(587, 0.14, 'triangle', 0.08); tone(880, 0.2, 'triangle', 0.08, 0.09); },
  boon() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.26, 'sine', 0.08, i * 0.09)); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.34, 'triangle', 0.1, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'sine', 0.1, i * 0.18)); },
};
