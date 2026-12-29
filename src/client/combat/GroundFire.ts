import R from '@dimforge/rapier3d-compat';
import * as T from 'three';
import simplex from './vendor/webgl-noise/noise2D.glsl?raw';
import { buildFire, fireContact, fireGrid, type FireField } from '../../../server/shared/vortexFire';
import type { Vortex } from '../../../server/shared/vortex';

// One fixed-size sweep per impact, after the new trench colliders have settled.
// Horizontal coordinates and the damage envelope are never authored here.
export function fireHeights(g: any, v: Vortex) {
  const { sites } = fireGrid(v);
  const ray = new R.Ray({ x: 0, y: v.landingY + 22, z: 0 }, { x: 0, y: -1, z: 0 });
  const heights: (number | null)[] = [];
  const encode = (y: number) => (Math.abs(y - v.landingY) <= 48 ? Math.round((y - v.landingY) * 10) : null);
  for (const { x, z } of sites) {
    ray.origin.x = x;
    ray.origin.z = z;
    const hit = g.world.castRayAndGetNormal(
      ray,
      70,
      false,
      R.QueryFilterFlags.ONLY_FIXED | R.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    if (!hit || hit.normal.y < 0.35) {
      heights.push(null, null);
      continue;
    }
    const y = ray.origin.y - hit.timeOfImpact;
    const floor = g.rifts.surfaceY(x, z);
    if (y > floor + 0.38) {
      heights.push(null, v.options.fireStructures ? encode(y) : null);
    } else heights.push(encode(y), null);
  }
  return heights;
}

// Three layers per ignition. An anchored scorch decal and a tapered turbulent
// flame share a draw with translucent plumes. No CPU particle simulation.
const vertex = `
  attribute vec4 site;
  uniform float age,life,radius,instances;
  varying vec2 v;
  varying float seed,opacity,layer,t;
  void main(){
    float index=mod(float(gl_InstanceID),instances);
    // Order the complete layer of charcoal under all the flames.
    layer=floor(float(gl_InstanceID)/instances);
    seed=fract(index*.6180339+.253);
    t=age-site.w;
    v=uv;
    opacity=smoothstep(-.04,.14,t)*(1.-smoothstep(max(0.,life-.46),life,age));
    if(opacity<.003){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 p=site.xyz;
    float r=min(radius,3.6);
    if(layer<.5){
      p.y+=.056;
      p.xz+=position.xy*radius*1.84;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      return;
    }
    vec4 mv=modelViewMatrix*vec4(p,1.);
    float scale=clamp(r,.62,2.45);
    opacity*=smoothstep(.4,3.4,-mv.z);
    if(opacity<.003){gl_Position=vec4(2.,2.,2.,1.);return;}
    if(layer>1.5){
      float flicker=1.+.13*sin(8.*age+seed*57.)+.075*sin(13.*t+seed*23.);
      mv.xyz+=modelViewMatrix[1].xyz*(v.y+.005)*scale*(1.36+1.16*seed)*flicker*opacity;
      mv.x+=position.x*2.36*scale;
    }else{
      float k=fract(.38*t+seed);
      mv.xy+=vec2(.75*k*k, k*2.2+.51)*scale+position.xy*scale*(1.23+k*1.87);
      opacity*=sin(3.14159*k)*.44*smoothstep(0.,.48,t);
    }
    gl_Position=projectionMatrix*mv;
  }`;
const fragment = `
  ${simplex}
  varying vec2 v;
  varying float seed,opacity,layer,t;
  void main(){
    vec2 q=2.*v-1.;
    float rr=dot(q,q);
    if(rr>1. && layer<.5)discard;
    if(layer<.5){
      float ash=rr+.12*snoise(q*4.7+seed*37.);
      float glow=(1.-smoothstep(.0,.62,rr))*(.67+.2*sin(seed*90.+t*8.));
      gl_FragColor=vec4(mix(vec3(.035,.009,.004),vec3(1.,.155,.014),glow),.79*opacity*(1.-smoothstep(.38,.87,ash)));
    }else if(layer<1.5){
      if(rr>1.)discard;
      float smoke=snoise(v*2.2+vec2(seed*7.,-t*.56));
      gl_FragColor=vec4(mix(vec3(.095,.06,.09),vec3(.46,.34,.31),.5+.5*smoke),opacity*(1.-smoothstep(.05,1.,rr))*(.78+.5*smoke));
    }else{
      float h=v.y;
      vec2 uv=vec2(q.x*1.65+seed*79.,h*2.7-t*(1.85+seed*.8));
      float swirl=snoise(uv);
      float fine=snoise(uv*2.41+swirl*.36);
      float edge=abs(q.x+(.25*swirl+.12*sin(t*3.+seed*50.)+.17)*h);
      float heat=.9-h*1.1-edge*1.03+(.15+.25*h)*swirl+.17*fine+.065*snoise(uv*5.);
      float fade=(1.-smoothstep(.82,1.,abs(q.x)))*(1.-smoothstep(.76,1.,h))*smoothstep(.0,.16,h);
      float alpha=opacity*fade*smoothstep(-.12,.27,heat);
      if(alpha<.005)discard;
      vec3 color=mix(vec3(.97,.055,.003),vec3(1.,.56,.012),smoothstep(.0,.44,heat));
      color=mix(color,vec3(1.,.995,.77),smoothstep(.38,.81,heat));
      gl_FragColor=vec4(color,alpha);
    }
  }`;
function createFlames(f: FireField) {
  const geo = new T.InstancedBufferGeometry(),
    quad = new T.PlaneGeometry(1, 1);
  geo.setIndex(quad.index);
  geo.setAttribute('position', quad.attributes.position!);
  geo.setAttribute('uv', quad.attributes.uv!);
  const data = new Float32Array(f.cells.length * 4);
  for (const [i, p] of f.cells.entries()) data.set([p.x, p.y, p.z, p.at * 0.001], i * 4);
  const layered = new Float32Array(data.length * 3);
  for (let i = 0; i < 3; i++) layered.set(data, data.length * i);
  geo.setAttribute('site', new T.InstancedBufferAttribute(layered, 4));
  geo.instanceCount = f.cells.length * 3;
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: {
        instances: { value: f.cells.length },
        age: { value: 0 },
        life: { value: (f.end - f.start) * 0.001 },
        radius: { value: f.size },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
    }),
  );
  mesh.name = 'Vórtice · frente de fuego';
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.ignorePlacementRaycast = true;
  return mesh;
}

