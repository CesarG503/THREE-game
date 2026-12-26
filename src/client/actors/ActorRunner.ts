import { ownPointAt } from '../../../server/shared/actorContract';
import type { ActorAction, ActorDefinition, ActorRoutePoint, ActorRoutine, ActorShot, ActorVec3 } from '../../../server/shared/actorContract';

export interface ActorWorld {
	position(): ActorVec3;
	moveTowards(target: ActorVec3, speed: number, dt: number): { arrived: boolean; blocked: boolean };
	turnTowards(yaw: number, dt: number): boolean;
	faceTarget(action: ActorAction): number | null;
	playEmote(id: string, loop: boolean): number | null;
	stopEmote(): void;
	resolvePlace(objectId: string, placeId: string): { approach: ActorVec3; use: ActorVec3; yaw: number; enabled: boolean; name?: string; seat?: ActorVec3 } | null;
	/** Goes down onto a seat a little more each time; true once seated. */
	sit?(seat: ActorVec3, dt: number): boolean;
	/** Back on its feet where it was before sitting; true once standing. `at once` when the routine is cut short. */
	stand?(dt: number, atOnce?: boolean): boolean;
	claimPlace(objectId: string, placeId: string): 'ok' | 'busy';
	releasePlace(objectId: string, placeId: string): void;
	say(text: string, seconds: number): void;
	openTalk(conversationId: string, waitSeconds: number): void;
	emitSignal(signal: string): void;
	/** Takes a lift a little further each time. Null cuts it short. */
	ride?(action: { id: string; objectId: string; stop: number } | null, dt: number): "going" | "done" | "failed";
	/** A camera moment starts; the runner only keeps its time. */
	showShot?(actionId: string, shot: ActorShot): void;
	status(text: string, level: 'info' | 'warn'): void;
}

/** The same height the editor accepts when it checks a walk. */
const OTHER_FLOOR = 1.2;
type Phase = 'idle' | 'walking' | 'claiming' | 'using' | 'turning' | 'sitting' | 'rising' | 'actions' | 'returning' | 'waiting' | 'blocked' | 'interrupted' | 'finished';
export interface ActorRunnerState { phase: Phase; routineId: string | null; pointIndex: number; actionId: string | null; label: string }
type Context = { routine: ActorRoutine; index: number; direction: number; phase: Phase; actionIndex: number; remaining: number; actionStarted: boolean; failures: number; moved: boolean; pause: number; claimTime: number };
const distance = (a: ActorVec3, b: ActorVec3) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);

