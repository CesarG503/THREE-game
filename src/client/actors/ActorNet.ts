import type { ActorClientOp, ActorNetState, ActorServerOp } from "../../../server/shared/actorNet";
import type { TalkView } from "../../../server/shared/actorTalk";

/**
 * solo: nobody else, this client decides. pending: waiting for the server to say who hosts.
 * host: this client moves the actors for the room. guest: it only shows what the host moves.
 */
export type ActorRole = "solo" | "pending" | "host" | "guest";

export interface ActorNetHooks {
	roleChanged(role: ActorRole, states: ActorNetState[]): void;
	states(states: ActorNetState[]): void;
	talks(talks: { actorId: string; playerId: string }[]): void;
	talk(actorId: string, playerId: string): void;
	end(op: Extract<ActorServerOp, { op: "end" }>): void;
	signal(signal: string): void;
	say(actorId: string, text: string, seconds: number): void;
	interact(actorId: string): void;
	heard(signal: string): void;
	/** Raw objects of the map, for rooms without a saved one. */
	mapObjects(): unknown[];
}

const ANSWER_SECONDS = 3;
const TEMPORARY_ROOM = /^[A-Z0-9]{5}$/;

/** Talks to the server about the actors of the room. Decides nothing by itself. */
export class ActorNet {
	role: ActorRole = "solo";
	onView: ((actorId: string, view: TalkView, step: number) => void) | null = null;
	onEnd: ((actorId: string) => void) | null = null;
	private announcedAs: string | null = null;
	private waited = 0;

	constructor(private game: any, private hooks: ActorNetHooks) {}
	/** The server is in charge of conversations and shared effects. */
	get online() { return this.role === "host" || this.role === "guest"; }
	get playerId(): string | null { return this.game.networkManager?.playerId ?? null; }

	/** Every frame while the map is being played. */
	update(dt: number) {
		const network = this.game.networkManager, connected = !!network?.isConnected && !!network.playerId;
		if (!network?.sendActor || (!connected && this.waited >= ANSWER_SECONDS)) { this.announcedAs = null; this.setRole("solo", []); return; }
		if (connected && this.announcedAs !== network.playerId) {
			this.announcedAs = network.playerId;
			this.waited = 0;
			this.setRole("pending", []);
			network.onActorMessage = (op: ActorServerOp) => this.receive(op);
			network.sendActor({ op: "ready", ...(TEMPORARY_ROOM.test(this.game.roomId ?? "") ? { objects: this.hooks.mapObjects() } : {}) });
		}
		if (this.online) return;
		// A server that never answers must not leave the characters frozen.
		if ((this.waited += dt) >= ANSWER_SECONDS) this.setRole("solo", []); else this.setRole("pending", []);
	}
	stop() { this.announcedAs = null; this.waited = 0; this.role = "solo"; }
	send(op: ActorClientOp) { this.game.networkManager?.sendActor?.(op); }

	private setRole(role: ActorRole, states: ActorNetState[]) {
		if (this.role === role) return;
		this.role = role;
		this.hooks.roleChanged(role, states);
	}
	private receive(op: ActorServerOp) {
		if (!this.announcedAs) return;
		switch (op.op) {
			case "host":
				this.setRole(op.hostId === this.playerId ? "host" : "guest", op.states);
				if (this.role === "guest") this.hooks.states(op.states);
				this.hooks.talks(op.talks);
				break;
			case "states": if (this.role === "guest") this.hooks.states(op.states); break;
			case "talk": this.hooks.talk(op.actorId, op.playerId); break;
			case "view": this.onView?.(op.actorId, op.view, op.step); break;
			case "end": this.hooks.end(op); this.onEnd?.(op.actorId); break;
			case "signal": this.hooks.signal(op.signal); break;
			case "say": this.hooks.say(op.actorId, op.text, op.seconds); break;
			case "interact": if (this.role === "host") this.hooks.interact(op.actorId); break;
			case "heard": if (this.role === "host") this.hooks.heard(op.signal); break;
		}
	}
}
