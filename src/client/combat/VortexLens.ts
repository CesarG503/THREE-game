import type { VortexOptions } from '../../../server/shared/vortex';
import * as T from 'three';

// One copy for the nearest visible field, independent of the number of casters.
// The framebuffer is already tone mapped. Work in its display space here.
export class VortexLens {
  private texture?: T.FramebufferTexture;
  private size = new T.Vector2();
  private radius = 1;
  private center = new T.Vector3();
  private camera = new T.Camera();
  private uniforms = {
    frame: { value: null as T.FramebufferTexture | null },
    center: { value: new T.Vector2() },
    aspect: { value: 1 },
    scale: { value: 1 },
    time: { value: 0 },
    wave: { value: 0 },
    strength: { value: 0 },
    heat: { value: 0 },
  };
  private plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
     uniform sampler2D frame;
     uniform vec2 center;
     uniform float aspect,scale,time,wave,strength,heat;
     varying vec2 v;
     void main(){
       vec2 metric=vec2(aspect,1.);
       vec2 p=(v-center)*metric;
       float r=max(.0001,length(p));
       vec2 dir=p/r;
       if(wave>1.1){
         vec2 uv=v;
         float cover=dot(p*vec2(1.,1.5),p*vec2(1.,1.5))/(scale*scale*45.);
         if(cover<3.) {
           float air=sin(p.x*100.+time*6.+sin(p.y*37.-time*12.))+.5*sin(p.x*223.-p.y*74.+time*17.);
           uv.x+=air*.006*heat*strength*exp(-cover)/aspect;
         }
         gl_FragColor=texture2D(frame,clamp(uv,.001,.999));
         return;
       }
       float a=atan(p.y,p.x+.000001);
       float q=r/scale;
       float pulse=.78+.22*sin(time*11.-q*4.);
       float field=smoothstep(.62,1.4,q)*exp(-q*.40)*pulse;
       float front=exp(-abs(r-wave*1.34)*31.);
       float blast=smoothstep(0.,.065,wave);
       vec2 swirl=dir*.071+vec2(-dir.y,dir.x)*(.028+.011*sin(time*6.+a*4.));
       float rising=sin(p.x*91.+time*6.+sin(p.y*37.-time*12.))+
                   .48*sin(p.x*223.-p.y*74.+time*17.);
       float plume=exp(-dot(p*vec2(1.,1.55),p*vec2(1.,1.55))/(scale*scale*40.));
       vec2 haze=vec2(rising,.45*cos(111.*p.x+time*9.))*plume*.005*heat;
       vec2 offset=mix(swirl*field, -dir*front*.048+haze,blast);
       vec2 uv=clamp(v+offset*strength/metric,.001,.999);
       vec2 fringe=dir*strength*mix(field,front,blast)*.004/metric;
       vec3 col=vec3(texture2D(frame,uv+fringe).r,texture2D(frame,uv).g,texture2D(frame,uv-fringe).b);
       float shafts=pow(.5+.5*sin(19.*a+1.2*sin(11.*a+time)),6.)*.43+
                    pow(.5+.5*sin(a*37.-time+sin(73.*a)),10.)*.17;
       float glow=exp(-abs(q-1.08)*3.1)*.49+(shafts+.18)*exp(-q*.67)*pulse;
       float core=smoothstep(.48,.91,q);
       float lum=dot(col,vec3(.23,.63,.14));
       vec3 dusk=mix(col,lum*vec3(1.09,.86,.70),.43)*vec3(.76,.67,.66);
       vec3 gold=vec3(1.,.74,.40);
       vec3 accretion=mix(dusk,col*vec3(1.,.92,.80),exp(-q*.9))+gold*glow*core;
       vec3 fire=col+gold*(.68*front+exp(-wave*4.)*.5);
       fire+=vec3(.95,.98,1.)*(1.-smoothstep(.06,.26,wave));
       gl_FragColor=vec4(mix(col,mix(accretion,fire,blast),strength),1.);
     }
   `,
    }),
  );
  enabled = false;
  focus(
    position: T.Vector3,
    radius: number,
    age: number,
    after: number,
    strength: number,
    options: VortexOptions,
  ) {
    this.enabled = true;
    this.center.copy(position);
    const u = this.uniforms;
    this.radius = radius;
    u.time.value = age * 0.001;
    u.wave.value = Math.max(0, after * 0.001);
    u.heat.value = options.heat * 0.01 * T.MathUtils.smoothstep(options.fire - after * 0.001, 0, 1.1);
    const fade = options.heat ? Math.max(1100, options.fire * 1000) : 1100;
    u.strength.value =
      strength * T.MathUtils.smoothstep(age, 0, 680) * (1 - T.MathUtils.smoothstep(after, fade - 600, fade));
  }
  prime(renderer: T.WebGLRenderer) {
    renderer.compile(this.plane, this.camera);
  }
  render(r: T.WebGLRenderer, camera: T.PerspectiveCamera) {
    if (!this.enabled || r.getRenderTarget() || r.xr.isPresenting) return;
    const u = this.uniforms;
    const p = this.center.clone().applyMatrix4(camera.matrixWorldInverse);
    if (p.z >= -0.25) return;
    const scale = T.MathUtils.clamp(
      (this.radius * 0.105 * camera.projectionMatrix.elements[5]) / -p.z,
      0.022,
      0.38,
    );
    p.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(p.x) > 1.8 || Math.abs(p.y) > 2.3) return;
    u.scale.value = scale;
    u.aspect.value = camera.aspect;
    u.center.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    r.getDrawingBufferSize(this.size);
    if (
      !this.texture ||
      this.texture.image.width !== this.size.x ||
      this.texture.image.height !== this.size.y
    ) {
      this.texture?.dispose();
      this.texture = new T.FramebufferTexture(this.size.x, this.size.y);
      u.frame.value = this.texture;
    }
    r.copyFramebufferToTexture(this.texture);
    const autoClear = r.autoClear;
    try {
      r.autoClear = false;
      r.render(this.plane, this.camera);
    } finally {
      r.autoClear = autoClear;
    }
  }
  dispose() {
    this.texture?.dispose();
    this.plane.geometry.dispose();
    this.plane.material.dispose();
  }
}
