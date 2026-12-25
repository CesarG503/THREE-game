import * as THREE from 'three';
export const shaftControls=[
 {key:'lightIntensity',label:'Intensidad de luz',min:0,max:2000,initial:120},
 {key:'shaftLength',label:'Alcance del haz (m)',min:1,max:150,initial:18},
 {key:'shaftAngle',label:'Apertura del haz (grados)',min:2,max:75,initial:18},
 {key:'shaftPenumbra',label:'Suavidad de bordes',min:0,max:1,initial:0.6},
 {key:'shaftDecay',label:'Atenuación de luz',min:0,max:3,initial:2},
 {key:'shaftDensity',label:'Densidad visible del haz',min:0,max:1,initial:0.18},
 {key:'shaftRays',label:'Cantidad de estrías',min:1,max:40,initial:12},
 {key:'shaftContrast',label:'Contraste de estrías',min:0,max:1,initial:0.5},
 {key:'shaftSpeed',label:'Movimiento del polvo',min:0,max:4,initial:0.4},
 {key:'shaftYaw',label:'Dirección horizontal (grados)',min:-180,max:180,initial:0},
 {key:'shaftPitch',label:'Inclinación del haz (grados)',min:-180,max:180,initial:0},
 {key:'shaftShadows',label:'Sombras de la luz (0/1)',min:0,max:1,initial:0}
];
/** Visible scattering cone plus a real spotlight. Local -Y is the emission axis. */
export class LightShaft extends THREE.Group{
 readonly light=new THREE.SpotLight();
 private beam:THREE.Mesh<THREE.CylinderGeometry,THREE.ShaderMaterial>;
 private source:THREE.Mesh<THREE.SphereGeometry,THREE.MeshBasicMaterial>;
 private opacity=1;
 constructor(color:number){
  super();
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
   uniforms:{tint:{value:new THREE.Color(color)},density:{value:.18},rays:{value:12},contrast:{value:.5},speed:{value:.4},clock:{value:0}},
   vertexShader:`varying vec2 vUv;varying vec3 vN,vEye;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.0);vEye=-p.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
   fragmentShader:`uniform vec3 tint;uniform float density,rays,contrast,speed,clock;varying vec2 vUv;varying vec3 vN,vEye;
   void main(){float travel=1.0-vUv.y;float bands=pow(0.5+0.5*sin(vUv.x*6.2831853*rays),5.0);float dust=0.85+0.15*sin(vUv.x*93.0+travel*24.0-clock*speed);float facing=pow(abs(dot(normalize(vN),normalize(vEye))),0.5);float alpha=density*(1.0-smoothstep(0.05,1.0,travel))*mix(1.0,bands,contrast)*dust*facing;gl_FragColor=vec4(tint,alpha);}`});
  this.beam=new THREE.Mesh(new THREE.CylinderGeometry(0.01,1,1,64,8,true).translate(0,-0.5,0),material);
  this.beam.userData.ignorePlacementRaycast=true;this.beam.raycast=()=>{};
  this.beam.onBeforeRender=()=>{material.uniforms.clock!.value=performance.now()/1000;};
  this.source=new THREE.Mesh(new THREE.SphereGeometry(.15,16,12),new THREE.MeshBasicMaterial({color}));
  this.light.color.set(color);this.light.target.position.set(0,-1,0);this.light.shadow.mapSize.set(512,512);this.light.shadow.bias=-0.0002;
  this.add(this.beam,this.source,this.light,this.light.target);
 }
 configure(raw:any={}){
  const s:any={};for(const c of shaftControls)s[c.key]=Number.isFinite(raw[c.key])?THREE.MathUtils.clamp(raw[c.key],c.min,c.max):c.initial;
  const angle=THREE.MathUtils.degToRad(s.shaftAngle),radius=Math.tan(angle)*s.shaftLength;
  this.beam.scale.set(radius,s.shaftLength,radius);this.rotation.set(THREE.MathUtils.degToRad(s.shaftPitch),THREE.MathUtils.degToRad(s.shaftYaw),0,'YXZ');
  this.light.intensity=s.lightIntensity;this.light.distance=s.shaftLength;this.light.angle=angle;this.light.penumbra=s.shaftPenumbra;this.light.decay=s.shaftDecay;this.light.castShadow=s.shaftShadows>=.5;this.light.shadow.camera.far=s.shaftLength;
  const u=this.beam.material.uniforms;u.density!.value=s.shaftDensity*this.opacity;u.rays!.value=Math.round(s.shaftRays);u.contrast!.value=s.shaftContrast;u.speed!.value=s.shaftSpeed;this.beam.userData.density=s.shaftDensity;
 }
 setTint(color:number){this.light.color.set(color);this.source.material.color.set(color);this.beam.material.uniforms.tint!.value.set(color);}
 setOpacity(value:number){this.opacity=value;this.beam.material.uniforms.density!.value=(this.beam.userData.density??.18)*value;}
 dispose(){this.light.dispose();}
}
