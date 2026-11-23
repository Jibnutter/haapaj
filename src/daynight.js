import * as THREE from 'three';

// Day and night cycle: moves the sun and moon, colors the sky, fog and light, and tells
// the rest of the world how dark it is (0 = day, 1 = night) so lights can come on.
//
// One full day takes DAY_LENGTH real seconds. Hold T to fast-forward.

const DAY_LENGTH = 8 * 60; // s for 24 game hours (1 game hour = 20 s)
const START_HOUR = 15;
const FAST_FORWARD = 40; // x speed while T is held
const SKY_RADIUS = 900;

const C = (hex) => new THREE.Color(hex);
const SKY = {
  dayTop: C(0x3d7fd6), dayHorizon: C(0xb5d9f2),
  nightTop: C(0x02040d), nightHorizon: C(0x0b1428),
  sunsetTop: C(0x4a5a9a), sunsetHorizon: C(0xf08a4b),
};
const SUN_LOW = C(0xffa860);
const SUN_HIGH = C(0xfff5e8);
const MOON = C(0x9db4ff);

// sun, hemi: the world's DirectionalLight (casts shadows) and HemisphereLight.
// renderer: used to turn the sky into the scene's environment map (reflections and
// soft light from the whole sky on every MeshStandardMaterial).
export function createDayNight(scene, { sun, hemi }, renderer) {
  // overcast: 0 clear .. 1 grey rainy sky (dimmer sun, closer haze); flash: lightning (0..1)
  const state = { hour: START_HOUR, day: 1, night: 0, fast: false, overcast: 0, flash: 0 };
  let envOvercast = 0;

  addEventListener('keydown', (e) => { if (e.code === 'KeyT') state.fast = true; });
  addEventListener('keyup', (e) => { if (e.code === 'KeyT') state.fast = false; });
  addEventListener('blur', () => { state.fast = false; });

  // Sky dome with a gradient, sun disc and glow, and moon disc
  const skyUniforms = {
    topColor: { value: new THREE.Color() },
    horizonColor: { value: new THREE.Color() },
    groundColor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() },
    moonDir: { value: new THREE.Vector3() },
    sunColor: { value: new THREE.Color() },
    sunVisible: { value: 1 },
    moonVisible: { value: 0 },
    desaturate: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(SKY_RADIUS, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor, horizonColor, groundColor, sunDir, moonDir, sunColor;
        uniform float sunVisible, moonVisible, desaturate;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float up = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(up, 0.55));
          if (d.y < 0.0) col = mix(horizonColor * 0.85, groundColor, smoothstep(0.0, 0.2, -d.y));
          float s = max(dot(d, sunDir), 0.0);
          col += sunColor * sunVisible * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.35);
          float m = max(dot(d, moonDir), 0.0);
          col += vec3(0.85, 0.9, 1.0) * moonVisible * (pow(m, 2500.0) * 3.0 + pow(m, 40.0) * 0.05);
          col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), desaturate);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  // Drawn after everything solid, so its shader only runs where the sky is actually visible
  sky.renderOrder = 1000;
  sky.frustumCulled = false;
  scene.add(sky);

  // Stars, fading in at night
  const starPositions = [];
  for (let i = 0; i < 1500; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y) * 0.95 + 0.05;
    v.normalize().multiplyScalar(SKY_RADIUS * 0.95);
    starPositions.push(v.x, v.y, v.z);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // Environment map: the same sky, rendered into a blurred cube map now and then (often
  // enough to follow sunsets, rarely enough to cost nothing)
  // Its colors are toned down, like daylight bounced off streets and walls, so shade isn't
  // too blue.
  const envScene = new THREE.Scene();
  const envMaterial = sky.material.clone();
  envMaterial.uniforms = { ...skyUniforms, desaturate: { value: 0.55 } };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), envMaterial));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  let envHour = -1;
  let envClock = 0;
  function updateEnvironment(dt) {
    envClock += dt;
    const changed = Math.abs(state.hour - envHour) >= 0.1 || Math.abs(state.overcast - envOvercast) > 0.04;
    if (envHour >= 0 && (!changed || envClock < 0.25)) return;
    envHour = state.hour;
    envOvercast = state.overcast;
    envClock = 0;
    const next = pmrem.fromScene(envScene, 0.04, 1, SKY_RADIUS * 2);
    envTarget?.dispose();
    envTarget = next;
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.45;
  }

  scene.fog = new THREE.Fog(0xffffff, 120, 480);
  scene.background = null;

  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const top = new THREE.Color();
  const horizon = new THREE.Color();
  const tmp = new THREE.Color();
  const SHADOW_DISTANCE = 80;

  // focus: where the player is (the shadow area follows it); cameraPos: for the sky dome
  function update(dt, focus, cameraPos) {
    state.hour += (dt / DAY_LENGTH) * 24 * (state.fast ? FAST_FORWARD : 1);
    if (state.hour >= 24) {
      state.hour -= 24;
      state.day++;
    }

    // Sun rises in the east (+x), is high in the south (+z) at noon, sets in the west.
    // The moon is on the opposite side.
    const a = ((state.hour - 6) / 24) * Math.PI * 2;
    sunDir.set(Math.cos(a), Math.sin(a) * 0.85, 0.45).normalize();
    moonDir.set(-Math.cos(a), -Math.sin(a) * 0.85, 0.45).normalize();
    const elevation = sunDir.y;

    const day = smoothstep(-0.08, 0.25, elevation);
    const sunset = Math.max(0, 1 - Math.abs(elevation - 0.02) / 0.2);
    state.night = 1 - smoothstep(-0.12, 0.06, elevation);

    // Sky and fog colors
    top.copy(SKY.nightTop).lerp(SKY.dayTop, day).lerp(SKY.sunsetTop, sunset * 0.45);
    horizon.copy(SKY.nightHorizon).lerp(SKY.dayHorizon, day).lerp(SKY.sunsetHorizon, sunset * 0.75);
    // Overcast: a flat grey sky, a bit brighter toward the horizon, darker at night
    const oc = state.overcast;
    if (oc > 0) {
      const grey = 0.12 + 0.5 * day;
      top.lerp(tmp.setRGB(grey * 0.78, grey * 0.82, grey * 0.88), oc);
      horizon.lerp(tmp.setRGB(grey * 1.05, grey * 1.08, grey * 1.12), oc);
    }
    if (state.flash > 0) { // lightning lights up the clouds
      top.lerp(tmp.setRGB(0.85, 0.88, 1), state.flash * 0.8);
      horizon.lerp(tmp.setRGB(0.9, 0.92, 1), state.flash * 0.8);
    }
    skyUniforms.topColor.value.copy(top);
    skyUniforms.horizonColor.value.copy(horizon);
    skyUniforms.groundColor.value.set(0x05070a).lerp(tmp.set(0x3a4433), day);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.moonDir.value.copy(moonDir);
    skyUniforms.sunColor.value.copy(SUN_LOW).lerp(SUN_HIGH, smoothstep(0, 0.4, elevation));
    skyUniforms.sunVisible.value = smoothstep(-0.06, 0.02, elevation) * (1 - oc); // hidden behind clouds
    skyUniforms.moonVisible.value = state.night;
    scene.fog.color.copy(horizon);
    scene.fog.near = (120 - state.night * 60) * (1 - 0.7 * oc);
    scene.fog.far = (480 - state.night * 200) * (1 - 0.45 * oc);
    starMat.opacity = state.night;
    sky.position.copy(cameraPos);
    stars.position.copy(cameraPos);

    // The shadow-casting light is the sun by day and the (much dimmer) moon by night
    const sunStrength = 3.2 * smoothstep(-0.04, 0.18, elevation) * (1 - 0.82 * oc);
    const moonStrength = 0.35 * state.night;
    const useSun = sunStrength >= moonStrength;
    const dir = useSun ? sunDir : moonDir;
    sun.color.copy(useSun ? tmp.copy(SUN_LOW).lerp(SUN_HIGH, smoothstep(0, 0.35, elevation)) : MOON);
    sun.intensity = Math.max(sunStrength, moonStrength);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(dir, SHADOW_DISTANCE);

    // Light from the whole sky: mostly the environment map now, the hemisphere light
    // just adds a bit of bounce from the ground
    updateEnvironment(dt);
    hemi.intensity = 0.1 + 0.2 * day + oc * 0.25 * day + state.flash * 2.5; // soft grey daylight under clouds, lightning
    hemi.color.copy(top).lerp(horizon, 0.5).lerp(SUN_HIGH, 0.3 * day);
    hemi.groundColor.set(0x1c2430).lerp(tmp.set(0x4a6b3a), day);

    return state.night;
  }

  return { update, state };
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
