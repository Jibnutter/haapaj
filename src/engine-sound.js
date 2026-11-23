// Engine sound for a single-cylinder 2-stroke dirt bike.
//
// A 2-stroke fires once per revolution (rpm / 60 Hz). The sound is made sample by sample
// in an AudioWorklet (TWO_STROKE below): every firing is a sharp exhaust pressure pulse
// with a raspy noise burst, which bounces around a resonant expansion-chamber pipe
// (a delay line with inverted feedback, like a real pipe's open end) and makes the
// cooling fins ring. Firing is a little uneven from shot to shot; at idle and off the
// throttle it skips beats ("4-stroking", the ring-ding-ding), and on the gas high in the
// revs the pipe comes on and the note gets hard and loud. Overrun pops are separate.
//
// If public/sounds/engine.mp3 (or .ogg / .wav) exists, that recording is looped instead
// and its pitch follows the RPM. It should be a steady engine note recorded at about
// SAMPLE_RPM; a clip that revs up and down won't loop well.

const IDLE_RPM = 1900;
const REDLINE = 11000;
const SHIFT_UP_RPM = 10300;
const SHIFT_DOWN_RPM = 4800;
// rpm per (m/s) of road speed in each gear; 5th tops out around 90 km/h
const GEARS = [1600, 1050, 760, 560, 420];
const SAMPLE_RPM = 7000;
const SAMPLE_FILES = ['/sounds/engine.mp3', '/sounds/engine.ogg', '/sounds/engine.wav'];

export function createEngineSound() {
  let ctx = null;
  let nodes = null;
  let sample = null; // { source } when a recording is used
  const engine = { rpm: IDLE_RPM, gear: 1, shiftCut: 0, running: false, level: 0 };

  // Browsers only allow audio after the player has pressed a key or clicked
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    ctx = new AudioContext();
    nodes = buildSynth(ctx);
    loadSample();
  }
  addEventListener('keydown', start);
  addEventListener('pointerdown', start);

  async function loadSample() {
    for (const url of SAMPLE_FILES) {
      try {
        const res = await fetch(url);
        // The dev server answers missing files with the HTML page, so check the type
        if (!res.ok || !(res.headers.get('content-type') || '').startsWith('audio')) continue;
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(nodes.sampleGain);
        source.start();
        sample = { source };
        nodes.synthGain.gain.value = 0;
        console.info(`Engine sound: using recording ${url}`);
        return;
      } catch {
        // try the next file
      }
    }
  }

  // bike: { speed (m/s), throttle 0..1, rearGrounded, running }, distance: camera to bike (m)
  function update(dt, bike, distance) {
    // ---- RPM and gearbox ----------------------------------------------------
    const speed = Math.abs(bike.speed);
    const throttle = bike.running ? bike.throttle : 0;
    const wheelRpm = (gear) => speed * GEARS[gear - 1];
    const freeRev = !bike.rearGrounded || speed < 2; // in the air, or clutch in at low speed

    if (!freeRev && engine.shiftCut <= 0) {
      if (engine.rpm > SHIFT_UP_RPM && engine.gear < GEARS.length && throttle > 0) {
        engine.gear++;
        engine.shiftCut = 0.12;
      } else if (engine.gear > 1 && wheelRpm(engine.gear) < SHIFT_DOWN_RPM) {
        engine.gear--;
      }
    }
    if (speed < 1) engine.gear = 1;
    engine.shiftCut = Math.max(0, engine.shiftCut - dt);

    let target;
    if (freeRev) {
      target = IDLE_RPM + throttle * (REDLINE - IDLE_RPM);
    } else {
      target = Math.max(IDLE_RPM, wheelRpm(engine.gear));
      if (engine.gear === 1 && throttle > 0) target = Math.max(target, 3500 + throttle * 2500); // clutch slip
    }
    if (!bike.running) target = 0;
    target = Math.min(target, REDLINE);
    const rate = target > engine.rpm ? (freeRev ? 22000 : 40000) : (freeRev ? 9000 : 40000);
    engine.rpm += Math.sign(target - engine.rpm) * Math.min(Math.abs(target - engine.rpm), rate * dt);

    if (!ctx || !nodes) return;

    // ---- Sound ----------------------------------------------------------------
    const now = ctx.currentTime;
    const load = engine.shiftCut > 0 ? 0 : throttle;
    const rev = Math.min(engine.rpm / REDLINE, 1);
    const smooth = 0.03;

    // Louder on the gas; quieter off it
    let level = bike.running ? 0.12 + load * 0.3 + rev * 0.08 : 0;
    if (sample && load === 0 && engine.rpm > 3500 && Math.random() < 0.35) {
      level *= 0.25 + Math.random() * 0.5; // misfire flutter on the overrun (the synth skips beats itself)
    }
    const attenuation = 1 / (1 + Math.max(distance - 4, 0) / 8);
    engine.level = level * attenuation;

    if (sample) {
      sample.source.playbackRate.setTargetAtTime(Math.max(engine.rpm, 300) / SAMPLE_RPM, now, smooth);
      nodes.sampleGain.gain.setTargetAtTime(engine.level * 2.2, now, smooth);
    } else if (nodes.engine) {
      // The pipe "comes on" in the powerband: on the gas, from about 6500 rpm up
      const powerband = load * Math.min(1, Math.max(0, (engine.rpm - 6500) / 2500));
      const p = nodes.engine.parameters;
      p.get('rpm').setTargetAtTime(Math.max(engine.rpm, 1), now, smooth);
      p.get('load').setTargetAtTime(load, now, smooth);
      p.get('pipe').setTargetAtTime(powerband, now, 0.08);
      nodes.tone.frequency.setTargetAtTime(1800 + rev * 3500 + load * 3000, now, smooth);
      nodes.synthGain.gain.setTargetAtTime(engine.level * 2.4, now, smooth);
    }

    // Exhaust pops when you chop the throttle at high revs
    if (bike.running && load === 0 && engine.rpm > 5000 && Math.random() < dt * 6) {
      const g = nodes.popGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.5 * attenuation, now);
      g.exponentialRampToValueAtTime(0.001, now + 0.06);
    }
  }

  return { update, engine };
}

