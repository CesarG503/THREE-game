/*!
00GameDevs exported assets — original code only
This license applies only to original code delivered by the VFX, Shader and Object copy/download functions. Website UI code, branding, avatars and promotional images are not licensed by this notice. Third-party code retains its own copyright and license.

The MIT License

Copyright (c) 2026 00GameDevs (@00vchannel)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

Third-party dependency: Three.js (including its addons).
Keep the notices supplied with each dependency when distributing your game.
The notice below does not replace any additional notices in imported modules.

The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
// Lightweight Sword / 輕量劍 — 42 triangles, one mesh, no textures or lighting required.
// Origin: hilt base; local +X points toward the tip. Units: meters, Y up.
// const sword = createGameObject(); scene.add(sword.group);
// sword.setOptions({primary:'#d7ecf7',secondary:'#354960',accent:'#75a9d2'});
// Works with either smear: fx.attachWeapon(sword.group,{base:[.65,0,0],tip:[3,0,0]});
// Update the weapon pose first, then fx.update(dt). No VFX or pointer input included.
// Use sword.group for placement/rotation/scale; sword.dispose() releases the sword.
import * as THREE from "three";
var __vfxModule = (function(exports, three) {

Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
//#region \0rolldown/runtime.js
	var __create = Object.create;
	var __defProp = Object.defineProperty;
	var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
	var __getOwnPropNames = Object.getOwnPropertyNames;
	var __getProtoOf = Object.getPrototypeOf;
	var __hasOwnProp = Object.prototype.hasOwnProperty;
	var __copyProps = (to, from, except, desc) => {
		if (from && typeof from === "object" || typeof from === "function") {
			for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
				key = keys[i];
				if (!__hasOwnProp.call(to, key) && key !== except) {
					__defProp(to, key, {
						get: ((k) => from[k]).bind(null, key),
						enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
					});
				}
			}
		}
		return to;
	};
	var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
		value: mod,
		enumerable: true
	}) : target, mod));

//#endregion
let three$1 = __toESM(three, 1);
three = __toESM(three);

//#region src/objects/material.js
	function createWatercolorMaterial(options = {}) {
		const material = new three$1.MeshStandardMaterial({
			color: options.color ?? "#86a789",
			roughness: 1,
			metalness: 0,
			vertexColors: options.vertexColors ?? false
		});
		const uniforms = {
			wcWash: { value: options.wash ?? .65 },
			wcPaper: { value: options.paper ?? .5 },
			wcPigment: { value: options.pigment ?? .55 }
		};
		material.userData.watercolor = uniforms;
		material.customProgramCacheKey = () => "00-watercolor-v1";
		material.onBeforeCompile = (shader) => {
			Object.assign(shader.uniforms, uniforms);
			shader.vertexShader = "varying vec3 wcPosition;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nwcPosition = position;");
			shader.fragmentShader = `varying vec3 wcPosition;
  uniform float wcWash,wcPaper,wcPigment;
  float wcHash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float wcNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(wcHash(i),wcHash(i+vec3(1,0,0)),f.x),mix(wcHash(i+vec3(0,1,0)),wcHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(wcHash(i+vec3(0,0,1)),wcHash(i+vec3(1,0,1)),f.x),mix(wcHash(i+vec3(0,1,1)),wcHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
  ` + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  vec3 p=wcPosition*3.5;
  float drift=wcNoise(p*.8)*2.0;
  float pool=wcNoise(p+vec3(drift,drift*.6,0.0));
  float bloom=smoothstep(.28,.76,pool);
  float ridge=1.0-smoothstep(.025,.11,abs(pool-.49));
  float grain=wcNoise(p*42.0);
  float fibre=wcNoise(p*vec3(18.0,110.0,35.0));
  vec3 paperColor=vec3(1.0,.955,.85);
  diffuseColor.rgb=mix(diffuseColor.rgb,paperColor,.24*wcWash*bloom);
  diffuseColor.rgb*=1.0-wcPigment*(ridge*.13+(1.0-pool)*.19);
  diffuseColor.rgb*=1.0+wcPaper*((grain-.5)*.32+(fibre-.5)*.12);
  `);
		};
		return material;
	}

//#endregion
//#region src/objects/scifi-material.js
	function createSciFiMaterial(options = {}) {
		const role = options.role ?? 0, color = new three$1.Color(options.color ?? "#8797a7");
		const material = new three$1.MeshStandardMaterial({
			color,
			vertexColors: options.vertexColors ?? false,
			metalness: role === 0 ? .78 : role === 1 ? .12 : .18,
			roughness: role === 0 ? .31 : role === 1 ? .65 : .27,
			emissive: role === 2 ? color : 0,
			emissiveIntensity: role === 2 ? 1.15 : 0,
			envMapIntensity: .85
		});
		material.name = [
			"Sci-fi shell",
			"Sci-fi structure",
			"Sci-fi light"
		][role];
		material.userData.sciFiRole = role;
		return material;
	}
	const sciFiEnvironments = /* @__PURE__ */ new WeakMap();
	function createSciFiEnvironment(renderer) {
		let entry = sciFiEnvironments.get(renderer);
		if (!entry) {
			const width = 256, height = 128, data = new Float32Array(width * height * 4);
			for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
				const u = (x + .5) / width, v = (y + .5) / height, sky = .16 + .28 * Math.sin(v * Math.PI), i = (y * width + x) * 4;
				const softbox = (cx, cy, w, h) => Math.max(0, 1 - Math.pow(Math.abs(u - cx) / w, 10)) * Math.max(0, 1 - Math.pow(Math.abs(v - cy) / h, 10));
				const key = softbox(.2, .34, .07, .21) * 3.8, fill = softbox(.69, .4, .12, .13) * 2.1, rim = softbox(.92, .37, .025, .24) * 3;
				data[i] = sky + key + fill * .82 + rim;
				data[i + 1] = sky + key * .97 + fill * .92 + rim * .91;
				data[i + 2] = sky + key * .9 + fill + rim * .78;
				data[i + 3] = 1;
			}
			const source = new three$1.DataTexture(data, width, height, three$1.RGBAFormat, three$1.FloatType);
			source.mapping = three$1.EquirectangularReflectionMapping;
			source.needsUpdate = true;
			const saved = {
				target: renderer.getRenderTarget(),
				face: renderer.getActiveCubeFace(),
				mip: renderer.getActiveMipmapLevel(),
				viewport: renderer.getViewport(new three$1.Vector4()),
				scissor: renderer.getScissor(new three$1.Vector4()),
				test: renderer.getScissorTest(),
				auto: renderer.autoClear
			};
			const pmrem = new three$1.PMREMGenerator(renderer);
			let target;
			try {
				target = pmrem.fromEquirectangular(source);
			} finally {
				source.dispose();
				pmrem.dispose();
				renderer.setRenderTarget(saved.target, saved.face, saved.mip);
				renderer.setViewport(saved.viewport);
				renderer.setScissor(saved.scissor);
				renderer.setScissorTest(saved.test);
				renderer.autoClear = saved.auto;
			}
			entry = {
				target,
				refs: 0
			};
			sciFiEnvironments.set(renderer, entry);
		}
		entry.refs++;
		let released = false;
		return {
			texture: entry.target.texture,
			dispose() {
				if (released) return;
				released = true;
				if (--entry.refs === 0) {
					entry.target.dispose();
					sciFiEnvironments.delete(renderer);
				}
			}
		};
	}

