/**
 * The game data a Viper Motion composition may present, derived once from what the game already exposes:
 * map logic signals, the running timed block of the logic sequence, and the local character's health.
 *
 * Shared by every presenter of that data (the Motion HUD over the screen and World Motion surfaces in the map),
 * so the countdown, phase and critical-health rules exist once. It only forwards to `MotionGameSink`, the
 * renderer's authorized API, which accepts the contract's closed variable, data and event lists.
 */
import type { AuthorizedDataSnapshot, InteractiveEventPayload } from "../../ui/studio/InteractiveMotionRuntime";

/** Health ratio under which `health_critical` fires once (it re-arms when health goes back above it). */
export const HEALTH_CRITICAL_RATIO = 0.25;
/** Repeating events (damage ticks, a signal fired every frame) reach the composition at most this often. */
export const MOTION_EVENT_MIN_INTERVAL_MS = 120;

export interface MotionGameSink {
	setVariables(variables: Record<string, string>): void;
	setAuthorizedData?(snapshot: AuthorizedDataSnapshot): void;
	dispatchEvent?(event: InteractiveEventPayload): unknown;
}

export class MotionGameFeed {
	/** Text variables as last sent, so a presenter added later starts from the current state. */
	readonly variables: Record<string, string> = {};
	readonly data: AuthorizedDataSnapshot = {};
	private lastHealth: number | null = null;
	private criticalArmed = true;
	private lastWholeSecond: number | null = null;

	private readonly lastEventAt = new Map<string, number>();

	constructor(private readonly sink: MotionGameSink, private readonly now: () => number = () => performance.now()) {}

	/** Gameplay can repeat an event every frame; the presentation only needs it a few times a second. */
	private emit(event: InteractiveEventPayload) {
		const key = event.signalName ? `${event.type}:${event.signalName}` : event.type;
		const at = this.now();
		const last = this.lastEventAt.get(key);
		if (last !== undefined && at - last < MOTION_EVENT_MIN_INTERVAL_MS) return;
		if (this.lastEventAt.size >= 64 && !this.lastEventAt.has(key)) this.lastEventAt.clear();
		this.lastEventAt.set(key, at);
		this.sink.dispatchEvent?.(event);
	}

	private send(variables: Record<string, string> | null, data: AuthorizedDataSnapshot | null) {
		if (variables) {
			Object.assign(this.variables, variables);
			this.sink.setVariables(variables);
		}
		if (data) {
			Object.assign(this.data, data);
			this.sink.setAuthorizedData?.(data);
		}
	}

	/** Map logic signal (sequences, buttons, triggers) as emitted by `game.emitSignal`. */
	onLogicSignal(signalName: string): void {
		if (typeof signalName !== "string" || !signalName) return;
		this.send({ last_signal: signalName }, null);
		this.emit({ type: "logic_signal", signalName });
	}

	/** The local character's `healthChanged` payload. Derives `damage_taken` and `health_critical` edges. */
	onHealthChanged(current: number, max: number): void {
		if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return;
		const ratio = Math.max(0, Math.min(1, current / max));
		const data = { health: current, max_health: max, health_ratio: ratio };
		this.send({ health: String(Math.round(current)), max_health: String(Math.round(max)) }, data);
		if (this.lastHealth !== null && current < this.lastHealth) this.emit({ type: "damage_taken", data });
		if (ratio > 0 && ratio <= HEALTH_CRITICAL_RATIO && this.criticalArmed) {
			this.criticalArmed = false;
			this.sink.dispatchEvent?.({ type: "health_critical", data });
		} else if (ratio > HEALTH_CRITICAL_RATIO) {
			this.criticalArmed = true;
		}
		this.lastHealth = current;
	}

	/**
	 * A running timed block of the map's logic sequence (LogicSystem `time_wait`): remaining seconds and the
	 * block index. Fires `countdown_tick` once per whole second and `phase_change` when the block changes.
	 * Returns true when something visible changed (a new whole second or phase).
	 */
	onSequenceTimer(remainingSeconds: number, blockIndex: number): boolean {
		if (!Number.isFinite(remainingSeconds) || !Number.isInteger(blockIndex)) return false;
		const remaining = Math.max(0, remainingSeconds);
		const whole = Math.ceil(remaining);
		const phase = String(blockIndex);
		const phaseChanged = this.variables.phase !== phase;
		// Whole seconds, rounded up like any countdown: "1" until the block really ends.
		const data = { time_remaining: whole, phase };
		this.sink.setAuthorizedData?.(data);
		Object.assign(this.data, data);
		const changed = phaseChanged || whole !== this.lastWholeSecond;
		if (changed) this.send({ time_remaining: String(whole), phase }, null);
		if (phaseChanged) this.sink.dispatchEvent?.({ type: "phase_change", data });
		else if (whole !== this.lastWholeSecond) this.sink.dispatchEvent?.({ type: "countdown_tick", data });
		this.lastWholeSecond = whole;
		return changed;
	}
}
