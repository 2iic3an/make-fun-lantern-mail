// audio.js — a fully synthesized sound bank: radial engine, slipstream,
// ring chime, touchdown thump, stall horn. No audio files, no network.

export function createAudio() {
  let ctx = null, master = null, engine = null, wind = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth';
    const oscB = ctx.createOscillator(); oscB.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    const engineGain = ctx.createGain(); engineGain.gain.value = 0;
    oscA.connect(engineFilter); oscB.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    oscA.start(); oscB.start();
    engine = { oscA, oscB, filter: engineFilter, gain: engineGain };

    // Slipstream: looped noise through a bandpass, loudness follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.start();
    wind = { filter: windFilter, gain: windGain };
    return true;
  }

  function tone(freq, dur, type = 'sine', gain = 0.22, slideTo = null, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  return {
    unlock: ensure,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    // Called every frame while flying.
    update(f) {
      if (!ctx || !engine) return;
      const t = ctx.currentTime;
      const rpm = f.engineOn ? 52 + f.throttle * 88 : 0;
      engine.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
      engine.oscB.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
      engine.filter.frequency.setTargetAtTime(320 + f.throttle * 760, t, 0.1);
      engine.gain.gain.setTargetAtTime(f.engineOn ? 0.05 + f.throttle * 0.11 : 0, t, 0.1);
      wind.gain.gain.setTargetAtTime(Math.min(0.16, f.speed / 900), t, 0.15);
      wind.filter.frequency.setTargetAtTime(420 + f.speed * 9, t, 0.15);
    },
    ringLit(accuracy) {
      tone(880, 0.5, 'sine', 0.24);
      tone(1318, 0.65, 'sine', 0.2, null, 0.09);
      if (accuracy > 0.8) tone(1760, 0.8, 'sine', 0.18, null, 0.18);
    },
    thump(hard) { tone(hard ? 70 : 95, 0.32, 'sine', 0.4, 42); },
    scrape() { tone(220, 0.4, 'sawtooth', 0.12, 90); },
    stallHorn() { tone(1244, 0.22, 'square', 0.07); },
    fanfare() {
      [523, 659, 784, 1046].forEach((n, i) => tone(n, 0.7, 'triangle', 0.22, null, i * 0.14));
    },
    crash() { tone(140, 1.1, 'sawtooth', 0.3, 36); },
  };
}
