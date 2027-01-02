import { MathUtils } from 'three';
import { DEFENSE_MS, RUN_MS, strike } from '../../../../server/shared/sword';
import type { SwordMotion } from '../../character/models/animations/ActionMotion';

export type Motion = 'eat' | 'strike' | 'draw' | 'cast' | 'look' | 'thrust' | 'lift' | 'place';
export const impactPhase = 0.52;
export function strokeDuration(kind: string) {
  switch (kind) {
    case 'axe':
      return 0.48;
    case 'shovel':
      return 0.46;
    case 'hoe':
      return 0.42;
    case 'pickaxe':
      return 0.38;
    case 'mace':
      return 0.55;
    default:
      return 0.34;
  }
}
const smooth = MathUtils.smoothstep;
const pulse = (t: number, start: number, peak: number, end: number) =>
  smooth(t, start, peak) * (1 - smooth(t, peak, end));

// Shared normalized motion for camera, local character and replicated poses.
// The leading edge reaches the target on the same tick as the gameplay hit.
export function actionPose(action: Motion | undefined, t: number, contact: boolean, sword?: SwordMotion) {
  let attack = action === 'strike' ? t : 0,
    side = 1,
    guard = 0,
    dash = 0;
  if (sword) {
    const { cue, age } = sword;
    if (cue.move === 'guard') guard = smooth(age, 0, 135) * (1 - smooth(age, DEFENSE_MS - 260, DEFENSE_MS));
    else if (cue.move === 'dash') dash = Math.sin(Math.PI * MathUtils.clamp(age / RUN_MS, 0, 1));
    else if (cue.move === 'barrage') {
      attack = (age % 165) / 165;
      side = Math.floor(age / 165) % 2 ? -1 : 1;
    } else {
      const { windup } = strike(cue.move, cue.step);
      attack =
        age < windup
          ? (impactPhase * age) / Math.max(1, windup)
          : impactPhase + (1 - impactPhase) * Math.min(1, (age - windup) / 300);
      side = cue.step === 2 ? -1 : 1;
    }
  }
  const wind = pulse(attack, 0, 0.27, impactPhase);
  const drive = pulse(attack, 0.24, impactPhase, contact || sword ? 0.94 : 1);
  const follow = pulse(attack, impactPhase, 0.68, 1);
  const dt = attack - impactPhase;
  const kick =
    dt > 0 && dt < 0.48
      ? Math.sin(dt * 22) * Math.exp(-dt * 7) * (1 - smooth(dt, 0.3, 0.48)) * (contact || sword ? 1 : 0.22)
      : 0;
  const bite = action === 'eat' ? smooth(t, 0, 0.22) * (1 - smooth(t, 0.81, 1)) : 0;
  const chew = bite * Math.sin(8 * Math.PI * t);
  const lift = action === 'lift' || action === 'cast' ? Math.sin(t * Math.PI) : 0;
  const thrust = action === 'thrust' ? pulse(t, 0, 0.48, 1) : 0;
  const draw = action === 'draw' ? smooth(t, 0, 0.9) : 0;
  const place = action === 'place' ? pulse(t, 0, 0.26, 0.61) - 0.29 * pulse(t, 0.52, 0.72, 1) : 0;
  return { wind, drive, follow, kick, bite, chew, lift, thrust, draw, side, guard, dash, place };
}
export type Pose = ReturnType<typeof actionPose>;