//#endregion
//#region src/objects/painterly.js
	function painterlyWindGLSL() {
		return `
 float grassHash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
 vec2 windAt(vec2 root, float phase) {
   float wave = sin(dot(root, vec2(1.1, .7)) - uTime * 1.45);
   float gust = .5 + .5 * sin(dot(root, vec2(.48, -.31)) - uTime * .63);
   float flutter = sin(uTime * 2.6 + phase + root.x * 3.0) * .025;
   return vec2(.12 + wave * .11 + gust * .13, .035 + wave * .045 + flutter);
 }
`;
	}
	function painterlyBrushGLSL() {
		return `
 float brushStreak(float h, float seed) {
   return sin(h * 23.0 + sin(h * 9.0 + seed * 11.0) * 2.2 + seed * 31.0);
 }
`;
	}

//#endregion
//#region src/objects/vegetation-material.js
	function createVegetationMaterial(T, colors, plain = false) {
		return new T.ShaderMaterial({
			name: "Hand-painted vegetation",
			side: T.DoubleSide,
			transparent: false,
			depthTest: true,
			depthWrite: true,
			uniforms: {
				uTime: { value: 0 },
				uPrimary: { value: new T.Color(colors[0]) },
				uSecondary: { value: new T.Color(colors[1]) },
				uAccent: { value: new T.Color(colors[2]) },
				uPaint: { value: plain ? 0 : 1 },
				uBrush: { value: 1 }
			},
			vertexShader: `attribute vec4 brushData,leafMotion; attribute vec2 plantRoot;
 uniform float uTime; varying vec2 vUv; varying vec4 vBrush; varying vec3 vLocal,vNormal; varying float vLeafVisibility;
 ${painterlyWindGLSL()}
 vec3 leafTurn(vec3 p,float roll,float pitch,float yaw){
  p=vec3(cos(roll)*p.x-sin(roll)*p.y,sin(roll)*p.x+cos(roll)*p.y,p.z);
  p=vec3(p.x,cos(pitch)*p.y-sin(pitch)*p.z,sin(pitch)*p.y+cos(pitch)*p.z);
  return vec3(cos(yaw)*p.x+sin(yaw)*p.z,p.y,-sin(yaw)*p.x+cos(yaw)*p.z);
 }
 void main(){vUv=uv;vBrush=brushData;vLocal=position;vNormal=normalize(mat3(modelMatrix)*normal);vLeafVisibility=1.0;
 vec3 p=position;
 if(brushData.x>8.5){
  float seed=brushData.y,duration=8.0+4.0*fract(seed*13.37),cycle=fract(uTime/duration+leafMotion.w);
  float landing=clamp((cycle-.58)/.20,0.0,1.0),settle=smoothstep(0.0,1.0,landing),angle=seed*6.283185;
  // Integral of 1-smoothstep: arrival speed eases to zero without reversing.
  float flight=clamp((min(cycle,.58)+.20*(landing-pow(landing,3.0)+.5*pow(landing,4.0)))/.68,0.0,1.0);
  // Keep accumulated turns. Both faces may rest flat; pick the closest flat
  // endpoint to the intended flight rotation, never interpolate back to PI/2.
  float landingPitch=1.5707963+3.14159265*floor((angle+9.0-1.5707963)/3.14159265+.5);
  float roll=sin(flight*10.0+angle)*.65*(1.0-settle),pitch=mix(angle,landingPitch,flight),yaw=angle+flight*(2.0+seed*3.0);
  vec3 corner=position-leafMotion.xyz,center=leafMotion.xyz;
  float reach=.25+.4*fract(seed*17.7),sway=.14*sin(flight*12.56637+angle)*sin(flight*3.141593);
  center.xz+=vec2(cos(angle),sin(angle))*reach*flight+vec2(-sin(angle),cos(angle))*sway;
  float verticalExtent=abs(cos(pitch))*(abs(sin(roll)*corner.x)+abs(cos(roll)*corner.y));
  center.y=.012+leafMotion.y*(1.0-flight)+verticalExtent+.035*sin(flight*12.56637+angle)*sin(flight*3.141593);
  p=center+leafTurn(corner,roll,pitch,yaw);vNormal=normalize(mat3(modelMatrix)*leafTurn(normal,roll,pitch,yaw));
  vLeafVisibility=smoothstep(0.0,.045,cycle)*(1.0-smoothstep(.86,.98,cycle));
 }else p.xz+=windAt(plantRoot,plantRoot.x*3.0+plantRoot.y)*brushData.w*.38;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}`,
			fragmentShader: `uniform vec3 uPrimary,uSecondary,uAccent;uniform float uPaint,uBrush;
 varying vec2 vUv; varying vec4 vBrush; varying vec3 vLocal,vNormal; varying float vLeafVisibility;
 ${painterlyBrushGLSL()}
 void main(){float kind=vBrush.x,seed=vBrush.y,x=vUv.x*2.0-1.0,h=vUv.y;
 float stroke=brushStreak(h,seed),vein=0.0,leafEdge=0.0;vec3 base;
 if(kind>8.5){
   // Surface-anchored brush grains remove pixels, never introducing transparent sorting.
   vec2 grainCell=floor(vUv*vec2(22.0,28.0));
   float dissolve=fract(sin(dot(grainCell,vec2(127.1,311.7))+seed*17.0)*43758.5453)*.7+h*.3;
   if(dissolve>=vLeafVisibility)discard;
 }
 if(kind>8.5&&kind<9.5){
   float y=(h-.5)*2.0,width=max(.035,1.0-y*y),edge=abs(x)/width,rim=.91+.065*sin(y*33.0+seed*19.0);
   if(abs(y)>.99||edge>rim)discard;
   vein=(1.0-smoothstep(.025,.075,abs(x)))*.6+step(.94,cos((y-abs(x)*.6)*24.0))*.25;
   leafEdge=smoothstep(.72,.98,edge);base=mix(uPrimary,uAccent,smoothstep(.48,.92,vBrush.z)*.84);
 }else if(kind>7.5){
   // A comb of tapered needles, with an unbroken central twig. Opaque cutouts keep depth reliable.
   float reach=.88*pow(1.0-h,.65)+.055,side=abs(x),row=fract((h-side*.26)*6.0+seed*.7);
   float needle=abs(row-.5),needleWidth=.34*(1.0-side*.48);
   if(side>reach||side>.065&&needle>needleWidth)discard;
   vein=(1.0-smoothstep(.02,.12,needle))*.45;leafEdge=smoothstep(.6,.95,side/reach);
   base=mix(uPrimary,uAccent,smoothstep(.63,.90,vBrush.z)*.6+h*.12);
 }else if(kind>6.5){
   // Three pointed, finely notched leaves per spatial brush stroke; no solid canopy underneath.
   vec2 q=vec2(x,(h-.5)*2.0);float closest=10.0;vec2 leaf=vec2(0.0);
   for(int i=0;i<3;i++){
     float side=float(i)-1.0;vec2 p=q-vec2(side*.39,i==1?.27:-.26);
     float angle=side*.56,c=cos(angle),s=sin(angle);p=mat2(c,-s,s,c)*p;p/=vec2(i==1?.40:.33,i==1?.67:.51);
     float d=abs(p.x)/max(.04,1.0-p.y*p.y);
     if(d<closest&&abs(p.y)<1.0){closest=d;leaf=p;}
   }
   float rim=.93+.065*sin(leaf.y*36.0+seed*19.0);
   if(closest>rim)discard;
   vein=(1.0-smoothstep(.025,.075,abs(leaf.x)))*.6;
   vein+=step(.94,cos((leaf.y-abs(leaf.x)*.6)*24.0))*.25;
   leafEdge=smoothstep(.72,.98,closest);
   base=mix(uPrimary,uAccent,smoothstep(.48,.92,vBrush.z)*.84);
 }else if(kind>.5&&kind<1.5){
   vec2 q=vec2(x,(h-.5)*2.0);float edge=.80+sin(q.y*13.0+seed*41.0)*.09+sin(q.x*19.0+seed*23.0)*.055;
   float shape=pow(abs(q.x),1.6)+pow(abs(q.y),1.7);
   if(shape>edge||shape>.45&&sin(q.y*25.0+q.x*17.0+seed*50.0)>.94)discard;
   base=mix(uPrimary,uAccent,smoothstep(.58,.86,vBrush.z)*.80);
 }else if((kind>1.5&&kind<2.5)||kind>5.5){
   float tip=1.0-smoothstep(.70,1.03,h),rim=.89+stroke*.028;
   if(abs(x+.12*sin(h*5.0+seed*9.0))>rim*tip)discard;
   if(abs(x)>rim*tip-step(.94,sin(h*21.0+seed*47.0))*.065&&h>.2)discard;
   base=kind>5.5?uSecondary*mix(.75,1.15,h):mix(uSecondary,uPrimary,smoothstep(.1,.75,h));base=mix(base,uAccent,step(.78,vBrush.z)*h*.55);
 }else if(kind>2.5&&kind<3.5){
   if(x*x+pow(abs((h-.46)/.57),4.0)>.74+.09*sin(h*19.0+seed*17.0))discard;
   base=mix(uPrimary,uAccent,smoothstep(.58,1.0,h)*.18);
 }else if(kind>3.5&&kind<4.5){if(length(vec2(x,(h-.5)*2.0))>.86)discard;base=uAccent;
 }else{base=uSecondary;}
 float light=.58+.42*max(0.0,dot(normalize(vNormal),normalize(vec3(-.5,1.0,.6))));
 float tone=mix(.63,1.12,smoothstep(.1,.9,vBrush.z));
 float bands=mix(.73,1.12,step(.53,light+vBrush.z*.15));
 float brush=step(.64,sin(h*10.0+seed*37.0+x*2.3));
 float grain=sin(vLocal.x*173.0+sin(vLocal.z*109.0))*sin(vLocal.y*149.0+seed*7.0);
 vec3 paint=base*tone*bands*(1.0+(brush-.5)*.12*uBrush+grain*.035*uBrush);
 if(kind>6.5)paint*=1.0+(vein*.18+leafEdge*.12)*uBrush;
 if(kind<.5){
   float around=vUv.x*6.28318,grooves=sin(around*9.0+sin(vLocal.y*5.0+around*2.0)*.6);
   float cracks=smoothstep(.77,.96,grooves),plates=step(.88,sin(vLocal.y*21.0+around*2.0));
   float knot=length(vec2(sin(around*1.5)*2.8,(vLocal.y-1.05)*6.0));
   float rings=(1.0-smoothstep(.5,1.8,knot))*sin(knot*19.0);
   paint=base*(.64+.36*light)*(1.0+(-cracks*.30-plates*.10+rings*.12+grain*.055)*uBrush);
 }
 gl_FragColor=vec4(mix(base*light,paint,uPaint),1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`
		});
	}

