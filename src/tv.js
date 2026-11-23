import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

// The apartment TV plays a YouTube video.
//
// A YouTube video can't be drawn into WebGL (other sites' videos are off limits to the
// canvas), so the real YouTube player (an <iframe>) sits *behind* the game canvas, placed
// in 3D with CSS3DRenderer so it lines up exactly with the TV screen. After the game frame
// is drawn, a see-through hole is cut in the canvas where the screen is visible: first the
// things that could be in front of it (the apartment, the floors above, you and the bike:
// layer OCCLUDERS) are drawn into the depth buffer only, then the screen is drawn on top
// with alpha 0 wherever it isn't hidden behind them. So walls and people still cover it.
//
// The player is only created while the TV is on and you're inside, so the sound stops when
// you leave (and browsers allow sound because you've already pressed keys by then).

const OCCLUDERS = 1;
const HOLE = 2;
const PX = 1280; // iframe size in CSS pixels, scaled down to the screen's size in meters

export function createTv(renderer, scene, camera, { screen, videoId, occluders, isOn }) {
  // Things that can be in front of the screen
  for (const o of occluders) o.traverse((c) => c.layers.enable(OCCLUDERS));

  // The hole: the screen's own shape, drawn as transparent black
  screen.geometry.computeBoundingBox();
  const size = screen.geometry.boundingBox.getSize(new THREE.Vector3());
  const hole = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({
    color: 0x000000, opacity: 0, blending: THREE.NoBlending, depthWrite: false, toneMapped: false,
  }));
  hole.layers.set(HOLE);
  screen.parent.add(hole);
  hole.position.copy(screen.position);
  hole.quaternion.copy(screen.quaternion);

  // The YouTube player, in its own CSS "scene" lined up with the screen
  const css = new CSS3DRenderer();
  css.setSize(innerWidth, innerHeight);
  Object.assign(css.domElement.style, { position: 'fixed', top: '0', left: '0', zIndex: '0', pointerEvents: 'none' });
  document.body.prepend(css.domElement);
  Object.assign(renderer.domElement.style, { position: 'relative', zIndex: '1' });
  const cssScene = new THREE.Scene();
  const holder = document.createElement('div');
  Object.assign(holder.style, { width: `${PX}px`, height: `${Math.round(PX * (size.y / size.x))}px`, background: '#000' });
  const panel = new CSS3DObject(holder);
  panel.scale.setScalar(size.x / PX);
  cssScene.add(panel);
  let iframe = null;

  // Makes sure every pixel of the canvas is opaque (only the hole is see-through)
  const opaque = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, // keep the colors
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor, // set alpha to 1
    depthTest: false, depthWrite: false,
  }));
  opaque.frustumCulled = false;
  const opaqueScene = new THREE.Scene();
  opaqueScene.add(opaque);
  const flatCamera = new THREE.OrthographicCamera();
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });

  let playing = false;

  function setPlaying(on) {
    if (on === playing) return;
    playing = on;
    if (on) {
      iframe = document.createElement('iframe');
      const params = new URLSearchParams({
        autoplay: '1', loop: '1', playlist: videoId, controls: '0', rel: '0', modestbranding: '1', playsinline: '1',
      });
      iframe.src = `https://www.youtube.com/embed/${videoId}?${params}`;
      iframe.allow = 'autoplay; encrypted-media';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      Object.assign(iframe.style, { width: '100%', height: '100%', border: '0' });
      holder.appendChild(iframe);
    } else {
      iframe?.remove();
      iframe = null;
    }
    css.domElement.style.display = on ? 'block' : 'none';
  }
  setPlaying(false);

  // Call after the game frame is on the canvas
  function render() {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(opaqueScene, flatCamera);

    setPlaying(isOn());
    if (playing) {
      screen.updateWorldMatrix(true, false);
      screen.getWorldPosition(panel.position);
      screen.getWorldQuaternion(panel.quaternion);
      css.render(cssScene, camera);

      // Depth of whatever could be in front, then the hole where the screen shows
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      const background = scene.background;
      scene.background = null;
      renderer.clearDepth();
      scene.overrideMaterial = depthOnly;
      camera.layers.set(OCCLUDERS);
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      camera.layers.set(HOLE);
      renderer.render(scene, camera);
      camera.layers.set(0);
      scene.background = background;
      renderer.shadowMap.autoUpdate = shadows;
    }
    renderer.autoClear = autoClear;
  }

  return {
    render,
    setSize: (w, h) => css.setSize(w, h),
  };
}
