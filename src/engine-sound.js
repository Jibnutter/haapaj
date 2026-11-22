// Engine sound for a single-cylinder 2-stroke dirt bike.
//
// A 2-stroke fires once per revolution, so the base tone is rpm / 60 Hz. The sound is
// built from a buzzy oscillator pair plus exhaust noise pulsed at the firing rate, pushed
// through distortion and a resonant "expansion chamber" filter. Off the throttle it
// misfires and pops ("ring-ding-ding").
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
    const fire = Math.max(engine.rpm, 1) / 60; // firing frequency, Hz
    const load = engine.shiftCut > 0 ? 0 : throttle;
    const rev = Math.min(engine.rpm / REDLINE, 1);
    const smooth = 0.03;

    // Louder and brighter on the gas; quieter and choppy off it
    let level = bike.running ? 0.12 + load * 0.3 + rev * 0.08 : 0;
    if (bike.running && load === 0 && engine.rpm > 3500 && Math.random() < 0.35) {
      level *= 0.25 + Math.random() * 0.5; // misfire flutter on the overrun
    }
    const attenuation = 1 / (1 + Math.max(distance - 4, 0) / 8);
    engine.level = level * attenuation;

    if (sample) {
      sample.source.playbackRate.setTargetAtTime(Math.max(engine.rpm, 300) / SAMPLE_RPM, now, smooth);
      nodes.sampleGain.gain.setTargetAtTime(engine.level * 2.2, now, smooth);
    } else {
      nodes.saw.frequency.setTargetAtTime(fire, now, smooth);
      nodes.square.frequency.setTargetAtTime(fire * 2.01, now, smooth);
      nodes.pulse.frequency.setTargetAtTime(fire, now, smooth);
      nodes.noiseFilter.frequency.setTargetAtTime(900 + fire * 8, now, smooth);
      nodes.tone.frequency.setTargetAtTime(500 + rev * 2500 + load * 2500, now, smooth);
      nodes.chamber.frequency.setTargetAtTime(700 + rev * 1600, now, smooth);
      nodes.synthGain.gain.setTargetAtTime(engine.level, now, smooth);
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

  // Shared output: distortion -> tone (low-pass) -> expansion chamber resonance
  const synthGain = ctx.createGain();
  synthGain.gain.value = 0;
  const shaper = ctx.createWaveShaper();
  shaper.curve = softClip(18);
  shaper.oversample = '2x';
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 1.2;
  const chamber = ctx.createBiquadFilter();
  chamber.type = 'peaking';
  chamber.Q.value = 3;
  chamber.gain.value = 9;
  const mix = ctx.createGain();
  mix.connect(shaper).connect(tone).connect(chamber).connect(synthGain).connect(master);

  // Buzzy tone at the firing frequency plus a slightly detuned second harmonic
  const saw = ctx.createOscillator();
  saw.type = 'sawtooth';
  const sawGain = ctx.createGain();
  sawGain.gain.value = 0.5;
  saw.connect(sawGain).connect(mix);
  const square = ctx.createOscillator();
  square.type = 'square';
  const squareGain = ctx.createGain();
  squareGain.gain.value = 0.18;
  square.connect(squareGain).connect(mix);

  // Exhaust noise, pulsed once per firing
  const noise = ctx.createBufferSource();
  noise.buffer = whiteNoise(ctx);
  noise.loop = true;
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = 'bandpass';
  noiseFilter.Q.value = 0.8;
  const noiseGain = ctx.createGain();
  noiseGain.gain.value = 0.45;
  const pulse = ctx.createOscillator(); // modulates the noise level at the firing rate
  pulse.type = 'sine';
  const pulseDepth = ctx.createGain();
  pulseDepth.gain.value = 0.45;
  pulse.connect(pulseDepth).connect(noiseGain.gain);
  noise.connect(noiseFilter).connect(noiseGain).connect(mix);

  // Pops on the overrun
  const popGain = ctx.createGain();
  popGain.gain.value = 0;
  const popFilter = ctx.createBiquadFilter();
  popFilter.type = 'lowpass';
  popFilter.frequency.value = 1800;
  noise.connect(popFilter).connect(popGain).connect(master);

  // A recording, when one is provided
  const sampleGain = ctx.createGain();
  sampleGain.gain.value = 0;
  sampleGain.connect(master);

  for (const source of [saw, square, noise, pulse]) source.start();
  return { saw, square, pulse, noiseFilter, tone, chamber, synthGain, popGain, sampleGain };
}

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
