import type { SceneViewName, SceneViewSettings } from "../../../editor/scene/SceneViewCamera";

export type StudioTool = "hand" | "select" | "move" | "rotate" | "scale" | "route";

/** What the creator chose to see. It never changes the map. */
export interface StudioSight { level: number; roofsHidden: boolean; fog: boolean; grid: boolean; avatar: boolean }

/** Everything the interface shows. The view draws it and never asks the game for anything. */
export interface StudioState {
	tool: StudioTool;
	flying: boolean;
	space: "local" | "world";
	canUndo: boolean;
	canRedo: boolean;
	status: { text: string; tone: "idle" | "busy" | "ok" | "error" };
	maximized: boolean;
	castOpen: boolean;
	cast: { id: string; name: string; detail: string; kind: "actor" | "place"; selected: boolean }[];
	/** "actor" = the docked character panel fills the column; the others are drawn by the view. */
	inspector: { kind: "none" } | { kind: "object"; name: string; type: string } | { kind: "actor"; name: string };
	inspectorOpen: boolean;
	/** Only with a character selected. */
	transport: null | {
		status: "stopped" | "playing" | "paused";
		label: string;
		follow: boolean;
		points: { id: string; number: number; label: string; kind: "stop" | "pass" | "place"; current: boolean; selected: boolean }[];
	};
	camera: Readonly<SceneViewSettings>;
	levels: string[];
	sight: StudioSight;
}

export interface StudioActions {
	setTool(tool: StudioTool): void;
	toggleFlight(): void;
	toggleHelp(): void;
	setSpace(space: "local" | "world"): void;
	undo(): void;
	redo(): void;
	focus(): void;
	overview(): void;
	toggleMaximized(): void;
	save(): void;
	exit(): void;
	toggleCast(): void;
	select(id: string): void;
	/** Double click on a name. */
	selectAndFocus(id: string): void;
	addActor(): void;
	deselect(): void;
	toggleInspector(): void;
	play(): void;
	pause(): void;
	resume(): void;
	restart(): void;
	stop(): void;
	setFollow(follow: boolean): void;
	selectPoint(id: string): void;
	setCamera(settings: Partial<SceneViewSettings>): void;
	setSight(sight: Partial<StudioSight>): void;
	lookFrom(view: SceneViewName): void;
}