export class GroundFire {
  private fields = new Map<string, FireField>();
  private local = new Set<FireField>();
  private meshes = new Map<string, ReturnType<typeof createFlames>>();
  private cooldowns = new Map<string, number>();
  constructor(private g: any) {}
  add(f: FireField) {
    if (this.fields.has(f.id) || !f.cells.length) return;
    this.fields.set(f.id, f);
  }
  sync(list: FireField[]) {
    for (const id of this.fields.keys()) if (!list.some((f) => f.id === id)) this.remove(id);
    list.forEach((f) => this.add(f));
  }
  ignite(v: Vortex, local: boolean) {
    const heights = fireHeights(this.g, v);
    if (local) {
      const f = buildFire(v, heights);
      if (f) {
        this.local.add(f);
        this.add(f);
      }
    } else this.g.networkManager.sendPlayerAction('vortexFire', { id: v.id, heights });
  }
  private remove(id: string) {
    const m = this.meshes.get(id);
    m?.removeFromParent();
    m?.geometry.dispose();
    m?.material.dispose();
    this.meshes.delete(id);
    this.local.delete(this.fields.get(id)!);
    this.fields.delete(id);
  }
  clear() {
    for (const id of this.fields.keys()) this.remove(id);
    this.cooldowns.clear();
  }
  update(now: number) {
    if (!this.fields.size) return;
    const g = this.g;
    for (const [id, f] of this.fields) {
      if (now >= f.end) {
        this.remove(id);
        continue;
      }
      const near = !document.hidden && g.sceneManager.camera.position.distanceTo(f.origin) < 105 + f.radius;
      let mesh = this.meshes.get(id);
      if (!mesh && near) {
        mesh = createFlames(f);
        this.meshes.set(id, mesh);
        g.sceneManager.scene.add(mesh);
      }
      if (mesh) {
        mesh.visible = near;
        mesh.material.uniforms.age.value = (now - f.start) * 0.001;
      }
    }
    if (
      !this.local.size ||
      g.networkManager?.isConnected ||
      document.hidden ||
      g.character.isDead ||
      !g.character.grounded ||
      g.character.noClip
    )
      return;
    const f = fireContact(
      this.local,
      this.cooldowns,
      g.networkManager?.playerId ?? 'self',
      g.character.getPosition(),
      now,
    );
    if (f) g.character.takeDamage(f.damage);
  }
}
