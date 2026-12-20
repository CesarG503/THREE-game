import {
	isMotionStyleKey,
	type MotionAuthorizedDataKey,
	type MotionDataBinding,
	type MotionInteractiveEvent,
	type MotionStateCondition,
	type MotionStateMachine,
} from "../../../../server/shared/viperMotionContract.ts";

export type AuthorizedDataSnapshot = Partial<Record<MotionAuthorizedDataKey, number | string>>;

export interface InteractiveEventPayload {
	type: MotionInteractiveEvent;
	signalName?: string;
	data?: AuthorizedDataSnapshot;
}

export interface StateTransitionRecord {
	from: string;
	to: string;
	event: MotionInteractiveEvent;
	signalName?: string;
}

function evaluateCondition(cond: MotionStateCondition, data: AuthorizedDataSnapshot): boolean {
	const raw = data[cond.dataKey];
	if (raw === undefined || raw === null) return false;
	if (typeof cond.value === "number") {
		const num = typeof raw === "number" ? raw : Number(raw);
		if (!Number.isFinite(num)) return false;
		if (cond.op === "<") return num < cond.value;
		if (cond.op === "<=") return num <= cond.value;
		if (cond.op === ">") return num > cond.value;
		if (cond.op === ">=") return num >= cond.value;
		if (cond.op === "==") return num === cond.value;
		if (cond.op === "!=") return num !== cond.value;
		return false;
	}
	const str = String(raw);
	if (cond.op === "==") return str === cond.value;
	if (cond.op === "!=") return str !== cond.value;
	return false;
}

/**
 * Deterministic, bounded presentation state machine runner.
 * - Executes zero user JavaScript.
 * - Resolves at most one transition per dispatch (re-entrancy safe, impossible to infinite-loop).
 * - Highest `priority` wins; ties preserve declaration order.
 */
export class MotionStateMachineRunner {
	private currentState: string;
	private readonly machine: MotionStateMachine;
	private readonly history: StateTransitionRecord[] = [];
	private isDispatching = false;

	constructor(machine: MotionStateMachine) {
		this.machine = machine;
		this.currentState = machine.initial;
	}

	public getState(): string {
		return this.currentState;
	}

	public getStateDefinition() {
		return this.machine.states[this.currentState];
	}

	public getHistory(): readonly StateTransitionRecord[] {
		return this.history;
	}

	public reset(): void {
		this.currentState = this.machine.initial;
		this.history.length = 0;
	}

	public dispatch(event: InteractiveEventPayload, snapshot: AuthorizedDataSnapshot = {}): StateTransitionRecord | null {
		if (this.isDispatching) return null;
		this.isDispatching = true;
		try {
			const mergedData: AuthorizedDataSnapshot = { ...snapshot, ...(event.data ?? {}) };
			const candidates = this.machine.transitions
				.map((tr, order) => ({ tr, order }))
				.filter(({ tr }) => {
					if (tr.from !== "*" && tr.from !== this.currentState) return false;
					if (tr.onEvent !== event.type) return false;
					if (tr.signalName !== undefined && tr.signalName !== event.signalName) return false;
					if (tr.condition && !evaluateCondition(tr.condition, mergedData)) return false;
					return true;
				})
				.sort((a, b) => (b.tr.priority ?? 0) - (a.tr.priority ?? 0) || a.order - b.order);

			const winner = candidates[0]?.tr;
			if (!winner || !this.machine.states[winner.to]) return null;

			const record: StateTransitionRecord = {
				from: this.currentState,
				to: winner.to,
				event: event.type,
				signalName: event.signalName,
			};
			this.currentState = winner.to;
			if (this.history.length >= 64) this.history.shift();
			this.history.push(record);
			return record;
		} finally {
			this.isDispatching = false;
		}
	}
}

/**
 * Incremental reactive data binding evaluator.
 * Evaluates normalized/smoothed values from authorized gameplay snapshots without rebuilding compositions.
 */
export class MotionDataBindingEvaluator {
	private readonly bindings: readonly MotionDataBinding[];
	private readonly smoothed = new Map<string, number>();

	constructor(bindings: readonly MotionDataBinding[]) {
		this.bindings = bindings;
	}

	public reset(): void {
		this.smoothed.clear();
	}

