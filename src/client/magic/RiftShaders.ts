import * as T from 'three';

const noise = /*glsl*/ `
float hash(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
`;
const slit = /*glsl*/ `
varying vec2 uv0;
uniform float clock,charge,burst,opening;
${noise}
float stars(vec2 p,float density,float seed){
  vec2 cell=floor(p), local=fract(p)-.5;
  float k=hash(cell+seed);
  vec2 d=local+.52*(vec2(hash(cell),hash(cell-31.))-.5);
  float r=length(d);
  float sparkle=.68+.32*sin(seed+clock*2.+k*192.);
  float crosshair=max(exp(-70.*abs(d.x)-10.*abs(d.y)),exp(-70.*abs(d.y)-10.*abs(d.x)));
  return step(density,k)*sparkle*(exp(-r*r*153.)+.36*crosshair+.25*exp(-10.*r));
}
void main(){
  float v=uv0.y,t=clock*.21;
  float y=v*3.;
  float spine=(noise(vec2(y*3.,t))-.5)*.062;
  float u=uv0.x-.5+spine;
  float a=sign(u)*21.;
  float teeth=.049*(noise(vec2(y*9.,a+t))-.5)+.027*(noise(vec2(y*25.,a+t*2.))-.5)+.011*(noise(vec2(y*71.,a+t))-.5);
  float gap=(.004+.39*pow(v,.76)+teeth*smoothstep(0.,.06,v))*opening;
  float dist=abs(u)-gap;
  float aa=max(fwidth(dist),.00045);
  float edge=abs(dist);
  float haze=exp(-edge*39.), arc=exp(-edge*225.);
  vec2 p=vec2(u,y)*vec2(2.2,1.);
  vec2 drift=p+vec2(.02*sin(y*7.+t),-.07*t);
  float cloud=noise(drift*4.)*.51+noise(drift*9.)*.32+noise(drift*31.)*.17;
  vec3 galaxy=mix(vec3(.002,.004,.035),vec3(.13,.056,.38),pow(cloud,2.2));
  galaxy+=vec3(.04,.21,.41)*smoothstep(.42,.79,cloud)*exp(-6.*abs(u+.08*sin(y*6.)));
  galaxy+=vec3(.65,.87,1.)*(2.2*stars(p*41.,.84,7.)+stars(drift*96.,.73,31.));
  float inside=1.-smoothstep(-aa,aa,dist);
  vec3 rim=vec3(.12,.64,1.)*(.5*haze+arc)+vec3(.94,1.,1.)*(1.-smoothstep(.0006,.0019+aa,edge));
  vec3 col=galaxy*inside+rim+vec3(.055,.28,.92)*haze;
  col+=vec3(.95,.61,.27)*burst*(.21+.84*haze);
  float alpha=max(inside,.98*haze+arc)*smoothstep(0.,.025,v)*(1.-smoothstep(.86,1.,v));
  gl_FragColor=vec4(col,clamp(alpha,0.,1.)*charge);
  #include <colorspace_fragment>
}`;
export function tear() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    uniforms: { clock: { value: 0 }, charge: { value: 0 }, opening: { value: 0 }, burst: { value: 0 } },
    vertexShader: `varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: slit,
  });
  material.forceSinglePass = true;
  // A sky arch recedes to the horizon at the tip and curls overhead. Opaque scene depth occludes it.
  const geo = new T.PlaneGeometry(1, 1, 12, 48);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = geo.attributes.uv.getY(i),
      u = pos.getX(i),
      angle = v * 2.1;
    pos.setXYZ(i, u * 1.92, Math.sin(angle), Math.cos(angle) - 0.54 * u * u);
  }
  const plane = new T.Mesh(geo, material);
  plane.renderOrder = 3;
  return plane;
}

// Only the caster gets a brief optical effect. Read the already-rendered frame
// while the impact is visible, without an extra world render or CPU readback.
const impact = /*glsl*/ `
uniform sampler2D frame,caster;
uniform float aspect,time,power,clock,pulse;
float shield(vec2 uv){
  vec2 px=.72/vec2(textureSize(caster,0));
  return max(max(texture2D(caster,uv+px).r,texture2D(caster,uv-px).r),
             max(texture2D(caster,uv+vec2(px.x,-px.y)).r,texture2D(caster,uv+vec2(-px.x,px.y)).r));
}
uniform vec2 center;
varying vec2 st;
${noise}
void main(){
  // Discard leaves the original framebuffer untouched, even during the full-screen flash.
  if(shield(st)>.01)discard;
  vec2 d=st-center;
  vec2 v=d*vec2(aspect,1.);
  float l=length(v),theta=atan(v.y+.00001,v.x+.00001);
  float hit=time-.51;
  float lift=time<0.?1.:1.-smoothstep(-.06,.48,hit);
  float shock=smoothstep(-.12,.005,hit)*(1.-smoothstep(.01,.58,hit));
  float band=exp(-abs(l-max(0.,hit+.04)*1.52)*48.);
  vec2 texel=1./vec2(textureSize(frame,0));
  // Fold both banks upwards, leaving the aim axis and the bottom-centre avatar readable.
  float side=smoothstep(.025,.39,abs(v.x)-max(v.y,0.)*.32);
  float keep=smoothstep(.01,.17,st.y)*(1.-smoothstep(.72,1.,st.y));
  float gust=noise(v*6.+vec2(-clock*.87,clock*.33))-.5;
  float wave=sin(23.*l-clock*7.8+gust*3.+1.25*sin(theta*3.+clock*1.7));
  float beat=sin(clock*5.8+wave*.74);
  float bend=lift*side*keep*(1.+pulse*(.16*beat+.13*wave));
  vec2 offset=vec2(-d.x*.23,.34-.095*abs(v.x))*bend;
  float roll=sin(v.y*13.+2.4*sin(v.x*7.));
  offset+=bend*(vec2(.009*roll,0.)+pulse*vec2(.018*wave+.021*gust,.022*roll));
  offset+=normalize(d+.0001)*pulse*wave*.009*keep*lift*smoothstep(.06,.26,l);
  offset.x*=smoothstep(.0,.19,min(st.x,1.-st.x));
  offset.y=min(offset.y,st.y*.81);
  vec2 q=clamp(st-power*(offset+d*band*.14*shock),texel,1.-texel);
  float throb=1.+pulse*(.38*beat+.18*wave);
  vec2 fringe=normalize(v+.00001)*texel*power*min(6.,(3.1*bend+4.*shock)*throb);
  // Never pull a second silhouette into the warped scenery.
  if(max(shield(q),max(texture2D(caster,q+fringe).r,texture2D(caster,q-fringe).r))>.01){
    q=st;fringe=vec2(0.);
  }
  vec3 c=texture2D(frame,q).rgb;
  c.r=texture2D(frame,q+fringe).r;
  c.b=texture2D(frame,q-fringe).b;
  float weight=dot(c,vec3(.24,.65,.11));
  c=mix(c,vec3(weight),.21*bend*power*throb);
  c+=vec3(.08,.22,.38)*bend*power*.35;
  if(time>=0. && hit>-.23 && hit<.58){
    float stroke=smoothstep(-.23,-.06,hit)*(1.-smoothstep(.09,.31,hit));
    float hot=smoothstep(-.018,.074,hit);
    vec3 gx=c-texture2D(frame,q+vec2(1.8*texel.x,0.)).rgb;
    vec3 gy=c-texture2D(frame,q+vec2(0.,1.8*texel.y)).rgb;
    float edge=smoothstep(.08,.39,length(gx)+length(gy));
    float seed=hash(vec2(floor(theta*114.),floor(hit*18.)));
    float rays=pow(seed,14.)*smoothstep(.045,.32,l);
    float grit=noise(v*143.);
    vec3 hue=mix(vec3(.17,.66,1.),vec3(1.,.34,.067),hot);
    float fault=abs(v.x-.19*v.y+.004*sin(74.*v.y));
    float core=1.-smoothstep(.0,.014+.077*(1.-hot),fault);
    vec3 ink=vec3(.023,.047,.105)+hue*(.7*edge+.81*rays+.16*grit+core*(1.-hot));
    ink+=hue*floor(weight*3.)*.21;
    float umbra=1.-smoothstep(.035,.12,l);
    ink=mix(ink,vec3(.017,.009,.041),umbra*hot);
    c=mix(c,ink,min(.96,1.35*power)*stroke);
    float shear=exp(-abs(v.y+.14*v.x+.002*sin(v.x*62.))*171.);
    c+=vec3(1.,.62,.24)*shock*power*(band*.85+rays*.47+exp(-l*6.)*(1.-umbra)+shear*1.18);
    c+=vec3(1.,.93,.81)*shock*power*(exp(-l*24.)*.23+band*.44);
  }
  gl_FragColor=vec4(c,1.);
}`;
export class RiftLens {
  private tex?: T.FramebufferTexture;
  private silhouette = new T.Scene();
  private silhouetteMaterial = new T.MeshBasicMaterial({
    color: 0xffffff,
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private mask = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false });
  private clearColor = new T.Color();
  private size = new T.Vector2();
  private camera = new T.Camera();
  private scene = new T.Scene();
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        frame: { value: null },
        caster: { value: this.mask.texture },
        pulse: { value: 0 },
        aspect: { value: 1 },
        clock: { value: 0 },
        center: { value: new T.Vector2() },
        time: { value: 0 },
        power: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: impact,
    }),
  );
  constructor(private g?: any) {
    this.silhouette.overrideMaterial = this.silhouetteMaterial;
    this.silhouette.matrixWorldAutoUpdate = false;
    this.silhouette.background = new T.Color(0);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  set(center: T.Vector3, t: number, power: number, clock: number, pulse = 0.65) {
    const u = this.quad.material.uniforms;
    u.center.value.set(center.x * 0.5 + 0.5, center.y * 0.5 + 0.5);
    u.time.value = t;
    u.clock.value = clock;
    u.power.value = power;
    u.pulse.value = pulse;
  }
  render(r: T.WebGLRenderer, aspect: number) {
    const u = this.quad.material.uniforms;
    if (!u.power.value || r.getRenderTarget() || r.xr.isPresenting) return;
    r.getDrawingBufferSize(this.size);
    if (!this.tex || this.tex.image.width !== this.size.x || this.tex.image.height !== this.size.y) {
      this.tex?.dispose();
      this.tex = new T.FramebufferTexture(this.size.x, this.size.y);
      this.mask.setSize(Math.ceil(this.size.x * 0.5), Math.ceil(this.size.y * 0.5));
    }
    r.copyFramebufferToTexture(this.tex);
    u.frame.value = this.tex;
    u.aspect.value = aspect;
    const clear = r.autoClear,
      alpha = r.getClearAlpha(),
      shadow = r.shadowMap.enabled;
    r.getClearColor(this.clearColor);
    const avatar = this.g?.character?.getActiveModelGroup?.();
    // Reuse the animated skeleton and held weapon exactly as rendered. Do not
    // reparent the model, traverse the whole level or read pixels on the CPU.
    try {
      if (avatar?.visible) this.silhouette.children.push(avatar);
      r.setRenderTarget(this.mask);
      r.shadowMap.enabled = false;
      r.autoClear = true;
      r.render(this.silhouette, this.g?.sceneManager?.camera ?? this.camera);
    } finally {
      this.silhouette.children.length = 0;
      r.setRenderTarget(null);
      r.setClearColor(this.clearColor, alpha);
      r.autoClear = clear;
      r.shadowMap.enabled = shadow;
    }
    try {
      r.autoClear = false;
      r.render(this.scene, this.camera);
    } finally {
      r.autoClear = clear;
    }
  }
  dispose() {
    this.tex?.dispose();
    this.mask.dispose();
    this.silhouetteMaterial.dispose();
    this.quad.material.dispose();
    this.quad.geometry.dispose();
  }
}
