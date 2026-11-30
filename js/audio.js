/** Short chimes for work and rest. Unlocked from the Start tap. */

let ctx;

function context() {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

export function unlockAudio() {
  const audio = context();
  return audio.resume();
}

export function audioState() {
  return ctx ? ctx.state : "none";
}

function tone(audio, freq, start, duration, gainValue) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function chime(kind) {
  const audio = context();
  if (audio.state === "suspended") {
    audio.resume().then(() => chime(kind));
    return;
  }
  const now = audio.currentTime;
  if (kind === "work") {
    tone(audio, 880, now, 0.09, 0.12);
    tone(audio, 880, now + 0.14, 0.11, 0.12);
    return;
  }
  if (kind === "rest") {
    tone(audio, 494, now, 0.22, 0.1);
    return;
  }
  if (kind === "done") {
    tone(audio, 523, now, 0.12, 0.1);
    tone(audio, 659, now + 0.13, 0.12, 0.1);
    tone(audio, 784, now + 0.26, 0.22, 0.11);
    return;
  }
  tone(audio, 440, now, 0.14, 0.07);
}