	public evaluate(snapshot: AuthorizedDataSnapshot): Array<{ targetLayerId: string; property: MotionDataBinding["property"]; value: string | number }> {
		const updates: Array<{ targetLayerId: string; property: MotionDataBinding["property"]; value: string | number }> = [];

		for (const b of this.bindings) {
			const raw = snapshot[b.source];
			if (b.property === "text") {
				// Numbers are shown with at most two decimals (a float like 41.3751 would read as noise on screen).
				const textVal = raw === undefined || raw === null ? String(b.fallback ?? "") : typeof raw === "number" ? String(Math.round(raw * 100) / 100) : String(raw);
				const formatted = b.format ? b.format.replace(/\{value\}/g, textVal) : textVal;
				updates.push({ targetLayerId: b.targetLayerId, property: "text", value: formatted });
				continue;
			}

			const num = typeof raw === "number" ? raw : raw !== undefined ? Number(raw) : NaN;
			const fallbackNum = typeof b.fallback === "number" && Number.isFinite(b.fallback) ? b.fallback : 0;
			const safeNum = Number.isFinite(num) ? num : fallbackNum;

			if (b.property === "color" || b.property === "backgroundColor") {
				const threshold = b.threshold ?? 0.3;
				const color = safeNum <= threshold ? (b.lowColor ?? "#ff3b47") : (b.highColor ?? "#00d2ff");
				updates.push({ targetLayerId: b.targetLayerId, property: b.property, value: color });
				continue;
			}

			const inMin = b.inMin ?? 0;
			const inMax = b.inMax ?? 100;
			const outMin = b.outMin ?? 0;
			const outMax = b.outMax ?? (b.property === "widthPct" ? 100 : 1);
			const span = inMax - inMin;
			const t = Math.abs(span) > 1e-6 ? Math.max(0, Math.min(1, (safeNum - inMin) / span)) : 0;
			let mapped = outMin + (outMax - outMin) * t;

			if (b.smoothing && b.smoothing > 0) {
				const prev = this.smoothed.get(b.id);
				if (prev !== undefined && Number.isFinite(prev)) {
					mapped = prev + (mapped - prev) * (1 - Math.min(0.95, b.smoothing));
				}
				this.smoothed.set(b.id, mapped);
			}

			updates.push({
				targetLayerId: b.targetLayerId,
				property: b.property,
				value: Math.round(mapped * 1000) / 1000,
			});
		}

		return updates;
	}

	/** Applies incremental DOM updates to bound layer nodes without rebuilding the composition. */
	public applyToNodes(snapshot: AuthorizedDataSnapshot, layerNodes: ReadonlyMap<string, HTMLElement>): void {
		for (const update of this.evaluate(snapshot)) {
			const node = layerNodes.get(update.targetLayerId);
			if (!node) continue;
			if (update.property === "text") {
				node.textContent = String(update.value);
			} else if (update.property === "opacity") {
				node.style.opacity = String(Math.max(0, Math.min(1, Number(update.value))));
			} else if (update.property === "scaleX") {
				node.style.transform = `scaleX(${Number(update.value)})`;
			} else if (update.property === "scaleY") {
				node.style.transform = `scaleY(${Number(update.value)})`;
			} else if (update.property === "widthPct") {
				node.style.width = `${Math.max(0, Math.min(100, Number(update.value)))}%`;
			} else if (update.property === "color") {
				node.style.color = String(update.value);
			} else if (update.property === "backgroundColor") {
				node.style.backgroundColor = String(update.value);
			}
		}
	}
}

/** Applies a state's validated `layerStyles` incrementally onto layer DOM nodes. */
export function applyStateStylesToNodes(
	machine: MotionStateMachine,
	stateName: string,
	layerNodes: ReadonlyMap<string, HTMLElement>,
): void {
	const def = machine.states[stateName];
	if (!def?.layerStyles) return;
	for (const [layerId, stylePatch] of Object.entries(def.layerStyles)) {
		const node = layerNodes.get(layerId);
		if (!node) continue;
		const cssStyle = node.style as unknown as Record<string, string>;
		for (const [key, value] of Object.entries(stylePatch)) {
			if (!isMotionStyleKey(key)) continue;
			cssStyle[key] = String(value);
		}
	}
}