//#endregion
//#region src/objects/demo.js
	function buildObjectDemo(T, spec, renderer, options, createObject) {
		const object = createObject(spec, options), scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, .01, 100);
		const authoredTree = spec.materialFamily === "watercolor-tree", spreadingTree = spec.model === "watercolor-tree-v4", divineFlameDragon = spec.model === "divine-flame-dragon", fireDragon = spec.model === "fire-dragon", orcWarlord = spec.model === "orc-warlord", goblinRaider = spec.model === "goblin-raider", stylizedCreature = divineFlameDragon || fireDragon || orcWarlord || goblinRaider;
		scene.background = new T.Color(stylizedCreature ? "#232732" : authoredTree ? "#1b2320" : "#e4e0d6");
		scene.add(object.group);
		const environment = spec.materialFamily === "scifi" ? createSciFiEnvironment(renderer) : null;
		if (environment) scene.environment = environment.texture;
		const light = new T.DirectionalLight("#fff4df", 2.5);
		light.position.set(-3, 6, 5);
		scene.add(light, light.target);
		scene.add(new T.HemisphereLight("#eff6ff", "#a19383", 2));
		const baseline = authoredTree || stylizedCreature ? [] : object.createBaseline?.() ?? object.materials.map((m) => new T.MeshStandardMaterial({
			color: m.color,
			roughness: 1,
			vertexColors: m.vertexColors
		}));
		let width = 640, height = 440, time = 0, turn = 0, disposed = false;
		let motion = {
			rotate: true,
			wind: !!spec.plant || !!spec.animated,
			fire: true
		};
		const settings = {
			...object.settings,
			...Object.fromEntries((spec.controls ?? []).filter((c) => c.type !== "color").map((c) => [c.key, options?.[c.key] ?? c.default]))
		};
		object.group.updateMatrixWorld(true);
		const bounds = object.animationBounds?.clone() ?? object.modelBounds?.clone() ?? new T.Box3().setFromObject(object.group), center = bounds.getCenter(new T.Vector3());
		let radius = 0;
		const point = new T.Vector3();
		if (stylizedCreature && object.animationBounds) radius = bounds.getBoundingSphere(new T.Sphere()).radius;
		else {
			object.group.traverse((o) => {
				if (!o.isMesh || o.userData.objectEffect || o.userData.previewHelper) return;
				const p = o.geometry.attributes.position;
				for (let i = 0; i < p.count; i++) {
					point.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
					radius = Math.max(radius, point.distanceTo(center));
				}
			});
			radius += spec.plant ? .18 : 0;
			if (object.animationBounds) radius = Math.max(radius, bounds.getBoundingSphere(new T.Sphere()).radius);
		}
		const baseCenter = center.clone().add(new T.Vector3(0, divineFlameDragon ? .35 : orcWarlord ? .16 : goblinRaider ? .16 : 0, 0)), orbitTarget = baseCenter.clone();
		const initialDirection = new T.Vector3(fireDragon || divineFlameDragon ? 3.4 : orcWarlord || goblinRaider ? 2.5 : 3, divineFlameDragon ? 1.35 : fireDragon ? 1.2 : orcWarlord || goblinRaider ? 1.05 : spreadingTree ? 1.15 : 2, orcWarlord || goblinRaider ? 4.4 : divineFlameDragon ? 4.2 : 4).normalize(), framingDirection = initialDirection.clone();
		let distance = 1, fireFraming = false;
		const markerResources = [], markers = [];
		if (object.firePoints) {
			const dot = new T.SphereGeometry(.033, 10, 6), tip = new T.ConeGeometry(.035, .09, 8), line = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, .2)]), material = new T.MeshBasicMaterial({
				color: "#f09034",
				depthWrite: false
			}), lineMaterial = new T.LineBasicMaterial({
				color: "#db7428",
				depthWrite: false
			});
			markerResources.push(dot, tip, line, material, lineMaterial);
			for (const anchor of object.firePoints) {
				const marker = new T.Group();
				marker.name = "preview-marker-" + anchor.name;
				marker.visible = false;
				if (spec.weapon) marker.scale.setScalar(.4);
				const sphere = new T.Mesh(dot, material), cone = new T.Mesh(tip, material);
				cone.rotation.x = Math.PI / 2;
				cone.position.z = .2;
				marker.add(sphere, cone, new T.Line(line, lineMaterial));
				marker.traverse((o) => o.userData.previewHelper = true);
				anchor.add(marker);
				markers.push({
					anchor,
					marker
				});
			}
		}
		function setFirePointMarkers(show, id = "auto") {
			for (const { anchor, marker } of markers) marker.visible = show && (id === "auto" || anchor.name === id);
		}
		function fit() {
			object.group.updateMatrixWorld(true);
			const framed = fireFraming && object.fireBounds ? bounds.clone().union(object.fireBounds).applyMatrix4(object.group.matrixWorld) : null, fitPoints = [];
			if (framed) {
				for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) fitPoints.push(new T.Vector3(x, y, z).applyMatrix4(object.group.matrixWorld));
				for (const anchor of object.firePoints) {
					const start = anchor.getWorldPosition(new T.Vector3()), direction = new T.Vector3(0, 0, 1).applyQuaternion(anchor.getWorldQuaternion(new T.Quaternion()));
					for (const d of [0, object.fireDistance]) {
						const p = start.clone().addScaledVector(direction, d), pad = spec.model === "arc-turret" ? .95 : spec.model === "missile-turret" ? .28 : .21;
						for (const x of [-pad, pad]) for (const y of [-pad, pad]) for (const z of [-pad, pad]) fitPoints.push(p.clone().add(new T.Vector3(x, y, z)));
					}
				}
				framed.setFromPoints(fitPoints);
			}
			const focus = framed ? framed.getCenter(new T.Vector3()) : baseCenter, extent = framed ? framed.getBoundingSphere(new T.Sphere()).radius : radius;
			orbitTarget.copy(focus).multiplyScalar(settings.scale ?? 1);
			distance = extent * (settings.scale === void 0 ? divineFlameDragon ? 1.78 : fireDragon ? 1.68 : orcWarlord ? 2.28 : goblinRaider ? 2.58 : spreadingTree ? 2.05 : 3.3 : 3.8 * Math.max(1, settings.scale / 1.2)) / Math.min(1, camera.aspect);
			if (framed) {
				const right = new T.Vector3().crossVectors(camera.up, framingDirection).normalize(), up = new T.Vector3().crossVectors(framingDirection, right).normalize(), tanV = Math.tan(camera.fov * Math.PI / 360), tanH = tanV * camera.aspect;
				distance = 0;
				for (const point of fitPoints) {
					const v = point.clone().sub(focus);
					distance = Math.max(distance, v.dot(framingDirection) + Math.max(Math.abs(v.dot(up)) / tanV, Math.abs(v.dot(right)) / tanH));
				}
				distance *= 1.08;
			}
			camera.position.copy(orbitTarget).addScaledVector(framed ? framingDirection : initialDirection, distance);
			camera.near = Math.max(.002, radius * .015);
			camera.far = Math.max(radius, extent) * 40 + 10;
			camera.lookAt(orbitTarget);
			camera.updateProjectionMatrix();
			camera.updateMatrixWorld();
		}
		function resize(w, h, ratio = 1) {
			width = Math.max(1, Math.round(w * ratio));
			height = Math.max(1, Math.round(h * ratio));
			const oldAspect = camera.aspect;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			if (oldAspect !== camera.aspect) fit();
		}
		function render({ view = "after" } = {}) {
			if (disposed) return;
			const saved = {
				size: renderer.getSize(new T.Vector2()),
				ratio: renderer.getPixelRatio(),
				target: renderer.getRenderTarget(),
				viewport: renderer.getViewport(new T.Vector4()),
				scissor: renderer.getScissor(new T.Vector4()),
				test: renderer.getScissorTest(),
				auto: renderer.autoClear,
				color: renderer.getClearColor(new T.Color()),
				alpha: renderer.getClearAlpha(),
				space: renderer.outputColorSpace,
				tone: renderer.toneMapping,
				exposure: renderer.toneMappingExposure,
				shadow: renderer.shadowMap.enabled
			};
			const assign = (plain) => object.group.traverse((o) => {
				if (o.isMesh) {
					const i = (plain ? object.materials : baseline).indexOf(o.material);
					if (i >= 0) o.material = (plain ? baseline : object.materials)[i];
				}
			});
			baseline.forEach((m, i) => {
				const source = object.materials[i];
				if (m.uniforms) {
					for (const key of ["uTime", "uBrush"]) m.uniforms[key].value = source.uniforms[key].value;
					for (const key of [
						"uPrimary",
						"uSecondary",
						"uAccent"
					]) m.uniforms[key].value.copy(source.uniforms[key].value);
				} else m.color.copy(source.color);
			});
			try {
				renderer.setPixelRatio(1);
				renderer.setSize(width, height, false);
				renderer.setRenderTarget(null);
				renderer.setViewport(0, 0, width, height);
				renderer.setScissorTest(false);
				renderer.autoClear = true;
				renderer.outputColorSpace = T.SRGBColorSpace;
				renderer.toneMapping = spec.materialFamily === "scifi" ? T.ACESFilmicToneMapping : T.NoToneMapping;
				renderer.toneMappingExposure = 1;
				renderer.shadowMap.enabled = false;
				if (baseline.length && view === "before") {
					assign(true);
					renderer.render(scene, camera);
				} else if (baseline.length && view === "split") {
					renderer.setScissorTest(true);
					renderer.setScissor(0, 0, Math.floor(width / 2), height);
					assign(true);
					renderer.render(scene, camera);
					assign(false);
					renderer.setScissor(Math.floor(width / 2), 0, width - Math.floor(width / 2), height);
					renderer.render(scene, camera);
				} else renderer.render(scene, camera);
			} finally {
				assign(false);
				renderer.setRenderTarget(saved.target);
				renderer.setViewport(saved.viewport);
				renderer.setScissor(saved.scissor);
				renderer.setScissorTest(saved.test);
				renderer.autoClear = saved.auto;
				renderer.setClearColor(saved.color, saved.alpha);
				renderer.outputColorSpace = saved.space;
				renderer.toneMapping = saved.tone;
				renderer.toneMappingExposure = saved.exposure;
				renderer.shadowMap.enabled = saved.shadow;
			}
		}
		function setOptions(values = {}) {
			const v = { ...values };
			const oldScale = settings.scale;
			object.setOptions(v);
			Object.assign(settings, object.settings);
			for (const c of spec.controls ?? []) {
				if (c.type === "color" || !Number.isFinite(v[c.key])) continue;
				settings[c.key] = Math.min(c.max, Math.max(c.min, v[c.key]));
			}
			object.group.scale.setScalar(settings.scale ?? 1);
			for (const m of object.materials) {
				if (m.userData.watercolor) {
					for (const [u, k] of [
						["wcWash", "wash"],
						["wcPaper", "paper"],
						["wcPigment", "pigment"]
					]) if (settings[k] !== void 0) m.userData.watercolor[u].value = settings[k];
				}
				if (m.uniforms?.uBrush && settings.brush !== void 0) m.uniforms.uBrush.value = settings.brush;
			}
			if (oldScale !== settings.scale) fit();
		}
		function reset() {
			time = turn = 0;
			object.reset();
			setOptions(settings);
			object.group.rotation.y = 0;
			fireFraming = false;
			fit();
		}
		function fire(pointId) {
			if (!object.fire) return;
			framingDirection.copy(camera.position).sub(orbitTarget).normalize();
			motion.fire = true;
			fireFraming = true;
			object.fire(pointId && pointId !== "auto" ? { pointId } : {});
			fit();
		}
		function seek(seconds) {
			if (disposed || !Number.isFinite(seconds)) return;
			object.setTime?.(seconds);
			time = object.currentTime ?? seconds;
		}
		function timeline() {
			const duration = object.cycleDuration ?? 0;
			const current = object.currentTime ?? (duration ? (time % duration + duration) % duration : time);
			const clip = typeof object.getAnimations === "function" ? object.getAnimations().find((a) => a.name === object.currentAnimation) : null;
			return {
				time: current,
				duration,
				loop: clip ? clip.loop !== false : true
			};
		}
		setOptions(options);
		fit();
		resize(width, height);
		return {
			scene,
			camera,
			object,
			orbitTarget,
			orbitMin: radius * .7,
			orbitMax: radius * (spec.firing ? 20 : 12),
			render,
			resize,
			reset,
			seek,
			fire,
			stopFire() {
				object.stopFire?.();
			},
			setFirePointMarkers,
			setAnimation(name) {
				object.setAnimation?.(name);
			},
			setMotion(v) {
				motion = {
					...motion,
					...v
				};
			},
			update(dt) {
				const delta = Math.max(0, Math.min(.1, dt || 0));
				time += delta;
				if (motion.wind || motion.fire && object.firing?.active) object.update(delta);
				if (motion.rotate) {
					turn += delta;
					object.group.rotation.y = turn * .3;
				}
			},
			setOptions,
			dispose() {
				if (disposed) return;
				disposed = true;
				for (const { marker } of markers) marker.removeFromParent();
				markerResources.forEach((r) => r.dispose());
				object.dispose();
				baseline.forEach((m) => m.dispose());
				scene.environment = null;
				environment?.dispose();
				scene.clear();
			},
			get isAnimating() {
				return motion.rotate || motion.wind || !!(motion.fire && object.firing?.active);
			},
			get timeline() {
				return timeline();
			},
			get settings() {
				return { ...settings };
			},
			get dimensions() {
				return {
					width,
					height
				};
			},
			get elapsed() {
				return time;
			}
		};
	}

