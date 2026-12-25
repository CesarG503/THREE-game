import { animate } from "animejs/animation";
import { createTimeline } from "animejs/timeline";
import { toAnimeEase } from "./MotionTimeline";
import { resolveBackgroundTrack, type MotionBackgroundProperty, type MotionBackgroundScene, type MotionBackgroundTrack } from "./ViperMotion";

const COLORS = ["#facc15", "#f43f5e", "#38bdf8", "#a855f7", "#10b981", "#fb923c"];
export const CUBE_DEFAULTS: MotionBackgroundScene = { layout:"scatter", count:12, colors:COLORS, size:34, spread:1, depth:500, perspective:850, positionX:0, positionY:0, positionZ:0, formation:1, speed:1, intensity:.55, orbit:.5, cameraX:0, cameraY:0, rotation:0, glow:.5 };
const hash = (n:number) => { const x=Math.sin(n*127.1)*43758.5453; return x-Math.floor(x); };
export interface DeathCubePlayOptions { labels?: Record<string, number>; ambientStart?: number; }
export interface DeathCubeScene { element:HTMLElement; play:(tracks:MotionBackgroundTrack[],autoplay?:boolean,options?:DeathCubePlayOptions)=>void; seek:(time:number,paused?:boolean)=>void; dispose:()=>void; }

function installStyle() {
	if (document.getElementById("viper-death-cubes-style")) return;
	const style=document.createElement("style"); style.id="viper-death-cubes-style";
	style.textContent=`
	.viper-death-cubes{position:absolute;inset:0;overflow:clip;pointer-events:none;transform-style:preserve-3d}
	.viper-cube-ambient{position:absolute;inset:0;transform-style:preserve-3d;animation:viper-cube-breathe var(--ambient-duration) ease-in-out infinite alternate}
	.viper-cube-world{position:absolute;inset:0;transform-style:preserve-3d}
	.viper-death-cube{position:absolute;left:50%;top:50%;width:var(--size);height:var(--size);margin:calc(var(--size)/-2);transform-style:preserve-3d}
	.viper-cube-body{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(-24deg) rotateY(32deg)}
	.viper-death-cube-face{position:absolute;inset:0;box-sizing:border-box;backface-visibility:hidden;border:1px solid rgba(255,255,255,.22);background:linear-gradient(145deg,rgba(255,255,255,.32),transparent 42%,rgba(0,0,0,.42)),var(--color)}
	.viper-death-cube-face:nth-child(1){transform:translateZ(calc(var(--size)/2))}
	.viper-death-cube-face:nth-child(2){transform:rotateY(180deg) translateZ(calc(var(--size)/2));opacity:.55}
	.viper-death-cube-face:nth-child(3){transform:rotateY(90deg) translateZ(calc(var(--size)/2));opacity:.8}
	.viper-death-cube-face:nth-child(4){transform:rotateY(-90deg) translateZ(calc(var(--size)/2));opacity:.68}
	.viper-death-cube-face:nth-child(5){transform:rotateX(90deg) translateZ(calc(var(--size)/2))}
	.viper-death-cube-face:nth-child(6){transform:rotateX(-90deg) translateZ(calc(var(--size)/2));opacity:.4}
	@keyframes viper-cube-breathe{from{transform:translate3d(0,0,0) rotateZ(-1deg)}to{transform:translate3d(var(--orbit-x),var(--orbit-y),var(--orbit-z)) rotateZ(1deg)}}
	.viper-death-cubes.legacy .viper-cube-ambient{animation:none}
	.viper-death-cubes.legacy .viper-cube-body{animation:viper-cube-drift var(--duration) ease-in-out infinite alternate;animation-delay:var(--delay)}
	.viper-death-cubes.legacy .viper-death-cube-face{box-shadow:inset -9px -9px 18px rgba(0,0,0,.35),0 0 20px var(--color)}
	@keyframes viper-cube-drift{from{transform:translate3d(0,10px,0) rotateX(-24deg) rotateY(32deg)}to{transform:translate3d(22px,-28px,0) rotateX(18deg) rotateY(150deg)}}
	@media(prefers-reduced-motion:reduce){.viper-cube-ambient{animation:none}}`;
	document.head.appendChild(style);
}

