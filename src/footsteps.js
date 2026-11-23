// Footsteps, made on the fly with the Web Audio API (no sound files): every surface has its
// own recipe of a filtered noise burst (the scuff) and a low thump (the heel), and tiled
// rooms add a short echo. Each step varies a little in pitch and loudness.
//
//   grass     soft swish            asphalt   hard, dull tap
//   pavement  crisp tap on slabs    dirt      gritty crunch
//   wood      hollow knock (creaks) tile      sharp click with a room echo
//   concrete  hard tap with an echo

const RECIPES = {
  grass: { noise: { type: 'bandpass', freq: 2600, q: 0.6, decay: 0.12, gain: 0.22 }, thump: { freq: 90, decay: 0.05, gain: 0.12 } },
  asphalt: { noise: { type: 'bandpass', freq: 1500, q: 0.9, decay: 0.035, gain: 0.3 }, thump: { freq: 120, decay: 0.05, gain: 0.35 } },
  pavement: { noise: { type: 'highpass', freq: 1800, q: 0.7, decay: 0.03, gain: 0.3 }, thump: { freq: 140, decay: 0.045, gain: 0.32 } },
  dirt: { noise: { type: 'bandpass', freq: 1100, q: 0.8, decay: 0.09, gain: 0.32, grains: 5 }, thump: { freq: 80, decay: 0.06, gain: 0.2 } },
  wood: { noise: { type: 'bandpass', freq: 700, q: 1.2, decay: 0.04, gain: 0.16 }, thump: { freq: 190, decay: 0.11, gain: 0.45 }, creak: 0.12 },
  tile: { noise: { type: 'highpass', freq: 3000, q: 0.7, decay: 0.025, gain: 0.32 }, thump: { freq: 160, decay: 0.035, gain: 0.3 }, echo: 0.22 },
  concrete: { noise: { type: 'bandpass', freq: 2000, q: 0.8, decay: 0.03, gain: 0.3 }, thump: { freq: 130, decay: 0.05, gain: 0.35 }, echo: 0.3 },
};

export function createFootsteps() {
  let ctx = null;
  let noise = null;
  let out = null;
  let echoIn = null;

  function ready() {
    if (ctx) return ctx;
    ctx = new AudioContext();
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noise = buffer;
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(ctx.destination);
    // A short slap-back echo for hard rooms
    echoIn = ctx.createGain();
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.07;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 3500;
    echoIn.connect(delay).connect(damp).connect(feedback).connect(delay);
    damp.connect(out);
    return ctx;
  }
  addEventListener('keydown', ready, { once: true });
  addEventListener('pointerdown', ready, { once: true });

  // One step on `material`; loudness ~0.6 walking .. 1 running
  function step(material, loudness = 0.7) {
    if (!ctx) return;
    const r = RECIPES[material] ?? RECIPES.grass;
    const t = ctx.currentTime;
    const vary = 0.9 + Math.random() * 0.2;
    const level = loudness * (0.85 + Math.random() * 0.3);
    const dest = ctx.createGain();
    dest.gain.value = level;
    dest.connect(out);
    if (r.echo) {
      const send = ctx.createGain();
      send.gain.value = r.echo;
      dest.connect(send).connect(echoIn);
    }

    // The scuff: noise through a filter (dirt: several little grains)
    const grains = r.noise.grains ?? 1;
    for (let g = 0; g < grains; g++) {
      const at = t + (grains > 1 ? Math.random() * 0.06 : 0);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = r.noise.type;
      filter.frequency.value = r.noise.freq * vary * (grains > 1 ? 0.7 + Math.random() * 0.6 : 1);
      filter.Q.value = r.noise.q;
      const env = ctx.createGain();
      const peak = r.noise.gain / Math.sqrt(grains);
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(peak, at + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, at + r.noise.decay * (grains > 1 ? 0.5 : 1));
      src.connect(filter).connect(env).connect(dest);
      src.start(at, Math.random() * 0.8, r.noise.decay + 0.05);
    }

    // The heel: a short low thump falling in pitch
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(r.thump.freq * vary, t);
    osc.frequency.exponentialRampToValueAtTime(r.thump.freq * 0.6 * vary, t + r.thump.decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(r.thump.gain, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + r.thump.decay);
    osc.connect(env).connect(dest);
    osc.start(t);
    osc.stop(t + r.thump.decay + 0.02);

    // Old floorboards creak now and then
    if (r.creak && Math.random() < r.creak) {
      const c = ctx.createOscillator();
      c.type = 'sawtooth';
      const f = 300 + Math.random() * 250;
      c.frequency.setValueAtTime(f, t + 0.03);
      c.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.4), t + 0.3);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 6;
      const ce = ctx.createGain();
      ce.gain.setValueAtTime(0.0001, t + 0.03);
      ce.gain.linearRampToValueAtTime(0.05, t + 0.1);
      ce.gain.linearRampToValueAtTime(0.0001, t + 0.32);
      c.connect(bp).connect(ce).connect(dest);
      c.start(t + 0.03);
      c.stop(t + 0.35);
    }
  }

  return { step };
}
