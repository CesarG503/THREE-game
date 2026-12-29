import R from '@dimforge/rapier3d-compat';
import * as T from 'three';
import {
  aimVortex,
  flightPoint,
  MIN_CHARGE,
  type Vortex,
  type VortexOptions,
} from '../../../server/shared/vortex';

const axis = new T.Vector3(0, 0, 1);
const down = new T.Vector3(0, -1, 0);
const flags = R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.ONLY_FIXED;

// A single surface decal, including the warning radius, aligned to the picked face.
export class VortexTarget {
  private path = new T.Line(
    new T.BufferGeometry(),
    new T.LineDashedMaterial({
      color: 0xffedb4,
      dashSize: 0.44,
      gapSize: 0.28,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  private pathPoint = new T.Vector3();
  private prev = new T.Vector3();
  readonly point = new T.Vector3();
  private normal = new T.Vector3();
  private direction = new T.Vector3();
  private marker = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { age: { value: 0 }, size: { value: 1 } },
      vertexShader: `varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float age,size;
    float ring(float d,float r,float w){return 1.-smoothstep(w,w+fwidth(d)*1.35,abs(d-r));}
    void main(){
      float d=length(v),a=atan(v.y,v.x);
      float ticks=step(.38,cos(36.*a-age*.84));
      float sweep=fract(age*.65);
      float rim=ring(d,.974,.004)+ticks*ring(d,.952,.009);
      float core=ring(d*size,1.25,.055)+step(.1,cos(4.*a+age*2.))*ring(d*size,1.68,.09);
      float glow=exp(-d*size*1.8);
      float pulse=ring(d,sweep,.004)*(1.-sweep);
      float alpha=.87*rim+.98*core+.76*pulse+glow+.082*(1.-smoothstep(.9,1.,d));
      if(alpha<.01)discard;
      gl_FragColor=vec4(mix(vec3(1.,.33,.055),vec3(1.,.99,.77),clamp(core+glow,0.,1.)),min(.96,alpha));
    }`,
    }),
  );
  constructor(private g: any) {
    this.marker.name = 'Destino · Vórtice astral';
    this.marker.userData.ignorePlacementRaycast = true;
    this.marker.raycast = () => {};
    this.marker.material.forceSinglePass = true;
    this.marker.visible = false;
    this.marker.renderOrder = 9;
    this.path.geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(33 * 3), 3).setUsage(T.DynamicDrawUsage),
    );
    this.path.geometry.setAttribute(
      'lineDistance',
      new T.BufferAttribute(new Float32Array(33), 1).setUsage(T.DynamicDrawUsage),
    );
    this.path.visible = false;
    this.path.frustumCulled = false;
    this.path.userData.ignorePlacementRaycast = true;
    this.path.raycast = () => {};
    g.sceneManager.scene.add(this.marker, this.path);
  }
  pick(dx: number, dz: number, o: VortexOptions) {
    const g = this.g,
      camera = g.sceneManager.camera,
      p = g.character.getPosition();
    const dir = camera.getWorldDirection(this.direction);
    const ray = new R.Ray(camera.position, dir);
    const hit = g.world.castRayAndGetNormal(
      ray,
      o.range + camera.position.distanceTo(p),
      false,
      flags,
      undefined,
      g.character.collider,
    );
    if (hit) {
      this.point.copy(ray.pointAt(hit.timeOfImpact));
      this.normal.copy(hit.normal);
    }
    if (
      !hit ||
      Math.hypot(this.point.x - p.x, this.point.z - p.z) > o.range ||
      this.point.y > p.y + 25 ||
      this.point.y < p.y - 31
    ) {
      const len = Math.hypot(dir.x, dir.z);
      // Looking over the horizon: step back from maximum reach to find solid ground.
      const floor = new R.Ray({ x: p.x, y: p.y + 12, z: p.z }, down);
      this.normal.set(0, 1, 0);
      for (let i = 4; i >= 1; i--) {
        const d = o.range * i * 0.25;
        const x = p.x + d * (len > 0.001 ? dir.x / len : dx),
          z = p.z + d * (len > 0.001 ? dir.z / len : dz);
        floor.origin.x = x;
        floor.origin.z = z;
        const under = g.world.castRayAndGetNormal(floor, 54, false, flags, undefined, g.character.collider);
        this.point.set(x, under ? floor.pointAt(under.timeOfImpact).y : g.rifts.surfaceY(x, z), z);
        if (under) {
          this.normal.copy(under.normal);
          break;
        }
      }
    }
    return this.point;
  }
  show(v: Vortex, now: number) {
    aimVortex(v, this.pick(v.dx, v.dz, v.options));
    this.point.set(v.origin.x + v.dx * v.distance, v.landingY, v.origin.z + v.dz * v.distance);
    const launch = Math.max(v.stamp + MIN_CHARGE, now);
    const { position, lineDistance } = this.path.geometry.attributes;
    let distance = -(now - v.stamp) * 0.002;
    for (let i = 0; i < 33; i++) {
      flightPoint(v, i / 32, launch, this.pathPoint);
      if (i) distance += this.pathPoint.distanceTo(this.prev);
      position!.setXYZ(i, this.pathPoint.x, this.pathPoint.y, this.pathPoint.z);
      lineDistance!.setX(i, distance);
      this.prev.copy(this.pathPoint);
    }
    position!.needsUpdate = lineDistance!.needsUpdate = true;
    this.path.visible = true;
    const m = this.marker;
    m.visible = true;
    m.position.copy(this.point).addScaledVector(this.normal, 0.048);
    m.quaternion.setFromUnitVectors(axis, this.normal);
    m.material.uniforms.age.value = (now - v.stamp) * 0.001;
    m.material.uniforms.size.value = v.radius * 1.35;
    m.scale.setScalar((v.radius * 1.35) / 0.974);
  }
  hide() {
    this.marker.visible = false;
    this.path.visible = false;
  }
  dispose() {
    this.path.removeFromParent();
    this.path.geometry.dispose();
    this.path.material.dispose();
    this.marker.removeFromParent();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
  }
}
