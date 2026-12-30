import * as T from 'three';
import simplex from '../combat/vendor/webgl-noise/noise2D.glsl?raw';
import type { FireCell, FireLook } from '../../../server/shared/vortexFire';

// One flipbook for all fires (64 frames of a Fire Pro volume, see scripts/fire).
let atlas: T.Texture | undefined;
function plume() {
  if (!atlas) {
    const texture = (atlas = new T.Texture());
    const url = '/assets/fire/plume.webp';
    const ready = (image: HTMLImageElement | ImageBitmap) => {
      texture.image = image;
      texture.needsUpdate = true;
    };
    const fallback = () => new T.ImageLoader().load(url, ready);
    // Decode the 2048px sheet away from the first GPU upload. This flipbook
    // already has WebGL orientation, so ImageBitmap needs no vertical flip.
    if (typeof createImageBitmap !== 'undefined')
      new T.ImageBitmapLoader()
        .setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .load(url, ready, undefined, fallback);
    else fallback();
    atlas.flipY = false;
    atlas.minFilter = T.LinearFilter;
    atlas.generateMipmaps = false;
  }
  return atlas;
}

const base = `
 attribute vec4 site;
 uniform float age,life,fadeTime,scale,height,rate,stylized,swirl,smoke,instances,detail;
 uniform vec2 breeze;
 varying vec2 v;
 varying float seed,opacity,t,layer,burnout;
 mat2 spin(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
 void main(){
  float k=float(gl_InstanceID);
  seed=fract(sin(dot(site.xz,vec2(.235,.715))+site.w)*163.22);
  float elapsed=age-site.w;
  t=elapsed*rate;
  v=uv;
  // A moving front of dying cells, evaluated from server age, including on seek.
  float span=min(fadeTime,max(.01,(life-site.w)*.72));
  float progress=clamp((age-life+span)/span,0.,1.);
  float delay=.15+.14*sin(dot(site.xz,vec2(.53,-.32))+site.w)+seed*.2;
  burnout=smoothstep(delay,.98,progress);
  opacity=smoothstep(0.,.14,elapsed)*(1.-smoothstep(.80,1.,progress));
  if(opacity<.003){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=site.xyz;
  float r=clamp(scale,.56,2.65);
  float a=seed*41.5;
  vec2 wind=breeze*(.78+.16*sin(age*2.4+site.x*.27)+.08*cos(age*4.+site.z*.33));
  float fade=smoothstep(.35,2.6,-(modelViewMatrix*vec4(p,1.)).z);
  float collapse=1.-.83*burnout;
  float flicker=1.+swirl*(.115*sin(t*6.+a)+.074*sin(t*11.-a));
`;
const spriteVertex =
  base +
  `
  layer=floor(k/instances);
  if(layer<.5){
   p.y+=.05;
   p.xz+=spin(a)*position.xy*scale*1.96;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   return;
  }
  opacity*=fade;
  if(fade<.003 || (layer<1.5 && smoke<=0.)){gl_Position=vec4(2.,2.,2.,1.);return;}
  if(layer>1.5){
    // The near volume is interleaved with a world-space ribbon layer.
    opacity*=1.-stylized*detail*.84;
    p.y+=r*height*collapse*(v.y-.03)*(1.48+seed*1.72+.37*sin(t*2.3+a))*flicker;
    p.xz+=wind*v.y*v.y*r;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    mv.x+=position.x*3.35*r*sqrt(collapse)+swirl*v.y*v.y*r*.23*sin(t*2.8+a);
    gl_Position=projectionMatrix*mv;
  }else{
    float u=fract(seed+t*(.32+.12*seed));
    p.y+=(.47+u*3.27+.78*burnout)*r*height;
    p.xz+=r*burnout*(wind+.32*vec2(cos(a+t),sin(a+t)));
    p.xz+=r*(wind*u*(.3+u*1.55)+.29*swirl*vec2(cos(4.*u+a),sin(5.*u+a)));
    vec4 mv=modelViewMatrix*vec4(p,1.);
    mv.xy+=spin(a+(seed-.5)*3.*u)*position.xy*r*(1.57+2.28*u+burnout*.83)*vec2(1.,.92+.46*seed);
    opacity*=smoke*(.92+.36*burnout)*sin(3.14159*u)*smoothstep(0.,.52,elapsed);
    gl_Position=projectionMatrix*mv;
  }
 }`;
