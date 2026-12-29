import * as T from 'three';
import type { RiftCast } from '../../../server/shared/rift';

// One draw for two flares and their expanding wavefronts. Place the centres in
// the animated hands' frame, then billboard only the light (never the player).
export class RiftAura {
  readonly palms = [new T.Vector3(), new T.Vector3()];
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private bones = new WeakMap<T.Object3D, (T.Object3D | undefined)[]>();
  constructor() {
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1],
        3,
      ),
    );
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const mat = new T.ShaderMaterial({
      uniforms: { palms: { value: this.palms }, clock: { value: 0 }, energy: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform vec3 palms[2]; uniform float energy;
        varying vec2 uvp; varying float hand;
        void main(){
          hand=position.z; uvp=position.xy;
          vec4 p=modelViewMatrix*vec4(palms[int(hand)],1.);
          p.z+=.13;
          p.xy+=uvp*(1.9+min(1.,energy)*1.05)*clamp(-p.z*.62,.15,1.);
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader: `varying vec2 uvp; varying float hand;
        uniform float clock,energy;
        void main(){
          vec2 p=uvp; float r=length(p);
          if(r>1.)discard;
          float a=atan(p.y,p.x+.00001)+hand*2.6;
          float wave=r*(1.+.063*sin(a*5.+r*4.-clock*2.)+.046*cos(a*3.+clock*3.)+.018*sin(a*11.+r*8.));
          float phase=wave*3.7-clock*1.45+hand*.17;
          float d=abs(fract(phase+.5)-.5);
          float w=.022+.024*smoothstep(0.,.8,r)+min(.035,fwidth(phase));
          float rings=(1.-smoothstep(0.,w,d)+.32*exp(-d*11.))*smoothstep(.02,.14,r)*(1.-smoothstep(.16,.97,r));
          float halo=exp(-r*10.);
          float star=exp(-r*43.)*3.3+exp(-abs(p.y)*320.-abs(p.x)*6.)+exp(-abs(p.x)*210.-abs(p.y)*16.);
          vec3 tint=mix(vec3(.22,.67,1.),vec3(.85,.73,1.),.5+.5*sin(a*2.+clock));
          vec3 col=star*vec3(1.,.97,.88)+tint*halo*.74+mix(tint,vec3(1.),.52)*rings*.71;
          gl_FragColor=vec4(col,energy*(1.-smoothstep(.91,1.,r)));
        }`,
    });
    this.mesh = new T.Mesh(geo, mat);
    this.mesh.name = 'RIFT · ondas de las manos';
    this.mesh.renderOrder = 8;
  }
  update(g: any, group: T.Group, c: RiftCast, time: number, power: number) {
    const local = !c.owner || c.owner === (g.networkManager?.playerId ?? 'self');
    const avatar = local ? g.character : g.networkManager?.remotePlayers?.get(c.owner);
    const skin = avatar?.polygonModelSkin;
    const polygon = avatar?.currentType === 'polygon',
      glb = avatar?.currentType === 'glb' ? avatar.glbModel?.model : null;
    if (glb && !this.bones.has(glb)) {
      const hands: T.Object3D[] = [];
      glb.traverse((bone: T.Object3D) => {
        if (/(rightHand|hand[_.-]?r)$/i.test(bone.name)) hands[0] = bone;
        if (/(leftHand|hand[_.-]?l)$/i.test(bone.name)) hands[1] = bone;
      });
      this.bones.set(glb, hands);
    }
    group.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      const arm = glb
        ? this.bones.get(glb)?.[i]
        : polygon
          ? i
            ? avatar.polygonModel?.polyRightArm
            : avatar.polygonModel?.polyLeftArm
          : i
            ? skin?.rightArmGroup
            : skin?.leftArmGroup;
      const p = this.palms[i];
      if (arm) {
        if (!glb && !polygon && skin.heldItemMesh?.parent === arm) skin.heldItemMesh.getWorldPosition(p);
        else arm.localToWorld(p.set(0, glb ? 0 : polygon ? -0.58 : -0.54, 0));
        group.worldToLocal(p);
      } else p.set(i ? 0.61 : -0.61, c.y - group.position.y + 1.12, -3.25);
    }
    this.mesh.visible = power > 0.002;
    this.mesh.material.uniforms.energy.value = power * (0.97 + 0.06 * Math.sin(time * 22));
    this.mesh.material.uniforms.clock.value = time;
  }
}
