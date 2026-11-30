export const SOUND_CATALOG = [
  { id: 'sakura_breeze', name: 'Sakura Breeze', category: 'Nature', desc: 'Gentle spring wind & soft garden chimes' },
  { id: 'brown', name: 'Brown Noise', category: 'Noise', desc: 'Deep, velvety low-frequency focus blanket' },
  { id: 'pink', name: 'Pink Noise', category: 'Noise', desc: 'Balanced 1/f spectrum for reading & recall' },
  { id: 'white', name: 'White Noise', category: 'Noise', desc: 'Crisp masking against sudden distractions' },
  { id: 'rain', name: 'Evening Rain', category: 'Nature', desc: 'Steady rainfall on a quiet windowpane' },
  { id: 'library', name: 'Library Ambience', category: 'Spaces', desc: 'Soft reading-room hush and warm air' },
  { id: 'fireplace', name: 'Fireplace', category: 'Cozy', desc: 'Warm hearth rumble with gentle crackles' },
  { id: 'lofi', name: 'Lo-Fi Study', category: 'Music', desc: 'Warm electric-piano chords & soft vinyl' },
  { id: 'forest', name: 'Forest Breeze', category: 'Nature', desc: 'Wind through pines with distant chimes' },
  { id: 'ambient', name: 'Ambient Focus', category: 'Music', desc: 'Floating harmonic pad for deep flow' },
];

class StudyAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeTracks = new Map(); // id -> { gainNode, cleanup }
    this.masterVolume = 0.65;
    this.isPlaying = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  createNoiseBuffer(type = 'white', seconds = 4) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.35;
      }
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
    } else {
      // brown noise
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.4;
      }
    }
    return buffer;
  }

  buildTrack(id, initialVol = 0.7) {
    this.ensureContext();
    const ctx = this.ctx;
    const trackGain = ctx.createGain();
    trackGain.gain.value = initialVol;
    trackGain.connect(this.masterGain);

    const stopCallbacks = [];

    const startNoiseLoop = (type, filterType, freq, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(type, 5);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;
      src.connect(filter);
      filter.connect(trackGain);
      src.start();
      stopCallbacks.push(() => {
        try { src.stop(); } catch {}
        src.disconnect();
      });
      return { src, filter };
    };

    if (id === 'sakura_breeze') {
      startNoiseLoop('pink', 'bandpass', 520, 0.5);
    } else if (id === 'brown') {
      startNoiseLoop('brown', 'lowpass', 420);
    } else if (id === 'pink') {
      startNoiseLoop('pink', 'lowpass', 1800);
    } else if (id === 'white') {
      startNoiseLoop('white', 'lowpass', 4800);
    } else if (id === 'rain') {
      startNoiseLoop('pink', 'bandpass', 1100, 0.5);
      startNoiseLoop('brown', 'lowpass', 320);
    } else if (id === 'library') {
      startNoiseLoop('brown', 'lowpass', 280);
      const { filter } = startNoiseLoop('pink', 'bandpass', 650, 0.8);
      // subtle room air modulation
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      stopCallbacks.push(() => { try { lfo.stop(); } catch {} });
    } else if (id === 'fireplace') {
      startNoiseLoop('brown', 'lowpass', 240);
      const crackleInterval = setInterval(() => {
        if (!this.isPlaying || !this.activeTracks.has('fireplace')) return;
        if (Math.random() > 0.55) return;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800 + Math.random() * 1800, ctx.currentTime);
        g.gain.setValueAtTime(0.06 * Math.random(), ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
        osc.connect(g);
        g.connect(trackGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }, 180);
      stopCallbacks.push(() => clearInterval(crackleInterval));
    } else if (id === 'forest') {
      const { filter } = startNoiseLoop('pink', 'bandpass', 720, 0.9);
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 280;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      stopCallbacks.push(() => { try { lfo.stop(); } catch {} });
    } else if (id === 'lofi') {
      // Soft vinyl bed + warm electric piano chords (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
      startNoiseLoop('pink', 'bandpass', 950, 1.1);
      const chords = [
        [174.61, 220.0, 261.63, 329.63],
        [164.81, 196.0, 246.94, 293.66],
        [146.83, 174.61, 220.0, 261.63],
        [130.81, 164.81, 196.0, 246.94],
      ];
      let step = 0;
      const playChord = () => {
        if (!this.isPlaying || !this.activeTracks.has('lofi')) return;
        const notes = chords[step % chords.length];
        step++;
        const now = ctx.currentTime;
        notes.forEach((freq) => {
          const osc = ctx.createOscillator();
          const filt = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          filt.type = 'lowpass';
          filt.frequency.value = 900;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
          osc.connect(filt);
          filt.connect(g);
          g.connect(trackGain);
          osc.start(now);
          osc.stop(now + 3.5);
        });
      };
      playChord();
      const chordTimer = setInterval(playChord, 3600);
      stopCallbacks.push(() => clearInterval(chordTimer));
    } else if (id === 'ambient') {
      const freqs = [146.83, 220.0, 277.18, 329.63]; // Dmaj7 pad
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        osc.detune.value = (idx - 1.5) * 4;
        g.gain.value = 0.045;
        osc.connect(g);
        g.connect(trackGain);
        osc.start();
        stopCallbacks.push(() => { try { osc.stop(); } catch {} });
      });
    }

    return {
      gainNode: trackGain,
      cleanup: () => {
        stopCallbacks.forEach((fn) => fn());
        trackGain.disconnect();
      },
    };
  }

  setTrack(id, active, volume = 0.7) {
    if (active) {
      if (!this.isPlaying) {
        this.isPlaying = true;
      }
      if (!this.activeTracks.has(id)) {
        const track = this.buildTrack(id, volume);
        this.activeTracks.set(id, track);
      } else {
        this.setTrackVolume(id, volume);
      }
      this.updateMediaSession();
    } else {
      const existing = this.activeTracks.get(id);
      if (existing) {
        existing.cleanup();
        this.activeTracks.delete(id);
      }
      if (this.activeTracks.size === 0) {
        this.isPlaying = false;
      }
    }
  }

  setTrackVolume(id, volume) {
    const safeVol = Number.isFinite(Number(volume)) ? Math.max(0, Math.min(1, Number(volume))) : 0.5;
    const track = this.activeTracks.get(id);
    if (track && this.ctx) {
      track.gainNode.gain.setTargetAtTime(safeVol, this.ctx.currentTime, 0.05);
    }
  }

  setMasterVolume(volume) {
    const safeVol = Number.isFinite(Number(volume)) ? Math.max(0, Math.min(1, Number(volume))) : 0.65;
    this.masterVolume = safeVol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(safeVol, this.ctx.currentTime, 0.05);
    }
  }

  pauseAll() {
    this.isPlaying = false;
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend();
    }
  }

  resumeAll(trackVolumes = {}) {
    this.ensureContext();
    this.isPlaying = true;
    for (const [id, vol] of Object.entries(trackVolumes)) {
      if (vol.active && !this.activeTracks.has(id)) {
        this.activeTracks.set(id, this.buildTrack(id, vol.volume));
      }
    }
    this.updateMediaSession();
  }

  stopAll() {
    for (const track of this.activeTracks.values()) {
      track.cleanup();
    }
    this.activeTracks.clear();
    this.isPlaying = false;
  }

  updateMediaSession() {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const names = [...this.activeTracks.keys()]
        .map((id) => SOUND_CATALOG.find((s) => s.id === id)?.name || id)
        .join(' + ');
      navigator.mediaSession.metadata = new MediaMetadata({
        title: names || 'Study Soundscape',
        artist: 'Mochi Study',
        album: 'Focus Atmosphere',
      });
    }
  }
}

export const soundEngine = new StudyAudioEngine();