const common = `
 ${simplex}
 varying vec2 v;
 varying float seed,opacity,t,layer,burnout;
 uniform float stylized,swirl;
 // Break the hot core into irregular islands as tongues recede.
 float dissolve(float h,float grain) {
   return 1.-smoothstep(.76,1.1,burnout*(1.18+h*.67+.21*grain));
 }
 vec3 palette(float h){
   return mix(mix(vec3(.56,.045,.008),vec3(1.,.29,.012),smoothstep(.21,.25,h)),
    mix(vec3(1.,.63,.015),vec3(1.,.95,.34),smoothstep(.81,.85,h)),smoothstep(.49,.53,h));
 }
`;
const spriteFragment =
  common +
  `
 uniform sampler2D sheet;
 vec3 frame(vec2 st, float i){
   vec2 cell=vec2(mod(i,8.),floor(i/8.));
   return texture2D(sheet,(cell+clamp(st,.004,.996))*.125).rgb;
 }
 void main(){
   vec2 q=2.*v-1.;
   float rr=dot(q,q);
   if(opacity<.005)discard;
   if(layer<.5){
     if(rr>1.)discard;
     float ash=rr+.16*snoise(q*4.+seed*37.);
     float glow=(1.-smoothstep(.0,.75,rr))*(.67+.19*sin(seed*90.+t*8.));
     glow*=mix(1.,.28+.19*sin(ash*49.+t*8.),burnout);
     gl_FragColor=vec4(mix(vec3(.035,.009,.004),vec3(1.,.18,.014),glow),.83*opacity*(1.-smoothstep(.38,.94,ash)));
   }else if(layer<1.5){
     if(rr>1.)discard;
     vec2 s=vec2(v.x*2.6+seed*19.,v.y*2.3-t*.54);
     float n=snoise(s)+.48*snoise(2.5*s+seed*7.+t*.12);
     float d=(1.-smoothstep(.06,1.,rr+.23*n*swirl))*(.79+.33*n);
     vec3 tint=mix(vec3(.095,.072,.077),vec3(.41,.36,.31),.54+.37*n);
     tint+=vec3(.39,.092,.009)*pow(1.-v.y,3.);
     tint=mix(tint,vec3(.225,.21,.2),burnout);
     gl_FragColor=vec4(tint,opacity*d*(1.-.35*burnout));
   }else{
     float f=mod(t*(24.+seed*8.)+seed*59.,56.);
     vec2 st=vec2(v.x,1.-v.y);
     float eddy=snoise(vec2(seed*19.+v.x*2.,t*-1.8+v.y*3.7));
     st.x+=(swirl*.023+.052*burnout)*eddy;
     vec3 fire=frame(st,floor(f)+8.);
     if(f>48.)fire=mix(fire,frame(st,floor(f)-48.),smoothstep(48.,56.,f));
     float heat=fire.r*.52+fire.g*.35+fire.b*.13;
     float alpha=smoothstep(.016,.49,heat)*smoothstep(.0,.085,v.y)*(1.-smoothstep(.8,1.,v.y));
     alpha*=dissolve(v.y,eddy);
     if(alpha<.01)discard;
     gl_FragColor=vec4(mix(fire*1.16,palette(heat),stylized),alpha*opacity);
   }
 }`;

// Three curved, tapering surfaces around each root. Their twists and sweep
// live in XZ and never depend on the view matrix or the frame rate.
const tongueVertex =
  base +
  `
  float j=mod(k,3.);
  layer=j;
  float h=v.y;
  float phase=t*(2.7+seed)+a+2.09*j;
  float angle=phase*.27+1.81*j+a+swirl*(h*1.85+.45*sin(phase-4.*h));
  float wave=sin(phase-5.5*h)+.39*sin(phase*1.7-9.*h);
  float width=(1.-h)*(.75+.17*cos(phase-8.*h))+.045;
  vec2 turn=spin(angle)*vec2((j==1.?-1.:1.)*(.19+.41*h*h*swirl)+swirl*.24*h*wave,
             position.x*width*1.63);
  p.xz+=r*(turn+wind*h*h)*sqrt(collapse);
  p.y+=r*(.004+height*collapse*h*(1.53+.57*sin(phase*.6)+.9*seed)*flicker);
  p.xz+=r*collapse*stylized*swirl*h*h*vec2(cos(phase-5.1*h),sin(phase-5.1*h))*.85;
  opacity*=fade*(.23+.77*stylized)*detail;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
 }`;
const tongueFragment =
  common +
  `
 void main(){
   float h=v.y;
   vec2 st=vec2(v.x+seed*31.+layer*4.,h*3.-t*2.2);
   float rough=snoise(st*2.4)+.42*snoise(st*6.2);
   float edge=abs(2.*v.x-1.+.26*swirl*sin(6.*h-4.*t+seed*41.));
   float heat=1.-h*.64-edge*.69+swirl*mix(.145,.047,stylized)*rough;
   float width=mix(.32,.046,stylized);
   float alpha=smoothstep(.06,.06+width,heat)*smoothstep(.0,.13,h)*(1.-smoothstep(.81,1.,h));
   alpha*=dissolve(h,rough);
   if(alpha*opacity<.01)discard;
   vec3 col=mix(vec3(.96,.11,.012),vec3(1.,.94,.55),smoothstep(.08,.88,heat));
   gl_FragColor=vec4(mix(col,palette(heat),stylized),opacity*alpha);
 }`;

