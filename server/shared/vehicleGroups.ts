import type { VehiclePart } from "./vehicleContract.js";

/** Pieces kept together under a name. Groups go inside groups; one that is `whole` is taken as if it were a single piece. */
export interface PieceGroup { id: string; name?: string; parent?: string; whole?: boolean }
export interface GroupedLook { parts: VehiclePart[]; groups?: PieceGroup[] }
export type PieceNode = { kind: "part"; part: VehiclePart } | { kind: "group"; id: string; name: string; whole: boolean; children: PieceNode[]; ids: string[] };
export const GROUP_DEPTH = 6, GROUP_LIMIT = 120;

const entry = (look: GroupedLook, id: string | undefined) => (id ? look.groups?.find((g) => g.id === id) : undefined);
/** Older vehicles only have a mark on each piece: it is a group too, called as its mark says. */
const spoken = (id: string) => { const words = id.replace(/[-_]+/g, " ").trim(); return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Grupo"; };
export const groupName = (look: GroupedLook, id: string) => entry(look, id)?.name || spoken(id);

/** From the group that holds everything to the one right around it. */
function above(look: GroupedLook, id: string | undefined): string[] {
	const path: string[] = []; for (let at = id; at && !path.includes(at); at = entry(look, at)?.parent) path.unshift(at);
	return path;
}
export const pathOf = (look: GroupedLook, part: VehiclePart) => above(look, part.group);
export const piecesOf = (look: GroupedLook, id: string) => look.parts.filter((p) => pathOf(look, p).includes(id)).map((p) => p.id);

/** What came from a file or from another version: no cycles, no repeated or empty groups, and not deeper than what can be read. */
export function cleanGroups(raw: unknown, parts: VehiclePart[]): PieceGroup[] {
	const groups: PieceGroup[] = [], seen = new Set<string>(), words = (v: unknown) => (typeof v === "string" ? v.slice(0, 40).trim() : "");
	for (const g of Array.isArray(raw) ? raw.slice(0, GROUP_LIMIT) : []) { const id = words(g?.id); if (!id || seen.has(id)) continue; seen.add(id); const name = words(g.name), parent = words(g.parent); groups.push({ id, ...(name ? { name } : {}), ...(parent ? { parent } : {}), ...(g.whole === true ? { whole: true } : {}) }); }
	for (const g of groups) {
		const path = [g.id]; let at = g.parent;
		while (at) { if (!seen.has(at) || path.includes(at) || path.length >= GROUP_DEPTH) { delete g.parent; break; } path.push(at); at = groups.find((x) => x.id === at)!.parent; }
	}
	const used = new Set(parts.flatMap((p) => pathOf({ parts, groups }, p)));
	return groups.filter((g) => used.has(g.id));
}

/** The list as it is read: each group stands where its first piece does. */
export function pieceTree(look: GroupedLook): PieceNode[] {
	const top: PieceNode[] = [], made = new Map<string, Extract<PieceNode, { kind: "group" }>>();
	for (const part of look.parts) {
		let list = top;
		for (const id of pathOf(look, part)) { let node = made.get(id); if (!node) { made.set(id, node = { kind: "group", id, name: groupName(look, id), whole: !!entry(look, id)?.whole, children: [], ids: [] }); list.push(node); } node.ids.push(part.id); list = node.children; }
		list.push({ kind: "part", part });
	}
	return top;
}

/** The groups that are chosen entire, the widest of each, and the pieces chosen on their own. */
export function chosenUnits(look: GroupedLook, ids: readonly string[]): { groups: string[]; parts: VehiclePart[] } {
	const chosen = new Set(ids), groups: string[] = [], parts: VehiclePart[] = [], full = new Map<string, boolean>();
	const entire = (id: string) => { let is = full.get(id); if (is === undefined) full.set(id, is = piecesOf(look, id).every((x) => chosen.has(x))); return is; };
	for (const part of look.parts) { if (!chosen.has(part.id)) continue; const group = pathOf(look, part).find(entire); if (!group) parts.push(part); else if (!groups.includes(group)) groups.push(group); }
	return { groups, parts };
}
/** The one group that is chosen, if what is chosen is exactly one. */
export function chosenGroup(look: GroupedLook, ids: readonly string[]): string | null { const { groups, parts } = chosenUnits(look, ids); return groups.length === 1 && !parts.length ? groups[0] ?? null : null; }

/** What touching a piece on the vehicle takes: first its whole group, then what is inside of it, step by step. */
export function touched(look: GroupedLook, selected: readonly string[], id: string): string[] {
	const part = look.parts.find((p) => p.id === id); if (!part) return [id];
	const path = pathOf(look, part), whole = path.findIndex((g) => entry(look, g)?.whole), levels = (whole < 0 ? path : path.slice(0, whole + 1)).map((g) => piecesOf(look, g)); if (whole < 0) levels.push([id]);
	let inside = -1; levels.forEach((level, i) => { if (selected.length && selected.every((x) => level.includes(x))) inside = i; });
	return levels[Math.min(inside + 1, levels.length - 1)] ?? [id];
}

const known = (look: GroupedLook, id: string) => { let g = entry(look, id); if (!g) { g = { id, name: spoken(id) }; (look.groups ??= []).push(g); } return g; };
const settle = (look: GroupedLook) => { const groups = cleanGroups(look.groups, look.parts); if (groups.length) look.groups = groups; else delete look.groups; };
/** How many levels a group has under it, counting itself. */
const levels = (look: GroupedLook, id: string) => Math.max(1, ...look.parts.map((p) => pathOf(look, p)).filter((path) => path.includes(id)).map((path) => path.length - path.indexOf(id)));
function freeGroup(look: GroupedLook) { const taken = new Set([...(look.groups ?? []).map((g) => g.id), ...look.parts.map((p) => p.group)]); let n = 1; while (taken.has(`grupo-${n}`)) n++; return `grupo-${n}`; }

/** Joins what is chosen in a new group, inside the closest one that already held it all. Groups chosen entire stay as they are, within. */
export function groupPieces(look: GroupedLook, ids: readonly string[], name = ""): string | null {
	const { groups, parts } = chosenUnits(look, ids); if (!parts.length && groups.length < 2) return null;
	const homes = [...groups.map((g) => above(look, entry(look, g)?.parent)), ...parts.map((p) => pathOf(look, p))];
	let shared = homes[0] ?? []; for (const home of homes) { let n = 0; while (n < shared.length && home[n] === shared[n]) n++; shared = shared.slice(0, n); }
	if (shared.length + 1 + Math.max(0, ...groups.map((g) => levels(look, g))) > GROUP_DEPTH || (look.groups?.length ?? 0) >= GROUP_LIMIT) return null;
	const id = freeGroup(look), parent = shared[shared.length - 1], moved = new Set([...parts.map((p) => p.id), ...groups.flatMap((g) => piecesOf(look, g))]);
	if (parent) known(look, parent);
	for (const g of groups) known(look, g).parent = id;
	(look.groups ??= []).push({ id, name: name || `Grupo ${id.slice(6)}`, ...(parent ? { parent } : {}) });
	for (const p of parts) p.group = id;
	const at = look.parts.findIndex((p) => moved.has(p.id)), taken = look.parts.filter((p) => moved.has(p.id)), rest = look.parts.filter((p) => !moved.has(p.id)); rest.splice(at, 0, ...taken); look.parts = rest;
	settle(look); return id;
}
/** What was in it goes to the group around, or to none. */
export function ungroup(look: GroupedLook, id: string) {
	const parent = entry(look, id)?.parent;
	for (const p of look.parts) if (p.group === id) { if (parent) p.group = parent; else delete p.group; }
	for (const g of look.groups ?? []) if (g.parent === id) { if (parent) g.parent = parent; else delete g.parent; }
	look.groups = look.groups?.filter((g) => g.id !== id); settle(look);
}
export function changeGroup(look: GroupedLook, id: string, change: { name?: string; whole?: boolean }) {
	const g = known(look, id); if (change.name !== undefined) g.name = change.name.trim() || spoken(id); if (change.whole !== undefined) { if (change.whole) g.whole = true; else delete g.whole; } settle(look);
}
/**
 * Takes what is chosen into a group, or out of all with null, and next to some pieces when they are given. `alone` takes one piece and not
 * the group that only had it. False when it cannot go there.
 */
export function movePieces(look: GroupedLook, ids: readonly string[], into: string | null, next?: { to: readonly string[]; after: boolean }, alone = false): boolean {
	const { groups, parts } = alone ? { groups: [], parts: look.parts.filter((p) => ids.includes(p.id)) } : chosenUnits(look, ids), path = above(look, into ?? undefined);
	if ((!groups.length && !parts.length) || groups.some((g) => path.includes(g)) || path.length + Math.max(0, ...groups.map((g) => levels(look, g))) > GROUP_DEPTH) return false;
	const moved = new Set([...parts.map((p) => p.id), ...groups.flatMap((g) => piecesOf(look, g))]), beside = new Set((next?.to ?? (into ? piecesOf(look, into) : [])).filter((x) => !moved.has(x)));
	if (into) known(look, into);
	for (const g of groups) { const own = known(look, g); if (into) own.parent = into; else delete own.parent; }
	for (const p of parts) if (into) p.group = into; else delete p.group;
	const taken = look.parts.filter((p) => moved.has(p.id)), rest = look.parts.filter((p) => !moved.has(p.id)), first = rest.findIndex((p) => beside.has(p.id)); let last = -1; rest.forEach((p, i) => { if (beside.has(p.id)) last = i; });
	const at = first < 0 ? rest.length : next && !next.after ? first : last + 1;
	rest.splice(at, 0, ...taken); look.parts = rest; settle(look); return true;
}
/** Copies of whole groups are groups of their own; a copy of a loose piece stays with the original. `groups` are those that were entire, and `made` goes from each piece to its copy. */
export function groupCopies(look: GroupedLook, groups: readonly string[], made: ReadonlyMap<string, string>) {
	for (const root of groups) {
		const members = look.parts.filter((p) => made.has(p.id) && pathOf(look, p).includes(root)), copies = new Map<string, string>();
		for (const p of members) {
			const path = pathOf(look, p); let parent = entry(look, root)?.parent;
			for (const g of path.slice(path.indexOf(root))) { let copy = copies.get(g); if (!copy) { const was = known(look, g); copies.set(g, copy = freeGroup(look)); look.groups!.push({ ...was, id: copy, ...(parent ? { parent } : {}) }); } parent = copy; }
			look.parts.find((x) => x.id === made.get(p.id))!.group = parent;
		}
	}
	settle(look);
}
