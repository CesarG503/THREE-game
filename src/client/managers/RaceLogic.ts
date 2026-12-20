export type RaceNode = { id: string; role: "start" | "checkpoint" | "finish"; index?: number; countdownSeconds?: number };
export type RaceState = { status: "idle" | "countdown" | "running" | "finished"; elapsed: number; countdown: number; nextCheckpoint: number; checkpointCount: number };

export function createRaceState(checkpointCount: number): RaceState {
	return { status: "idle", elapsed: 0, countdown: 0, nextCheckpoint: 0, checkpointCount };
}

export function resetRaceState(state: RaceState): void {
	state.status = "idle"; state.elapsed = 0; state.countdown = 0; state.nextCheckpoint = 0;
}

export function triggerRaceNode(state: RaceState, node: RaceNode): "started" | "checkpoint" | "ignored" | "finished" {
	if (node.role === "start") {
		// Crossing the start line again during a race must not reset it; it restarts only after finishing.
		if (state.status === "countdown" || state.status === "running") return "ignored";
		state.status = "countdown"; state.elapsed = 0; state.countdown = node.countdownSeconds ?? 3; state.nextCheckpoint = 0;
		if (state.countdown === 0) state.status = "running";
		return "started";
	}
	if (state.status !== "running") return "ignored";
	if (node.role === "checkpoint") {
		if (node.index !== state.nextCheckpoint) return "ignored";
		state.nextCheckpoint++; return "checkpoint";
	}
	if (node.role === "finish" && state.nextCheckpoint === state.checkpointCount) { state.status = "finished"; return "finished"; }
	return "ignored";
}

export function advanceRace(state: RaceState, dt: number): "countdown-ended" | null {
	if (!Number.isFinite(dt) || dt <= 0) return null;
	if (state.status === "countdown") {
		state.countdown = Math.max(0, state.countdown - dt);
		if (state.countdown === 0) { state.status = "running"; return "countdown-ended"; }
	} else if (state.status === "running") state.elapsed += dt;
	return null;
}