const sparkVertex =
  base +
  `
  layer=0.;
  float s=fract(seed+k*.618034);
  float u=fract(t*(.44+.42*s)+s*7.);
  float b=6.28*s+u*(2.+s*4.);
  p.xz+=r*(vec2(cos(b),sin(b))*(.16+.57*s+.23*swirl*sin(t+b))+wind*u*u*1.85);
  p.y+=r*height*(u*(2.15+2.85*s)+burnout*.83);
  opacity*=1.+.65*sin(burnout*3.14159)-.74*burnout;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  mv.xy+=spin(.65*sin(2.*b)+u*1.24)*position.xy*vec2(.042,.14+.11*s)*min(1.75,r);
  opacity*=fade*detail*min(1.,sin(u*3.14159)*1.7);
  gl_Position=projectionMatrix*mv;
 }`;
const sparkFragment = `
 varying float seed,opacity;
 varying vec2 v;
 void main(){
   float d=length(v-.5);
   gl_FragColor=vec4(1.,.39+.56*seed,.09,opacity*(1.-smoothstep(.21,.5,d)));
 }`;

export type FireSource = { cells: FireCell[]; size: number; start: number; end: number; look: FireLook };
export class HybridFire extends T.Group {
  private passes: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>[] = [];
  static upload(renderer: T.WebGLRenderer) {
    const map = plume();
    if (map.image) renderer.initTexture(map);
  }
  static preload() {
    plume();
  }
  private time = { value: 0 };
  private detail = { value: 1 };
  constructor(readonly source: FireSource) {
    super();
    this.name = 'Fuego · híbrido';
    const o = source.look,
      n = source.cells.length;
    if (!n) return;
    const style = o.fireStyle === 'stylized' ? 1 : o.fireStyle === 'realistic' ? 0 : o.fireMix * 0.01;
    const wind = new T.Vector2(o.windX, o.windZ);
    wind.multiplyScalar((0.013 * o.fireWind) / (11 + wind.length()));
    const uniforms = {
      sheet: { value: plume() },
      age: this.time,
      fadeTime: { value: o.fireFade ?? 1.75 },
      detail: this.detail,
      instances: { value: n },
      life: { value: (source.end - source.start) * 0.001 },
      breeze: { value: wind },
      scale: { value: source.size },
      height: { value: o.fireHeight * 0.01 },
      rate: { value: o.fireSpeedFX * 0.01 },
      swirl: { value: o.fireTurbulence * 0.01 },
      stylized: { value: style },
      smoke: { value: o.fireSmoke * 0.01 },
    };
    const sites = new Float32Array(n * 4);
    // Instanced offsets live on the GPU. Provide the full plume bounds for
    // Three's camera culling instead of the template plane's unit sphere.
    const bounds = new T.Box3(),
      point = new T.Vector3();
    for (const [i, p] of source.cells.entries()) {
      sites.set([p.x, p.y, p.z, p.at * 0.001], 4 * i);
      bounds.expandByPoint(point.set(p.x, p.y, p.z));
    }
    const reach = T.MathUtils.clamp(source.size, 0.56, 2.65);
    bounds.expandByVector(new T.Vector3(7 * reach, 3 * reach, 7 * reach));
    bounds.max.y += 6 * reach * o.fireHeight * 0.01;
    const add = (
      vertexShader: string,
      fragmentShader: string,
      count: number,
      order: number,
      segments = 1,
    ) => {
      const geo = new T.InstancedBufferGeometry(),
        plane = new T.PlaneGeometry(1, 1, 1, segments);
      geo.setIndex(plane.index);
      geo.setAttribute('position', plane.attributes.position!);
      geo.setAttribute('uv', plane.attributes.uv!);
      if (order === 4) {
        // Layer-major order keeps every scorch under every translucent plume.
        const data = new Float32Array(sites.length * count);
        for (let i = 0; i < count; i++) data.set(sites, i * sites.length);
        geo.setAttribute('site', new T.InstancedBufferAttribute(data, 4));
      } else geo.setAttribute('site', new T.InstancedBufferAttribute(sites, 4, false, count));
      geo.instanceCount = n * count;
      const mesh = new T.Mesh(
        geo,
        new T.ShaderMaterial({
          uniforms,
          vertexShader,
          fragmentShader,
          depthWrite: false,
          transparent: true,
          side: T.DoubleSide,
          blending: order === 6 ? T.AdditiveBlending : T.NormalBlending,
        }),
      );
      mesh.material.forceSinglePass = true;
      mesh.renderOrder = order;
      geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
      mesh.raycast = () => {};
      mesh.userData.ignorePlacementRaycast = true;
      this.passes.push(mesh);
      this.add(mesh);
    };
    add(spriteVertex, spriteFragment, 3, 4);
    add(tongueVertex, tongueFragment, 3, 5, 9);
    if (o.fireSparks) add(sparkVertex, sparkFragment, o.fireSparks, 6);
  }
  update(now: number, distance: number) {
    this.time.value = (now - this.source.start) * 0.001;
    this.detail.value = 1 - T.MathUtils.smoothstep(distance, 36, 62);
    for (let i = 1; i < this.passes.length; i++) this.passes[i].visible = this.detail.value > 0;
  }
  dispose() {
    this.removeFromParent();
    for (const p of this.passes) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.clear();
    this.passes = [];
  }
}