function buildSynth(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.65; // keeps the loudest state (redline, full gas) just under clipping
  master.connect(ctx.destination);

  // Engine (worklet) -> tone (low-pass, opens up on the gas) -> level
  const synthGain = ctx.createGain();
  synthGain.gain.value = 0;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.7;
  tone.connect(synthGain).connect(master);
  const nodes = { tone, synthGain };
  const url = URL.createObjectURL(new Blob([TWO_STROKE], { type: 'application/javascript' }));
  ctx.audioWorklet.addModule(url).then(() => {
    nodes.engine = new AudioWorkletNode(ctx, 'two-stroke');
    nodes.engine.connect(tone);
  }).catch((err) => console.error('Engine sound worklet failed', err));

  // Pops on the overrun: short bursts of low-passed noise
  const noise = ctx.createBufferSource();
  noise.buffer = whiteNoise(ctx);
  noise.loop = true;
  const popGain = ctx.createGain();
  popGain.gain.value = 0;
  const popFilter = ctx.createBiquadFilter();
  popFilter.type = 'lowpass';
  popFilter.frequency.value = 1800;
  noise.connect(popFilter).connect(popGain).connect(master);
  noise.start();
  nodes.popGain = popGain;

  // A recording, when one is provided
  const sampleGain = ctx.createGain();
  sampleGain.gain.value = 0;
  sampleGain.connect(master);
  nodes.sampleGain = sampleGain;
  return nodes;
}

