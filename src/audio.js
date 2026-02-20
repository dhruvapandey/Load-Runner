function midiToFrequency(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

const MUSIC_MELODY = [64, 67, 71, 72, 71, 67, 64, 62, 64, 67, 69, 71, 69, 67, 64, 62];
const MUSIC_BASS = [40, 40, 43, 43, 45, 45, 43, 43];

class GameAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.enabled = true;
  }

  ensureContext() {
    if (this.context) {
      return this.context;
    }

    if (typeof window === "undefined") {
      return null;
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) {
      return null;
    }

    const context = new AudioContextCtor();
    const master = context.createGain();
    master.gain.value = 0.18;
    master.connect(context.destination);

    this.context = context;
    this.master = master;
    return context;
  }

  unlock() {
    if (!this.enabled) {
      return;
    }

    const context = this.ensureContext();
    if (!context) {
      return;
    }

    if (context.state === "suspended") {
      context.resume();
    }

    this.startMusic();
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);

    if (!this.enabled) {
      this.stopMusic();
      return;
    }

    this.unlock();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  playTone(frequency, durationMs, options = {}) {
    if (!this.enabled) {
      return;
    }

    const context = this.ensureContext();
    if (!context || !this.master) {
      return;
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = options.startAt ?? context.currentTime;
    const attack = options.attack ?? 0.01;
    const release = options.release ?? 0.08;
    const peak = options.peak ?? 0.08;

    oscillator.type = options.wave ?? "triangle";
    oscillator.frequency.setValueAtTime(frequency, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(peak, startAt + attack);
    gain.gain.linearRampToValueAtTime(0.0001, startAt + durationMs / 1000 + release);

    oscillator.connect(gain);
    gain.connect(this.master);

    oscillator.start(startAt);
    oscillator.stop(startAt + durationMs / 1000 + release + 0.02);
  }

  playSfx(type) {
    if (!this.enabled) {
      return;
    }

    this.unlock();

    const context = this.context;
    if (!context) {
      return;
    }

    const now = context.currentTime;

    if (type === "gold") {
      this.playTone(880, 60, { startAt: now, wave: "sine", peak: 0.09 });
      this.playTone(1174, 60, { startAt: now + 0.04, wave: "sine", peak: 0.08 });
      return;
    }

    if (type === "dig") {
      this.playTone(160, 90, { startAt: now, wave: "square", peak: 0.08 });
      return;
    }

    if (type === "trap") {
      this.playTone(200, 70, { startAt: now, wave: "square", peak: 0.08 });
      this.playTone(150, 80, { startAt: now + 0.07, wave: "square", peak: 0.08 });
      return;
    }

    if (type === "hit") {
      this.playTone(150, 110, { startAt: now, wave: "sawtooth", peak: 0.11 });
      this.playTone(90, 130, { startAt: now + 0.05, wave: "sawtooth", peak: 0.1 });
      return;
    }

    if (type === "respawn") {
      this.playTone(330, 80, { startAt: now, wave: "triangle", peak: 0.08 });
      this.playTone(440, 80, { startAt: now + 0.08, wave: "triangle", peak: 0.08 });
      return;
    }

    if (type === "level") {
      this.playTone(392, 70, { startAt: now, wave: "triangle", peak: 0.08 });
      this.playTone(523, 90, { startAt: now + 0.08, wave: "triangle", peak: 0.08 });
      return;
    }

    if (type === "win") {
      this.playTone(523, 80, { startAt: now, wave: "triangle", peak: 0.09 });
      this.playTone(659, 80, { startAt: now + 0.08, wave: "triangle", peak: 0.09 });
      this.playTone(784, 140, { startAt: now + 0.16, wave: "triangle", peak: 0.1 });
    }
  }

  playMusicStep() {
    if (!this.enabled) {
      return;
    }

    const context = this.context;
    if (!context) {
      return;
    }

    const melodyMidi = MUSIC_MELODY[this.musicStep % MUSIC_MELODY.length];
    const bassMidi = MUSIC_BASS[this.musicStep % MUSIC_BASS.length];
    const now = context.currentTime + 0.01;

    this.playTone(midiToFrequency(melodyMidi), 180, {
      startAt: now,
      wave: "triangle",
      peak: 0.035,
      attack: 0.01,
      release: 0.1
    });

    this.playTone(midiToFrequency(bassMidi), 220, {
      startAt: now,
      wave: "sine",
      peak: 0.025,
      attack: 0.01,
      release: 0.12
    });

    this.musicStep += 1;
  }

  startMusic() {
    if (!this.enabled || this.musicTimer) {
      return;
    }

    this.musicTimer = setInterval(() => {
      this.playMusicStep();
    }, 260);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export function createAudio() {
  return new GameAudio();
}
