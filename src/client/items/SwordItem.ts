import * as T from 'three';
import { Item } from './Item';
import type { ItemContext } from '../types';
import { SWORD_ID, skillKit, type SkillKit } from '../../../server/shared/sword';
import { impactStyles, type ImpactStyle } from '../combat/ImpactFrames';
import createSword from '../combat/vendor/lightweight-sword.js';

export type BladeStyle = ImpactStyle | 'auto' | 'none' | 'custom';
export type BladeOptions = SkillKit & {
  style: BladeStyle;
  intensity: number;
  speed: number;
  stop: number;
  primary?: string;
  ink?: string;
  beats: { style: ImpactStyle; frames: number }[];
};
export function bladeSettings(o?: Partial<BladeOptions>): BladeOptions {
  const color = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
  const num = (v: number | undefined, min: number, max: number, base: number) =>
    Number.isFinite(v) ? T.MathUtils.clamp(v!, min, max) : base;
  const beats = Array.isArray(o?.beats)
    ? o.beats
        .slice(0, 6)
        .filter((b) => b && Object.hasOwn(impactStyles, b.style))
        .map((b) => ({
          style: b.style,
          frames: Math.round(num(b.frames, 1, b.style === 'negative' ? 2 : 18, 6)),
        }))
    : [];
  const kit = skillKit(o);
  if (!o?.slots) {
    kit.slots.push({ skill: 'vortex', mode: 'off' });
    kit.keys.push('KeyV');
    kit.tuning.dash.chain = true;
  }
  return {
    ...kit,
    beats: beats.length
      ? beats
      : [
          { style: 'manga', frames: 6 },
          { style: 'critical', frames: 7 },
        ],
    style:
      o?.style && (Object.hasOwn(impactStyles, o.style) || o.style === 'none' || o.style === 'custom')
        ? o.style
        : 'auto',
    intensity: num(o?.intensity, 0, 1, 0.88),
    speed: num(o?.speed, 0.25, 2, 1),
    stop: num(o?.stop, 0, 120, 55),
    primary: color(o?.primary),
    ink: color(o?.ink),
  };
}
let model: T.Group;
function blade() {
  if (model) return model.clone();
  const sword = createSword({ primary: '#e2faff', accent: '#ffbe58', secondary: '#392853' }).group as T.Group;
  sword.position.x = -0.29;
  const core = new T.Group();
  core.add(sword);
  // A tapered inner fuller and animated filaments, all in the blade's local axes.
  const line = new T.Mesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0x1ecbff, toneMapped: false }),
  );
  line.scale.set(1.03, 0.045, 0.052);
  line.position.x = 1.4;
  core.add(line);
  const mote = new T.Mesh(
    new T.OctahedronGeometry(0.1),
    new T.MeshBasicMaterial({ color: 0x70eaff, toneMapped: false }),
  );
  mote.position.x = 0.325;
  core.add(mote);
  const glow = new T.Mesh(
    new T.PlaneGeometry(2.65, 0.74),
    new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: { t: { value: 0 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform float t;
  void main(){float x=v.x;float y=v.y-.5;float h=sin(3.14159*x);
  float a=abs(y-.18*h*sin(8.*x-t*4.));
  float k=exp(-9.*abs(y))+.67*exp(-a*90.)+exp(-60.*abs(fract(x-t*.7)-.5)-20.*abs(y));
  gl_FragColor=vec4(.14,.72,1.,h*k);}`,
    }),
  );
  glow.material.forceSinglePass = true;
  glow.position.x = 1.41;
  glow.name = 'astralGlow';
  glow.userData.skipImpactMask = true;
  core.add(glow);
  core.scale.setScalar(0.64);
  model = core;
  return core.clone();
}
export function bladeSequence(
  o: BladeOptions | undefined,
  preset: import('../combat/ImpactFrames').ImpactSequence,
) {
  if (!o || o.style === 'auto' || o.style === 'none') return preset;
  return {
    stopMs: preset.stopMs,
    beats: o.style === 'custom' ? o.beats : [{ style: o.style, frames: o.style === 'negative' ? 2 : 10 }],
  };
}
export class SwordItem extends Item {
  type = 'magic';
  equippedHand = 'right';
  blade: BladeOptions;
  constructor(options?: Partial<BladeOptions>) {
    super(SWORD_ID, 'Defensa astral', '/assets/astral-sword.svg');
    this.maxStack = 1;
    this.blade = bladeSettings(options);
  }
  clone() {
    return new SwordItem(this.blade);
  }
  use({ game, isRightClick }: ItemContext) {
    game?.blade?.pressKey(isRightClick ? 'Mouse2' : 'Mouse0');
    return false;
  }
  getDisplayMesh() {
    const m = blade();
    m.rotation.z = 0.83;
    return m;
  }
  getEquipMesh() {
    const grip = new T.Group(),
      m = blade();
    m.rotation.set(0, -Math.PI / 2, 0);
    grip.add(m);
    grip.name = 'Defensa astral';
    return grip;
  }
}