// The 2-stroke engine as an AudioWorklet processor (loaded from a string so it needs no
// extra file). Parameters: rpm, load (throttle 0..1), pipe (powerband 0..1).
const TWO_STROKE = /* js */ `
class TwoStroke extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 1900, minValue: 1, maxValue: 20000 },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1 },
      { name: 'pipe', defaultValue: 0, minValue: 0, maxValue: 1 },
    ];
  }
  constructor() {
    super();
    this.phase = 0;
    this.period = 0.03; // s between firings, jittered a little each time
    this.env = 0; // pressure pulse
    this.rasp = 0; // noise burst
    this.pipe = new Float32Array(4096);
    this.write = 0;
    this.loop = 0; // low-pass state inside the pipe loop
    this.ringA = 0; this.ringB = 0; // fin ring resonator
    this.dcIn = 0; this.dcOut = 0;
    this.skipped = false;
  }
  fire(rpm, load) {
    // Skip beats at idle and off the throttle, more at higher revs; rarely on the gas.
    // Never twice in a row, so it stays a rhythm (ring-ding, ring-ding) not silence.
    const off = load < 0.08;
    const skip = off ? (rpm < 2600 ? 0.3 : 0.55) : 0.04 * (1 - load);
    if (!this.skipped && Math.random() < skip) {
      this.skipped = true;
      return;
    }
    this.skipped = false;
    const strength = (0.45 + 0.55 * Math.max(load, off ? 0.15 : 0)) * (0.8 + Math.random() * 0.35);
    this.env = strength;
    this.rasp = strength * (0.5 + 0.5 * load);
  }
  process(inputs, outputs, parameters) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate;
    const rpmP = parameters.rpm, loadP = parameters.load, pipeP = parameters.pipe;
    for (let i = 0; i < out.length; i++) {
      const rpm = rpmP.length > 1 ? rpmP[i] : rpmP[0];
      const load = loadP.length > 1 ? loadP[i] : loadP[0];
      const pipe = pipeP.length > 1 ? pipeP[i] : pipeP[0];
      const f = rpm / 60;

      this.phase += 1 / sr;
      if (this.phase >= this.period) {
        this.phase -= this.period;
        this.period = (1 / f) * (1 + (Math.random() - 0.5) * 0.06); // a little uneven
        this.fire(rpm, load);
      }

      // Each pulse is short: a fixed few milliseconds, but never longer than ~40% of a
      // revolution, so at high revs the pulses run together into a hard buzz
      const tau = Math.min(0.0035, 0.4 / f / 4);
      const decay = Math.exp(-1 / (sr * tau));
      this.env *= decay;
      this.rasp *= Math.exp(-1 / (sr * tau * 0.6));
      const noise = Math.random() * 2 - 1;
      const excite = this.env * (0.9 + 0.25 * noise) + this.rasp * noise * 0.85;

      // Expansion chamber: delay line with inverted, low-passed feedback. Its note is
      // fixed by the pipe's length; it rings harder in the powerband.
      const pipeHz = 210 + pipe * 90;
      const len = Math.min(4095, sr / (2 * pipeHz));
      let read = this.write - len;
      if (read < 0) read += 4096;
      const r0 = Math.floor(read);
      const frac = read - r0;
      const delayed = this.pipe[r0] * (1 - frac) + this.pipe[(r0 + 1) & 4095] * frac;
      this.loop += 0.45 * (delayed - this.loop);
      const feedback = -(0.5 + 0.26 * pipe);
      const inPipe = excite + feedback * this.loop;
      this.pipe[this.write] = inPipe;
      this.write = (this.write + 1) & 4095;

      // Cooling fins ring briefly on every firing (two-pole resonator near 1.9 kHz)
      const w = 2 * Math.PI * 1900 / sr;
      const rr = 0.9965;
      const ring = excite * 0.08 + 2 * rr * Math.cos(w) * this.ringA - rr * rr * this.ringB;
      this.ringB = this.ringA;
      this.ringA = ring;

      let y = inPipe * (0.7 + 0.3 * pipe) + ring * 0.12;
      // Remove DC, then saturate like an overdriven exhaust note
      const dc = y - this.dcIn + 0.995 * this.dcOut;
      this.dcIn = y;
      this.dcOut = dc;
      out[i] = Math.tanh(dc * (1.3 + 0.8 * load + 0.4 * pipe));
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('two-stroke', TwoStroke);
`;

function softClip(k) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function whiteNoise(ctx) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
