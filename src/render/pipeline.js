import * as THREE from 'three/webgpu';
import { pass, renderOutput, screenUV, builtinAOContext, vec3, vec4, float, mix, smoothstep, luminance, Fn, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

/**
 * Post-processing chain:
 *   depth pre-pass -> GTAO ambient occlusion (contact shadows under ferns, at trunk bases)
 *   -> scene pass lit with that AO -> gentle bloom on bright sky gaps -> colour grade + vignette
 *   -> tone mapping (renderer.toneMapping) and sRGB output.
 */
export const grading = {
  saturation: uniform(0.88),
  warmth: uniform(0.0),       // -1 cooler .. +1 warmer
  vignette: uniform(0.28),
  contrast: uniform(1.06),
};

const grade = Fn(([input]) => {
  const c = input.rgb;
  const l = luminance(c);
  let col = mix(vec3(l), c, grading.saturation);
  col = col.mul(vec3(float(1).add(grading.warmth.mul(0.05)), 1.0, float(1).sub(grading.warmth.mul(0.06))));
  col = col.sub(0.18).mul(grading.contrast).add(0.18).max(0);
  const d = screenUV.sub(0.5).length();
  const edge = smoothstep(0.3, 0.85, d);                              // 0 centre -> 1 corners
  return vec4(col.mul(float(1).sub(grading.vignette.mul(edge))), 1);
});

export function createPipeline(renderer, scene, camera, opts) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const state = { ...opts, aoNode: null };

  const build = () => {
    const scenePass = pass(scene, camera);
    if (state.ao) {
      // Depth-only pre-pass; AO rebuilds smooth normals from depth, so fine texture normals
      // (ground blends, bark) don't print contour lines into the occlusion.
      const pre = pass(scene, camera);
      pre.transparent = false;
      const aoPass = ao(pre.getTextureNode('depth'), null, camera);
      aoPass.resolutionScale = 0.5;   // half resolution: about half the cost, still soft and clean
      aoPass.radius.value = 0.6;
      aoPass.thickness.value = 0.5;
      aoPass.distanceFallOff.value = 0.6;
      state.aoNode = aoPass;
      scenePass.contextNode = builtinAOContext(aoPass.getTextureNode().sample(screenUV).r);
    }
    let color = scenePass.getTextureNode();
    if (state.debugAO && state.aoNode) { pipeline.outputNode = vec4(vec3(state.aoNode.getTextureNode().sample(screenUV).r), 1); pipeline.needsUpdate = true; return; }
    if (state.bloom) color = color.add(bloom(color, 0.12, 0.35, 0.92));
    const graded = state.grade ? grade(color) : color;
    if (state.fxaa) {
      // FXAA (cheap edge smoothing for Lite) works on the final, tone-mapped image.
      pipeline.outputColorTransform = false;
      // FXAA keeps a brightness value in alpha; force alpha to 1 so dark areas don't turn see-through.
      pipeline.outputNode = vec4(fxaa(renderOutput(graded)).rgb, 1);
    } else {
      pipeline.outputColorTransform = true;
      pipeline.outputNode = graded;
    }
    pipeline.needsUpdate = true;
  };
  build();

  return {
    render: () => pipeline.render(),
    set(key, value) { state[key] = value; build(); },
    get state() { return state; },
  };
}
