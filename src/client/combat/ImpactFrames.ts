import * as T from 'three';

export const impactStyles = {
  manga: ['Manga clásico', '#fffceb', '#080715'],
  negative: ['Negative Flash', '#ffffff', '#000000'],
  red: ['Red Impact', '#ee1537', '#150612'],
  electric: ['Electric Impact', '#33ccff', '#061244'],
  critical: ['Critical Hit', '#ffd453', '#601b04'],
  ink: ['Ink Impact', '#fff2d4', '#100e19'],
} as const;
export type ImpactStyle = keyof typeof impactStyles;
export type ImpactBeat = {
  style: ImpactStyle;
  frames: number;
  mix?: number;
  zoom?: number;
  primary?: string;
  ink?: string;
};
export type ImpactSequence = { beats: readonly ImpactBeat[]; stopMs: number };
export const impactPresets: Record<string, ImpactSequence> = {
  strike: {
    stopMs: 34,
    beats: [
      { style: 'manga', frames: 6 },
      { style: 'ink', frames: 4, mix: 0.46 },
    ],
  },
  counter: {
    stopMs: 42,
    beats: [
      { style: 'negative', frames: 1 },
      { style: 'red', frames: 8, mix: 0.74 },
    ],
  },
  finisher: {
    stopMs: 68,
    beats: [
      { style: 'manga', frames: 6 },
      { style: 'critical', frames: 6, zoom: 0.13 },
      { style: 'ink', frames: 4, mix: 0.4 },
    ],
  },
  heavy: {
    stopMs: 75,
    beats: [
      { style: 'ink', frames: 4 },
      { style: 'red', frames: 8 },
      { style: 'negative', frames: 1 },
      { style: 'critical', frames: 6, mix: 0.5 },
    ],
  },
  magic: {
    stopMs: 60,
    beats: [
      { style: 'negative', frames: 1 },
      { style: 'electric', frames: 8 },
      { style: 'critical', frames: 6, mix: 0.65 },
    ],
  },
  explosion: {
    stopMs: 44,
    beats: [
      { style: 'critical', frames: 6 },
      { style: 'ink', frames: 4, mix: 0.55 },
    ],
  },
};
export interface ImpactOptions {
  intensity?: number;
  speed?: number;
  primary?: string;
  ink?: string;
  stopMs?: number;
  target?: T.Object3D;
  point?: T.Vector3;
  priority?: number;
  // Server-timed shots skip missed beats instead of extending a flash on slow devices.
  elapsedMs?: () => number;
  rays?: number;
}
// Nominal 60 Hz beats. VFX and HUD never depend on the stopped clock.
export function sampleImpact(sequence: ImpactSequence, ms: number, speed = 1) {
  let frame = Math.max(0, ms) * 0.06 * T.MathUtils.clamp(speed, 0.25, 3);
  for (const beat of sequence.beats) {
    if (frame < beat.frames) return { beat, phase: frame / beat.frames };
    frame -= beat.frames;
  }
}
// Begin on presentation, not packet arrival. Limit how many nominal
// frames a single draw can consume (shader compilation / low FPS).
export class ImpactClock {
  private last?: number;
  private elapsed = 0;
  sample(sequence: ImpactSequence, now: number, speed = 1) {
    const delta = this.last === undefined ? 0 : Math.max(0, now - this.last);
    this.last = now;
    if (delta > 650) return;
    const current = sampleImpact(sequence, this.elapsed);
    if (!current) return;
    const remaining = current.beat.frames * (1 - current.phase);
    const step = Math.min(remaining, 2, delta * 0.06 * T.MathUtils.clamp(speed, 0.25, 3));
    this.elapsed += (step + (step >= remaining ? 1e-6 : 0)) / 0.06;
    return sampleImpact(sequence, this.elapsed);
  }
}
const fragment = /*glsl*/ `
varying vec2 v;
uniform sampler2D screenMap, actorMask;
uniform vec2 origin, pixel;
uniform vec3 paper,ink;
uniform float ratio, phase, strength, zoom, rays;
uniform int mode;
float hash(float x){return fract(sin(x*53.13+14.3)*14358.545);}
float luma(vec2 p){return dot(texture2D(screenMap,p).rgb,vec3(.299,.587,.114));}
float fleck(vec2 p){
 vec2 cell=floor(p);float id=cell.x+43.*cell.y;
 vec2 d=fract(p)-.5-.45*(vec2(hash(id),hash(id+3.))-.5);
 return (1.-smoothstep(.025,.075,length(d)-.16*hash(id+5.)))*step(.69,hash(id-8.));
}
void main(){
 vec2 uv=origin+(v-origin)/(1.+zoom*(1.-phase*.65));
 vec2 p=(v-origin)*vec2(ratio,1.);
 vec3 base=texture2D(screenMap,uv).rgb;
 float l=luma(uv);
 float r=length(p),a=atan(p.y,p.x+.000001);
 float block=(a+3.14159265)*20.37183;
 float rand=hash(floor(block));
 float t=abs(fract(block)-.23-rand*.46);
 float radial=(1.-smoothstep(.003,(.046+rand*.19)*(.52+r),t))*smoothstep(.04+rand*.32,.35+rand*.32,r);
 float cuts=(1.-smoothstep(.012,.066,abs(fract(block*.39+.05)-.5)))*step(r,.21+.25*rand)*smoothstep(.04,.18,r);
 float star=1.-smoothstep(.006,.023,abs(p.x*p.y)*8.+r*.09);
 star+=.75*(1.-smoothstep(.004,.017,abs((p.x+p.y)*(p.x-p.y))*6.+r*.13));
 float edge=length(vec2(luma(uv+vec2(pixel.x,0.))-luma(uv-vec2(pixel.x,0.)),luma(uv+vec2(0.,pixel.y))-luma(uv-vec2(0.,pixel.y))));
 float body=texture2D(actorMask,uv).r;
 float outline=abs(texture2D(actorMask,uv+pixel).r-body)+abs(texture2D(actorMask,uv-pixel).r-body);
 float shadow=max(body,1.-smoothstep(.32,.46,l+phase*.05));
 vec3 color;
 if(mode==1){color=mix(ink,paper,1.-base);}
 else if(mode==2){
   color=mix(paper*(.78+.3*l),ink,max(body,step(.22,edge)));
   color+=vec3(star*1.9+cuts*.75*rays+outline*.8);
 }else if(mode==3){
   float arc=abs(fract(a*1.91+.15*sin(r*37.+phase*4.)+.053*sin(123.*r+a*12.))-.5);
   float sparks=(1.-smoothstep(.0,.025,arc))*(1.-smoothstep(.1,.73,r));
   color=mix(ink,paper,l*.66*(1.-body));
   color+=paper*(.5*radial+sparks*.75)*rays+vec3(max(outline,smoothstep(.1,.44,edge))+star+sparks*rays);
 }else if(mode==4){
   color=mix(base,mix(ink,paper,l),.6)+paper*(.14+.35*radial*rays+.6*exp(-r*7.));
   color+=vec3(star+cuts*rays+.22*outline);
 }else if(mode==5){
   vec2 q=mat2(.8,.6,-.6,.8)*p;
   float stain=max(fleck(q*16.),fleck(q*41.));
   float brush=sin(q.x*13.+q.y*3.)+.4*sin(26.*q.x)+.22*sin(72.*q.x)+hash(floor(q.x*500.))*.46;
   float strokes=step(.68,brush)*smoothstep(.18,.63,r);
   color=mix(paper,ink,clamp(max(shadow,max(strokes,stain))+edge*2.+cuts*rays,0.,1.));
   color=mix(color,paper,clamp(.5*star+outline,0.,1.));
 }else{
   color=mix(paper,ink,clamp(shadow+edge*2.8+(radial+cuts)*rays,0.,1.));
   color=mix(color,paper,clamp(.6*star+outline,0.,1.));
 }
 gl_FragColor=vec4(mix(base,clamp(color,0.,1.),strength),1.);
}`;
export class ImpactFrames {
  private active?: { sequence: ImpactSequence; options: ImpactOptions; start: number; timer: ImpactClock };
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private pausedUntil = 0;
  private last = -Infinity;
  private tex?: T.FramebufferTexture;
  private mask = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false });
  private actors = new T.Scene();
  private solid = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private screen = new T.Scene();
  private eye = new T.Camera();
  private size = new T.Vector2();
  private clearColor = new T.Color();
  private center = new T.Vector3();
  private uniforms = {
    screenMap: { value: null as T.FramebufferTexture | null },
    actorMask: { value: this.mask.texture },
    origin: { value: new T.Vector2() },
    pixel: { value: new T.Vector2() },
    paper: { value: new T.Color() },
    ink: { value: new T.Color() },
    mode: { value: 0 },
    ratio: { value: 1 },
    phase: { value: 0 },
    strength: { value: 1 },
    zoom: { value: 0 },
    rays: { value: 1 },
  };
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: fragment,
    }),
  );
  private remove: () => void;
  enabled = true;
  constructor(private g: any) {
    this.actors.background = new T.Color(0);
    this.actors.matrixWorldAutoUpdate = false;
    this.actors.overrideMaterial = this.solid;
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
    this.remove = g.sceneManager.addOverlayPass(this);
  }
  play(sequence: ImpactSequence, options: ImpactOptions = {}) {
    if (document.hidden || !this.enabled || !sequence.beats.length) return;
    const now = performance.now();
    if (now - this.last < 160 && (options.priority ?? 0) <= (this.active?.options.priority ?? 0)) return;
    this.last = now;
    this.pausedUntil = now + T.MathUtils.clamp(options.stopMs ?? sequence.stopMs, 0, 120);
    if (this.reduced.matches || options.intensity === 0) return;
    this.active = { sequence, options, start: now, timer: new ImpactClock() };
  }
  get stopped() {
    return this.enabled && !document.hidden && performance.now() < this.pausedUntil;
  }
  clear() {
    this.active = undefined;
    this.pausedUntil = 0;
    this.last = -Infinity;
  }
  prewarm(renderer: T.WebGLRenderer) {
    return renderer.compile(this.screen, this.eye);
  }
  render(renderer: T.WebGLRenderer, aspect: number) {
    if (!this.active) return;
    const { sequence, options, start } = this.active;
    if (renderer.getRenderTarget() || renderer.xr.isPresenting) return;
    const now = performance.now();
    const sample =
      now - start > 2600
        ? undefined
        : options.elapsedMs
          ? sampleImpact(sequence, options.elapsedMs(), options.speed)
          : this.active.timer.sample(sequence, now, options.speed);
    if (!sample || document.hidden || !this.enabled || this.reduced.matches) {
      this.active = undefined;
      return;
    }
    const { beat, phase } = sample,
      u = this.uniforms,
      style = impactStyles[beat.style];
    const camera = this.g.sceneManager.camera;
    u.origin.value.set(0.5, 0.5);
    if (options.point) {
      const p = this.center.copy(options.point).project(camera);
      if (p.z < 1 && p.z > -1)
        u.origin.value.set(
          T.MathUtils.clamp(p.x * 0.5 + 0.5, 0.08, 0.92),
          T.MathUtils.clamp(p.y * 0.5 + 0.5, 0.08, 0.92),
        );
    }
    renderer.getDrawingBufferSize(this.size);
    if (!this.tex || this.size.x !== this.tex.image.width || this.size.y !== this.tex.image.height) {
      this.tex?.dispose();
      this.tex = new T.FramebufferTexture(this.size.x, this.size.y);
      this.mask.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2));
    }
    renderer.copyFramebufferToTexture(this.tex);
    u.screenMap.value = this.tex;
    u.mode.value = Object.keys(impactStyles).indexOf(beat.style);
    u.paper.value.set(beat.primary ?? options.primary ?? style[1]).convertLinearToSRGB();
    u.ink.value.set(beat.ink ?? options.ink ?? style[2]).convertLinearToSRGB();
    u.phase.value = phase;
    u.ratio.value = aspect;
    u.pixel.value.set(2 / this.size.x, 2 / this.size.y);
    u.rays.value = T.MathUtils.clamp(options.rays ?? 1, 0, 2);
    u.strength.value = T.MathUtils.clamp((beat.mix ?? 1) * (options.intensity ?? 1), 0, 1);
    u.zoom.value = (beat.zoom ?? (beat.style === 'critical' ? 0.085 : 0)) * u.strength.value;
    const clear = renderer.autoClear,
      shadow = renderer.shadowMap.enabled,
      alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    const hidden: T.Object3D[] = [];
    try {
      const self = this.g.character?.getActiveModelGroup?.();
      if (self?.visible) this.actors.children.push(self);
      if (options.target?.visible && options.target !== self) this.actors.children.push(options.target);
      for (const root of this.actors.children)
        root.traverseVisible((o) => {
          if (o.userData.skipImpactMask) {
            hidden.push(o);
            o.visible = false;
          }
        });
      renderer.shadowMap.enabled = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(this.mask);
      renderer.render(this.actors, camera);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.render(this.screen, this.eye);
    } finally {
      for (const o of hidden) o.visible = true;
      this.actors.children.length = 0;
      renderer.setRenderTarget(null);
      renderer.autoClear = clear;
      renderer.shadowMap.enabled = shadow;
      renderer.setClearColor(this.clearColor, alpha);
    }
  }
  dispose() {
    this.remove();
    this.clear();
    this.tex?.dispose();
    this.mask.dispose();
    this.solid.dispose();
    this.quad.material.dispose();
    this.quad.geometry.dispose();
  }
}