//#endregion
//#region src/objects/lightweight-sword.js
	function createLightweightSword(THREE, options = {}) {
		const settings = {
			primary: "#d7ecf7",
			secondary: "#354960",
			accent: "#75a9d2"
		};
		const group = new THREE.Group();
		group.name = "lightweight-sword";
		group.userData = {
			units: "meters",
			origin: "hilt-base",
			shader: "MeshBasicMaterial"
		};
		const positions = [], ranges = [];
		const add = (geometry, role) => {
			const g = geometry.index ? geometry.toNonIndexed() : geometry, start = positions.length;
			positions.push(...g.attributes.position.array);
			ranges.push({
				start,
				length: positions.length - start,
				role
			});
			if (g !== geometry) g.dispose();
			geometry.dispose();
		};
		const p = [
			.65,
			-.035,
			-.12,
			.65,
			.035,
			-.12,
			.65,
			.035,
			.12,
			.65,
			-.035,
			.12,
			3,
			0,
			0
		], blade = new THREE.BufferGeometry();
		blade.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
		blade.setIndex([
			0,
			2,
			1,
			0,
			3,
			2,
			0,
			1,
			4,
			1,
			2,
			4,
			2,
			3,
			4,
			3,
			0,
			4
		]);
		add(blade, "primary");
		add(new THREE.BoxGeometry(.12, .12, .6).translate(.6, 0, 0), "accent");
		add(new THREE.BoxGeometry(.48, .105, .105).translate(.29, 0, 0), "secondary");
		add(new THREE.BoxGeometry(.14, .16, .16).translate(.02, 0, 0), "accent");
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(positions.length), 3));
		geometry.computeVertexNormals();
		geometry.computeBoundingSphere();
		const material = new THREE.MeshBasicMaterial({ vertexColors: true }), mesh = new THREE.Mesh(geometry, material), color = new THREE.Color();
		mesh.name = "lightweight-sword-mesh";
		group.add(mesh);
		let disposed = false;
		function setOptions(values = {}) {
			if (disposed) return;
			for (const key of [
				"primary",
				"secondary",
				"accent"
			]) if (/^#[0-9a-f]{6}$/i.test(values[key])) settings[key] = values[key];
			const attribute = geometry.attributes.color;
			for (const { start, length, role } of ranges) {
				color.set(settings[role]);
				for (let i = start; i < start + length; i += 3) color.toArray(attribute.array, i);
			}
			attribute.needsUpdate = true;
		}
		setOptions(options);
		const initial = { ...settings };
		function dispose() {
			if (disposed) return;
			disposed = true;
			geometry.dispose();
			material.dispose();
			group.removeFromParent();
			group.clear();
		}
		return {
			group,
			materials: [material],
			stats: Object.freeze({ triangles: positions.length / 9 }),
			setOptions,
			update() {},
			reset() {
				setOptions(initial);
			},
			dispose,
			get settings() {
				return { ...settings };
			},
			get disposed() {
				return disposed;
			}
		};
	}