export class ActorRunner {
	state: ActorRunnerState = { phase: 'idle', routineId: null, pointIndex: 0, actionId: null, label: 'Detenido' };
	onRoutineEnd?: (routineId: string) => void;
	private ctx: Context | null = null;
	private principal: Context | null = null;
	private reservation: { objectId: string; placeId: string } | null = null;
	private interruptedPhase: Phase | null = null;
	private retries = 0;
	private stuckTime = 0;
	/** Seconds in a row pushing against something; a one-frame bump on the floor is not an obstacle. */
	private pushTime = 0;
	private stuckOrigin: ActorVec3 | null = null;
	private retryDelay = 0;
	private blockedPhase: Phase = 'walking';
	private talkDone = false;
	private disposed = false;
	constructor(private definition: ActorDefinition, private world: ActorWorld) {
		if (definition.routines.some(r => r.id === 'main')) this.startRoutine('main');
	}
	startRoutine(id: string): void {
		if (this.disposed) return;
		const routine = this.definition.routines.find(r => r.id === id);
		if (!routine) { this.world.status('No se encontró la rutina.', 'warn'); return; }
		if (this.ctx?.routine.id === 'main' && id !== 'main') {
			this.principal = { ...this.ctx, phase: this.interruptedPhase ?? this.ctx.phase };
			// The talk that sent the actor here is over: do not ask again on the way back.
			if (this.currentAction()?.type === 'talk' && this.ctx.actionStarted) { this.principal.actionIndex++; this.principal.actionStarted = false; }
		}
		else if (id === 'main') this.principal = null;
		this.release(); this.world.stopEmote(); this.resetMovement();
		this.interruptedPhase = null; this.talkDone = false;
		this.ctx = { routine, index: 0, direction: 1, phase: 'walking', actionIndex: 0, remaining: 0, actionStarted: false, failures: 0, moved: false, pause: 0, claimTime: 0 };
		this.sync();
	}
	/** Where another client can carry on from. */
	get progress() {
		const c = this.ctx;
		return { routineId: c?.routine.id ?? null, point: c?.index ?? 0, action: c ? c.actionIndex + (c.actionStarted && this.currentAction()?.type !== 'ride' ? 1 : 0) : 0, direction: c?.direction ?? 1, done: c?.phase === 'finished' };
	}
	/** Carries on from someone else's progress: walks to the pending point and goes on with its next card. */
	restore(at: { routineId: string | null; point: number; action: number; direction: number; done: boolean }): void {
		if (at.routineId && at.routineId !== 'main') this.startRoutine(at.routineId);
		const c = this.ctx; if (!c || c.routine.id !== at.routineId) return;
		c.index = Math.max(0, Math.min(at.point, c.routine.points.length - 1)); c.actionIndex = at.action; c.direction = at.direction === -1 ? -1 : 1;
		if (at.done) c.phase = 'finished';
		this.sync();
	}
	interrupt(_reason: string): void {
		if (!this.ctx || this.interruptedPhase || this.ctx.phase === 'finished') return;
		this.interruptedPhase = this.ctx.phase;
		if (this.currentAction()?.type === 'emote' && this.ctx.actionStarted) { this.world.stopEmote(); this.ctx.actionStarted = false; }
		this.ctx.phase = 'interrupted'; this.sync();
	}
	resume(): void { if (this.ctx && this.interruptedPhase) { this.ctx.phase = this.interruptedPhase; this.interruptedPhase = null; this.sync(); } }
	talkFinished(): void { if (this.currentAction()?.type === 'talk' && this.ctx?.actionStarted) this.talkDone = true; }
	stop(): void { this.release(); this.world.stopEmote(); this.ctx = null; this.principal = null; this.interruptedPhase = null; this.resetMovement(); this.sync(); }
	dispose(): void { this.stop(); this.disposed = true; }
	update(dt: number): void {
		if (!Number.isFinite(dt) || dt <= 0 || !this.ctx || this.interruptedPhase) return;
		let left = Math.min(dt, .5);
		for (let i = 0; i < 5 && left > 1e-9; i++) { const step = Math.min(.1, left); left -= step; if (this.step(step)) break; }
		this.sync();
	}
	private currentAction(): ActorAction | undefined { return this.ctx?.routine.points[this.ctx.index]?.actions[this.ctx.actionIndex]; }
	private release(): void { this.world.stand?.(0, true); this.world.ride?.(null, 0);  if (this.reservation) { this.world.releasePlace(this.reservation.objectId, this.reservation.placeId); this.reservation = null; } }
	private resetMovement(): void { this.retries = 0; this.stuckTime = 0; this.pushTime = 0; this.stuckOrigin = null; this.retryDelay = 0; }
	private place(point: ActorRoutePoint) { return this.world.resolvePlace(point.objectId ?? '', point.placeId ?? ''); }
	private step(dt: number): boolean {
		const c = this.ctx!; const point = c.routine.points[c.index];
		if (c.phase === 'finished' || c.phase === 'idle') return true;
		if (!point) { this.finish(); return true; }
		if (c.pause > 0) { c.pause = Math.max(0, c.pause - dt); return true; }
		if (c.phase === 'actions') { this.action(dt, point); return false; }
		if (c.phase === 'blocked' && this.retryDelay <= 0) c.phase = this.blockedPhase;
		if (this.definition.gait === 'still') { c.phase = 'actions'; return false; }
		const place = point.kind === 'place' ? this.place(point) : null;
		if (point.kind === 'place' && (!place || !place.enabled)) { this.world.status('El lugar no existe o está deshabilitado.', 'warn'); this.release(); this.next(false); return true; }
		if (c.phase === 'claiming') {
			const objectId = point.objectId ?? '', placeId = point.placeId ?? '';
			if (this.world.claimPlace(objectId, placeId) === 'ok') { this.reservation = { objectId, placeId }; c.phase = 'using'; c.claimTime = 0; }
			else { if (!c.claimTime) this.world.status(`Esperando que se libere ${place!.name ?? placeId}`, 'info'); c.claimTime += dt; if (c.routine.busy === 'skip' || c.claimTime >= c.routine.busyWaitSeconds) { this.world.status(`No se pudo usar ${place!.name ?? placeId}: sigue ocupado.`, 'warn'); this.next(false); return true; } }
			return false;
		}
		if (c.phase === 'turning') { if (this.world.turnTowards(place!.yaw, dt)) c.phase = place!.seat && this.world.sit ? 'sitting' : 'actions'; return false; }
		if (c.phase === 'sitting') { if (!place!.seat || this.world.sit!(place!.seat, dt)) c.phase = 'actions'; return false; }
		if (c.phase === 'rising') { if (this.world.stand!(dt)) c.phase = 'returning'; return false; }
		if (c.phase === 'blocked') { this.retryDelay = Math.max(0, this.retryDelay - dt); if (this.retryDelay > 0) return true; c.phase = this.blockedPhase; }
		const target = c.phase === 'using' ? place!.use : c.phase === 'returning' ? place!.approach : place?.approach ?? point.pos;
		if (!target) { this.world.status('El punto no tiene posición.', 'warn'); this.next(false); return true; }
		if (this.retryDelay > 0) { this.retryDelay = Math.max(0, this.retryDelay - dt); if (this.retryDelay > 0) return true; }
		const before = { ...this.world.position() }; let result = this.world.moveTowards(target, this.definition.speed, dt); const after = { ...this.world.position() };
		// Right under or over the place is not the place.
		if (place && result.arrived && Math.abs(after.y - target.y) > OTHER_FLOOR) result = { arrived: false, blocked: true };
		if (distance(before, after) > 1e-5) c.moved = true;
		const dx = after.x-before.x, dy = after.y-before.y, dz = after.z-before.z;
		const passed = (target.x-before.x)*dx + (target.y-before.y)*dy + (target.z-before.z)*dz >= (target.x-before.x)**2 + (target.y-before.y)**2 + (target.z-before.z)**2;
		if (result.arrived || (!point.stop && c.phase === 'walking' && (distance(after, target) <= .2 || passed))) {
			this.resetMovement();
			if (c.phase === 'returning') { this.release(); this.next(true); return true; }
			if (c.phase === 'using') c.phase = 'turning';
			else if (point.kind === 'place' && point.stop) c.phase = 'claiming';
			else c.phase = 'actions';
			return false;
		}
		if (!this.stuckOrigin) this.stuckOrigin = before;
		this.stuckTime += dt;
		this.pushTime = result.blocked ? this.pushTime + dt : 0;
		const pushing = this.pushTime >= .25;
		if (distance(this.stuckOrigin, after) >= .5) { this.retries = 0; this.stuckOrigin = after; this.stuckTime = 0; }
		if (pushing || this.stuckTime >= 1.5) {
			this.pushTime = 0;
			if (pushing || distance(this.stuckOrigin, after) < .1) { this.retries++; this.retryDelay = this.retries <= 3 ? 1 : 5; if (this.retries > 3) { if (c.phase !== 'blocked') this.blockedPhase = c.phase; c.phase = 'blocked'; this.world.status('El camino está bloqueado. Voy a volver a intentar.', 'warn'); } }
			else this.retries = 0;
			this.stuckOrigin = after; this.stuckTime = 0;
		}
		return false;
	}
	private action(dt: number, point: ActorRoutePoint): void {
		const c = this.ctx!; const a = point.actions[c.actionIndex];
		if (!a && this.reservation && this.alone(c)) { c.actionIndex = 0; c.actionStarted = false; if (!point.actions.length) c.pause = 1; return; }
		if (!a) { if (this.reservation) c.phase = this.world.stand ? 'rising' : 'returning'; else this.next(true); return; }
		if (!c.actionStarted) {
			c.actionStarted = true;
			switch (a.type) {
				case 'wait': c.remaining = a.seconds; break;
				case 'emote': { const duration = this.world.playEmote(a.emoteId, a.seconds !== null); if (duration === null || duration <= 0) { this.world.status('No se puede reproducir el emote.', 'warn'); this.advanceAction(); return; } c.remaining = a.seconds ?? duration; break; }
				case 'talk': c.remaining = a.waitSeconds; this.talkDone = false; this.world.openTalk(a.conversationId, a.waitSeconds); break;
				case 'say': this.world.say(a.text, a.seconds); this.advanceAction(); return;
				case 'signal': this.world.emitSignal(a.signal); this.advanceAction(); return;
				case 'look': case 'ride': break;
				case 'routine': this.advanceAction(); this.startRoutine(a.routineId); return;
				case 'shot': c.remaining = a.shot.seconds; if (a.shot.emoteId) this.world.playEmote(a.shot.emoteId, true); this.world.showShot?.(a.id, a.shot); break;
			}
		}
		if (a.type === 'look') { const yaw = this.world.faceTarget(a); if (yaw === null || this.world.turnTowards(yaw, dt)) this.advanceAction(); return; }
		if (a.type === 'ride') { const went = this.world.ride?.(a, dt) ?? 'failed'; if (went === 'failed') this.world.status('No pude tomar el ascensor.', 'warn'); if (went !== 'going') this.advanceAction(); return; }
		c.remaining -= dt;
		if (c.remaining <= 1e-9 || (a.type === 'talk' && this.talkDone)) { if (a.type === 'emote' || (a.type === 'shot' && a.shot.emoteId)) this.world.stopEmote(); this.advanceAction(); }
	}
	/** Repeating a routine with nowhere else to go: it stays in its place, seated if it is a seat. */
	private alone(c: Context): boolean { return c.routine.mode === 'loop' && c.routine.points.every((p, i) => p.auto || i === c.index); }
	private advanceAction(): void { const c = this.ctx!; c.actionIndex++; c.actionStarted = false; c.remaining = 0; }
	private next(success: boolean): void {
		const c = this.ctx!; if (!success) c.failures++;
		c.actionIndex = 0; c.actionStarted = false; c.remaining = 0; c.claimTime = 0; c.phase = 'walking'; this.resetMovement();
		const n = c.routine.points.length;
		let next = c.index + c.direction; let boundary = next >= n || next < 0;
		if (boundary && c.routine.mode === 'once') { if (c.failures >= n) this.world.status('No se pudo completar ningún punto de la rutina.', 'warn'); this.finish(); return; }
		if (boundary) {
			// Every point failed (all places taken or missing): wait and look again, never spin.
			if (c.failures >= n) { this.world.status('No se pudo completar ningún punto de la rutina. Vuelvo a intentar en 5 s.', 'warn'); c.pause = 5; }
			else if (!c.moved) c.pause = 1;
			c.moved = false; c.failures = 0;
			if (c.routine.mode === 'pingpong' && n > 1) { c.direction *= -1; next = c.index + c.direction; } else next = 0;
			// With a single destination the rest are only the turns to get there: going back to the first one would cross the walls they avoid.
			const own = c.routine.points.findIndex((p) => !p.auto);
			if (c.routine.mode === 'loop' && own >= 0 && c.routine.points.every((p, i) => p.auto || i === own)) next = own;
		}
		c.index = next;
	}
	private finish(): void {
		const c = this.ctx!; this.release(); this.world.stopEmote(); c.phase = 'finished';
		const id = c.routine.id; this.sync(); if (c.routine.mode === 'once') this.onRoutineEnd?.(id);
		if (this.ctx === c && id !== 'main' && this.principal) {
			// Back to the main routine: walk to the pending point first, then go on with its next pending action.
			const back = this.principal; this.principal = null; this.ctx = back; this.resetMovement();
			if (back.phase === 'returning' || back.phase === 'rising') this.next(true); else if (back.phase !== 'finished') back.phase = 'walking';
			if (this.currentAction()?.type === 'emote') back.actionStarted = false;
			this.sync();
		}
	}
	private sync(): void {
		const c = this.ctx; if (!c) { this.state = { phase: 'idle', routineId: null, pointIndex: 0, actionId: null, label: 'Detenido' }; return; }
		const own = ownPointAt(c.routine, c.index), point = own?.point; const placeName = point?.kind === 'place' ? this.place(point)?.name ?? 'el lugar' : `punto ${own?.number}`; const a = c.phase === 'actions' ? this.currentAction() : undefined;
		let label = c.phase === 'finished' ? (point ? 'Rutina terminada' : 'Quieto') : c.phase === 'interrupted' ? 'Interrumpido' : c.phase === 'blocked' ? 'Camino bloqueado' : !point ? 'Quieto' : c.pause > 0 ? 'En pausa' : `Caminando a ${placeName}`;
		if (a?.type === 'wait') label = `Esperando ${Math.max(0, Math.ceil(c.remaining))} s`;
		else if (a) label = `Trabajando · ${a.type === 'emote' ? 'Emote' : a.type === 'talk' ? 'Conversación' : a.type === 'look' ? 'Mirar' : a.type === 'say' ? 'Hablar' : a.type === 'shot' ? 'Cámara' : a.type === 'ride' ? 'Ascensor' : a.type === 'routine' ? 'Cambiar rutina' : 'Señal'}`;
		else if (c.phase === 'sitting') label = 'Sentándose';
		else if (c.phase === 'rising') label = 'Levantándose';
		else if (c.phase === 'claiming') label = `Esperando que se libere ${placeName}`;
		this.state = { phase: c.phase, routineId: c.routine.id, pointIndex: c.index, actionId: a?.id ?? null, label };
	}
}
