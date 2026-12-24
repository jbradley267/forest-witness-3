import { Vector3 } from 'three/webgpu';
import { uniform, time, sin, vec2, vec3, float, attribute, positionLocal, positionView, smoothstep, Fn } from 'three/tsl';

// One breeze for the whole grove; the Inspector can change its strength.
export const windStrength = uniform(1.0);
export const windDir = uniform(new Vector3(0.8, 0, 0.6).normalize());
// Oscar's position: ferns and grass part around him as he pushes through.
export const pushPos = uniform(new Vector3(0, -100, 0));

/** Fade factor for leaves right in front of the camera (they'd otherwise fill the screen as a big green smear). */
export const nearFade = () => smoothstep(0.45, 1.1, positionView.z.negate());

/**
 * Sway for instanced vegetation. Each instance carries aWind = (baseY, phase, flex):
 * height above its base decides how far it bends, so roots stay put and tips move.
 * (Instancing is applied before positionNode, so positionLocal is already in grove space.)
 */
export const windSway = (reach = 1.0, speed = 1.0) => Fn(() => {
  const w = attribute('aWind', 'vec3');
  const h = positionLocal.y.sub(w.x).max(0);
  const bend = smoothstep(0, reach, h).mul(h.div(reach).min(3));
  const t = time.mul(speed).add(w.y);
  const gust = sin(t.mul(0.6)).mul(0.5).add(0.6);
  const sway = sin(t.mul(1.7).add(positionLocal.x.mul(0.15))).mul(0.6).add(sin(t.mul(3.1)).mul(0.25));
  const amt = bend.mul(sway).mul(gust).mul(w.z).mul(windStrength).mul(float(0.08 * reach));
  // push: leaves near Oscar lean away from him and flatten a little
  const away = vec2(positionLocal.x.sub(pushPos.x), positionLocal.z.sub(pushPos.z));
  const dist = away.length().max(0.001);
  const push = smoothstep(float(0.85), float(0.15), dist).mul(smoothstep(0, reach, h));
  const lean = away.div(dist).mul(push).mul(0.45 * reach);
  return positionLocal.add(windDir.mul(amt)).add(vec3(lean.x, amt.abs().mul(-0.15).sub(push.mul(0.3 * reach)), lean.y));
})();