//#endregion
//#region src/objects/__standalone-entry.js
	function createRuntimeObject(spec, options) {
		return createLightweightSword(three, options);
	}

//#endregion
exports.buildObjectDemo = buildObjectDemo;
exports.createRuntimeObject = createRuntimeObject;
exports.createSciFiEnvironment = createSciFiEnvironment;
exports.createSciFiMaterial = createSciFiMaterial;
exports.createVegetationMaterial = createVegetationMaterial;
exports.createWatercolorMaterial = createWatercolorMaterial;
return exports;
})({}, THREE);
const buildObjectDemo = __vfxModule.buildObjectDemo;
const createRuntimeObject = __vfxModule.createRuntimeObject;
const createSciFiEnvironment = __vfxModule.createSciFiEnvironment;
const createSciFiMaterial = __vfxModule.createSciFiMaterial;
const createVegetationMaterial = __vfxModule.createVegetationMaterial;
const createWatercolorMaterial = __vfxModule.createWatercolorMaterial;

export const defaultOptions={"primary":"#d7ecf7","secondary":"#354960","accent":"#75a9d2"};
export function createGameObject(options={}){return createRuntimeObject({"model":"lightweight-sword","zh":"輕量劍","english":"Lightweight Sword","category":"weapons","description":{"zh":"細長淺色劍刃搭配藍色護手與深色握柄，與斬擊預覽使用同一把劍。","en":"A pale slender blade, blue guard and dark grip—the same sword used in slash previews."},"colors":["#d7ecf7","#354960","#75a9d2"],"weapon":true,"plant":false,"materialFamily":"basic","builderSource":"lightweight-sword","id":"object-lightweight-sword","name":"輕量劍","controls":[{"key":"primary","label":"主色","en":"Primary color","type":"color","default":"#d7ecf7"},{"key":"secondary","label":"輔色","en":"Secondary color","type":"color","default":"#354960"},{"key":"accent","label":"點綴色","en":"Accent color","type":"color","default":"#75a9d2"}],"adapter":"object","objectDemo":true,"custom":true,"turret":false,"firing":false},{...defaultOptions,...options});}
export default createGameObject;
