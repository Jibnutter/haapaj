import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Post-processing for a more realistic look:
//   ambient occlusion (GTAO): soft contact shadows in corners, under things and where
//     walls meet the ground
//   bloom: bright things (lamps, lit windows, the sun) glow, more so at night
//   output: filmic tone mapping (renderer.toneMapping) and sRGB
// The scene renders into a multisampled HDR target so edges stay antialiased.
export function createPostProcessing(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);

  composer.addPass(new RenderPass(scene, camera));

  const ao = new GTAOPass(scene, camera, size.x, size.y);
  ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.5, thickness: 2, scale: 1.2, samples: 12 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  ao.blendIntensity = 0.9;
  // Sprites (smoke) aren't solid: leave them out of the AO's depth and normals, like the
  // pass already does with lines and points (rain), or they cast dark halos
  const hideLinesAndPoints = ao._overrideVisibility.bind(ao);
  ao._overrideVisibility = () => {
    hideLinesAndPoints();
    scene.traverse((o) => {
      if (o.isSprite && o.visible) {
        o.visible = false;
        ao._visibilityCache.push(o);
      }
    });
  };
  composer.addPass(ao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.25, 0.5, 0.92);
  composer.addPass(bloom);

  composer.addPass(new OutputPass());

  return {
    render: () => composer.render(),
    setSize(width, height) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
    },
    // night: 0 (day) .. 1 (night). Lights glow more in the dark.
    setNight(night) {
      bloom.strength = 0.2 + night * 0.45;
      bloom.threshold = 0.95 - night * 0.25;
    },
  };
}