export function createDeathCubeScene(config?:MotionBackgroundScene,reducedMotion=false):DeathCubeScene {
	installStyle();
	const baseParams={...CUBE_DEFAULTS,...config,colors:config?.colors||COLORS};
	const params={...baseParams};
	const legacy=!config;
	const element=document.createElement("div"); element.className=legacy?"viper-death-cubes legacy":"viper-death-cubes"; element.setAttribute("aria-hidden","true");
	const ambient=document.createElement("div");ambient.className="viper-cube-ambient";element.appendChild(ambient);
	const world=document.createElement("div"); world.className="viper-cube-world"; ambient.appendChild(world);
	const cubes:HTMLElement[]=[];
	for(let i=0;i<params.count;i++){
		const cube=document.createElement("div"); cube.className="viper-death-cube";
		const body=document.createElement("div"); body.className="viper-cube-body";
		for(let face=0;face<6;face++){const side=document.createElement("span");side.className="viper-death-cube-face";body.appendChild(side);}
		cube.appendChild(body);world.appendChild(cube);cubes.push(cube);
	}
	const render=()=>{
		element.style.perspective=`${params.perspective}px`;
		ambient.style.setProperty("--ambient-duration",`${Math.max(3,9/Math.max(.1,params.speed))}s`);
		ambient.style.setProperty("--orbit-x",`${params.orbit*42}px`);
		ambient.style.setProperty("--orbit-y",`${-params.orbit*32}px`);
		ambient.style.setProperty("--orbit-z",`${params.orbit*130}px`);
		ambient.style.animation=reducedMotion||params.speed===0?"none":"";
		world.style.transform=`translate3d(${params.positionX}cqmin,${params.positionY}cqmin,${params.positionZ}px) rotateX(${params.cameraX}deg) rotateY(${params.cameraY}deg) rotateZ(${params.rotation}deg)`;
		for(let i=0;i<cubes.length;i++){
			const cube=cubes[i],t=(i+.5)/cubes.length,angle=i*2.39996;
			if(legacy){
				cube.style.left=`${8+(i*43)%88}%`;cube.style.top=`${7+(i*31)%79}%`;cube.style.transform="rotateX(-24deg) rotateY(32deg)";
				cube.style.setProperty("--size",`${20+(i%4)*10}px`);cube.style.setProperty("--color",COLORS[i%COLORS.length]);
				cube.style.setProperty("--duration",`${6+i%5}s`);cube.style.setProperty("--delay",`${-i*.7}s`);
				cube.style.opacity=".55";(cube.firstElementChild as HTMLElement).style.animation=reducedMotion?"none":"";continue;
			}
			const scatterX=(hash(i+11)-.5)*82*params.spread;
			const scatterY=(hash(i+19)-.5)*65*params.spread;
			const scatterZ=(hash(i+31)-.62)*params.depth;
			let targetX=scatterX,targetY=scatterY,targetZ=scatterZ;
			if(params.layout==="orbital"){const r=(12+hash(i+2)*24)*params.spread;targetX=Math.cos(angle)*r;targetY=Math.sin(angle)*r*.72;targetZ=(hash(i+7)-.5)*params.depth;}
			else if(params.layout==="tunnel"){const r=(5+t*35)*params.spread;targetX=Math.cos(angle)*r;targetY=Math.sin(angle)*r*.65;targetZ=(t-.72)*params.depth;}
			const blend=params.formation;
			const x=scatterX+(targetX-scatterX)*blend,y=scatterY+(targetY-scatterY)*blend,z=scatterZ+(targetZ-scatterZ)*blend;
			cube.style.transform=`translate3d(${x}cqmin,${y}cqmin,${z}px)`;
			cube.style.setProperty("--size",`${params.size*(.65+hash(i+37)*.8)}px`);
			cube.style.setProperty("--color",params.colors[i%params.colors.length]);
			cube.style.boxShadow=params.glow>0?`0 0 ${Math.round(params.glow*12)}px ${params.colors[i%params.colors.length]}`:"";
			const faces=(cube.firstElementChild as HTMLElement).children;
			for(let face=0;face<faces.length;face++)(faces[face] as HTMLElement).style.opacity=String(params.intensity*[1,.55,.8,.68,1,.4][face]);
		}
	};
	type AmbientAnimation = { anim: ReturnType<typeof animate>; initialDelay: number };
	type AmbientSeeker = { property: MotionBackgroundProperty; start: number; duration: number; alternate: boolean; values: number[]; proxy: { v: number }; anim: ReturnType<typeof animate> };
	const paramValues = params as unknown as Record<string, number>;
	let timeline: ReturnType<typeof createTimeline> | null = null;
	let ambientAnimations: AmbientAnimation[] = [];
	let ambientSeekers: AmbientSeeker[] = [];
	let currentAmbientStart = 0;
	let enterInitialParams = { ...baseParams };
	const cancelAnimations = () => {
		timeline?.cancel(); timeline = null;
		for (const item of ambientAnimations) item.anim.cancel();
		ambientAnimations = [];
		for (const seeker of ambientSeekers) seeker.anim.cancel();
		ambientSeekers = [];
	};
	const play = (tracks: MotionBackgroundTrack[], autoplay = true, options?: DeathCubePlayOptions) => {
		cancelAnimations();
		Object.assign(params, baseParams);
		enterInitialParams = { ...baseParams };
		currentAmbientStart = 0;
		const resolved = (tracks || []).map((track) => ({ property: track.property, ...resolveBackgroundTrack(track, options?.labels) }));
		const enterTracks = resolved.filter((t) => t.phase === "enter").sort((a, b) => a.start - b.start);
		const ambientTracks = resolved.filter((t) => t.phase === "ambient").sort((a, b) => a.start - b.start);
		if (reducedMotion) {
			for (const track of [...enterTracks].sort((a, b) => (a.start + a.duration) - (b.start + b.duration))) {
				if (track.values.length > 0) paramValues[track.property] = track.values[track.values.length - 1]!;
			}
			enterInitialParams = { ...params };
			render();
			return;
		}
		if (!resolved.length) { render(); return; }
		const enterEnd = enterTracks.reduce((max, t) => Math.max(max, t.start + t.duration), 0);
		currentAmbientStart = options?.ambientStart !== undefined ? Math.max(0, options.ambientStart) : enterEnd;
		const seenEnter = new Set<string>();
		for (const track of enterTracks) {
			if (!seenEnter.has(track.property) && track.values.length > 0) {
				seenEnter.add(track.property);
				paramValues[track.property] = track.values[0]!;
			}
		}
		enterInitialParams = { ...params };
		if (enterTracks.length) {
			timeline = createTimeline({ autoplay: false, onUpdate: render });
			for (const track of enterTracks) {
				timeline.add(params, { [track.property]: track.values, duration: track.duration, ease: toAnimeEase(track.ease) }, track.start);
			}
			timeline.seek(0);
		}
		for (const track of ambientTracks) {
			if (!track.values.length) continue;
			const ease = toAnimeEase(track.ease);
			const seekProxy = { v: track.values[0]! };
			const seekAnim = animate(seekProxy, { v: track.values, duration: track.duration, ease, autoplay: false });
			ambientSeekers.push({ property: track.property, start: track.start, duration: track.duration, alternate: track.alternate, values: track.values, proxy: seekProxy, anim: seekAnim });
			if (track.duration > 0) {
				const initialDelay = currentAmbientStart + track.start;
				if (autoplay && initialDelay === 0 && !seenEnter.has(track.property)) paramValues[track.property] = track.values[0]!;
				const liveProxy = { v: track.values[0]! };
				const liveAnim = animate(liveProxy, {
					v: track.values,
					duration: track.duration,
					delay: initialDelay,
					loop: true,
					alternate: track.alternate,
					ease,
					autoplay,
					onUpdate: () => { paramValues[track.property] = liveProxy.v; render(); },
				});
				ambientAnimations.push({ anim: liveAnim, initialDelay });
			}
		}
		render();
		if (autoplay) timeline?.play();
	};
	const seek = (time: number, paused = true) => {
		if (reducedMotion) { render(); return; }
		const clampedTime = Math.max(0, time);
		for (const item of ambientAnimations) item.anim.pause();
		Object.assign(params, enterInitialParams);
		if (timeline) {
			timeline.reset();
			timeline.seek(clampedTime, true);
			if (paused) timeline.pause();
			else if (clampedTime < timeline.duration) timeline.play();
		}
		for (const seeker of ambientSeekers) {
			const t = clampedTime - currentAmbientStart - seeker.start;
			if (t < 0) continue;
			if (seeker.duration <= 0) { paramValues[seeker.property] = seeker.values[seeker.values.length - 1]!; continue; }
			const k = Math.floor(t / seeker.duration);
			const frac = t - k * seeker.duration;
			const localTime = seeker.alternate && (k % 2 === 1) ? seeker.duration - frac : frac;
			seeker.anim.reset();
			if (localTime > 0) seeker.anim.seek(localTime, true);
			paramValues[seeker.property] = seeker.proxy.v;
		}
		if (!paused) {
			for (const item of ambientAnimations) {
				item.anim.seek(clampedTime - item.initialDelay, true);
				item.anim.play();
			}
		}
		if (paused) { ambient.style.animationDelay = `-${clampedTime / 1000}s`; ambient.style.animationPlayState = "paused"; }
		else ambient.style.animationPlayState = "running";
		render();
	};
	const dispose = () => { cancelAnimations(); element.remove(); };
	render();return{element,play,seek,dispose};
}

/** Compatibility entry point for older backgrounds and the Studio canvas. */
export function createDeathCubeBackground(reducedMotion=false,config?:MotionBackgroundScene):HTMLElement{return createDeathCubeScene(config,reducedMotion).element;}
