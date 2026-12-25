import { ACTOR_LIMITS, findActorIssues, type ActorChoice, type ActorConversation, type ActorDefinition, type ActorDialogueNode, type ActorReaction, type ActorTrigger } from "../../../../server/shared/actorContract";
import { createDefaultShot } from "../../../../server/shared/actorContract";
import { findEmote } from "../../character/emotes/emoteConfig";
import type { ActorPanelContext, ActorPanelTab } from "./ActorPanel";
import { emotePicker } from "./ActorCharacterTab";
import { signalField } from "./ActorRoutineTab";
import { technicianConversation } from "./actorPresets";
import { shotFields } from "./ActorShotFields";
import { addChoice, addConversation, addReaction, nodeTree, removeChoice, removeConversation, removeNode, removeReaction, replyWith, setNodeShot, updateChoice, updateConversation, updateNode, updateReaction } from "./actorTalkEdit";
import { button, el, field, segmented, select, slider, textField } from "./actorUi";

const TRIGGERS: { id: ActorTrigger; label: string }[] = [
	{ id: "near", label: "Alguien se acerca" },
	{ id: "interact", label: "Le hablan (tecla F)" },
	{ id: "signal", label: "Recibe una señal" },
	{ id: "routine_end", label: "Termina una rutina" },
];
const EFFECTS: { value: ActorReaction["effect"]["type"]; label: string }[] = [
	{ value: "look", label: "Lo mira" }, { value: "emote", label: "Hace un emote" }, { value: "say", label: "Dice una frase" },
	{ value: "talk", label: "Abre una conversación" }, { value: "routine", label: "Empieza una rutina" }, { value: "signal", label: "Envía una señal" },
];

/** What the character says, what people can answer and what makes it react. */
export class ActorTalkTab implements ActorPanelTab {
	readonly id = "talk";
	readonly label = "Conversación";
	private conversationId: string | null = null;
	private reactionId: string | null = null;
	private choosing = false;

	constructor(private ctx: ActorPanelContext) {}
	reset() { this.conversationId = this.reactionId = null; this.choosing = false; }
	private edit(label: string, next: ActorDefinition) { if (next !== this.ctx.definition) this.ctx.edit(label, next); }

	/** Opens the conversation that has this message. */
	show(conversationId: string) { this.conversationId = conversationId; this.ctx.openTab(this.id); }
	render(section?: string): (HTMLElement | null)[] {
		const { definition, game } = this.ctx;
		const conversation = definition.conversations.find((item) => item.id === this.conversationId) ?? definition.conversations[0];
		const issues = findActorIssues(definition, { hasPlace: () => true, hasObject: (id) => !!game.actorSystem.getObject(id), hasEmote: (id) => !!findEmote(game, id) });
		if (section === "reactions") return [this.reactions(issues)];
		if (section === "talk") return conversation ? this.conversation(conversation, issues) : this.empty();
		return [...(conversation ? this.conversation(conversation, issues) : this.empty()), this.reactions(issues)];
	}
	/** A new conversation opens with F right away; the reaction that does it is in plain sight below. */
	private create(next: ActorDefinition) {
		const created = next.conversations[next.conversations.length - 1];
		if (!created || next === this.ctx.definition) return;
		this.conversationId = created.id;
		if (!next.reactions.some((reaction) => reaction.trigger === "interact")) {
			next = addReaction(next, "interact");
			const added = next.reactions[next.reactions.length - 1]!;
			if (added.trigger === "interact") next = updateReaction(next, added.id, { effect: { type: "talk", conversationId: created.id } });
		}
		this.edit("Agregar conversación", next);
	}
	private empty() {
		const { definition } = this.ctx;
		return [el("section", { class: "va-section" },
			el("h3", { class: "va-h" }, "¿Qué dice cuando le hablan?"),
			el("div", { class: "va-note" }, "Escribí un mensaje y las respuestas que puede elegir el jugador."),
			button("Escribir una conversación", () => this.create(addConversation(definition, "Conversación")), { icon: "plus", class: "primary wide", key: "talk-new" }),
			button("Empezar con un ejemplo", () => this.create(technicianConversation(definition)), { class: "wide", key: "talk-example" }))];
	}

	private conversation(conversation: ActorConversation, issues: { path: string; message: string }[]) {
		const { definition, game, object } = this.ctx;
		const tree = nodeTree(conversation);
		return [
			el("section", { class: "va-section" },
				el("div", { class: "va-row" },
					definition.conversations.length > 1
						? select({ label: "Conversación", key: "conversation", value: conversation.id, choices: definition.conversations.map((item) => ({ value: item.id, label: item.name })), onPick: (id) => { this.conversationId = id; this.ctx.refresh(); } })
						: el("h3", { class: "va-h", attrs: { style: "flex:1" } }, "Conversación"),
					definition.conversations.length < ACTOR_LIMITS.conversations && button("Agregar otra conversación", () => this.create(addConversation(definition, `Conversación ${definition.conversations.length + 1}`)), { icon: "plus", iconOnly: true, key: "talk-add" }),
					button("Borrar esta conversación", () => { this.conversationId = null; this.edit("Borrar conversación", removeConversation(definition, conversation.id)); }, { icon: "trash", iconOnly: true, class: "danger", key: "talk-del" })),
				textField({ label: "Nombre de la conversación", key: `talk-name:${conversation.id}`, value: conversation.name, max: ACTOR_LIMITS.name, onCommit: (name) => this.edit("Cambiar nombre de conversación", updateConversation(definition, conversation.id, { name })) }),
				segmented("Presentación", conversation.style, [{ id: "dialogue", label: "Conversación" }, { id: "menu", label: "Menú" }, { id: "bubble", label: "Sobre él" }], (style) => this.edit("Cambiar presentación", updateConversation(definition, conversation.id, { style }))),
				button("Probar conversación", () => {
					const { uuid } = object.userData;
					const wasStopped = game.actorSystem.previewState.uuid !== uuid || game.actorSystem.previewState.status === "stopped";
					if (wasStopped) game.actorSystem.startPreview(uuid);
					game.actorSystem.resumePreview();
					// Leaving a conversation that was opened alone ends the test; an answer that sends the actor somewhere does not.
					game.actorDialogue?.open(uuid, conversation.id, wasStopped ? () => game.actorSystem.stopPreview() : undefined);
				}, { icon: "play", class: "wide", key: "talk-try" })),
			...tree.map((item) => this.nodeCard(conversation, item, tree, issues)),
		];
	}
	private nodeCard(conversation: ActorConversation, item: ReturnType<typeof nodeTree>[number], tree: ReturnType<typeof nodeTree>, issues: { path: string; message: string }[]) {
		const { definition } = this.ctx, { node } = item, start = node.id === conversation.startNodeId;
		const parent = conversation.nodes.flatMap((entry) => entry.choices).find((choice) => choice.id === item.parentChoiceId);
		const path = `conversations.${conversation.id}.nodes.${node.id}`;
		const issue = issues.find((entry) => entry.path === path);
		return el("div", { class: "va-card", attrs: { style: `margin-left:${Math.min(item.depth, 3) * 12}px` } }, el("div", { class: "va-fields" },
			el("div", { class: "va-row" },
				el("span", { class: "va-label", attrs: { style: "flex:1" } }, start ? "Primero dice" : parent ? `Si eligen «${parent.label}», dice` : "Nadie llega a este mensaje"),
				!start && button("Borrar mensaje", () => this.edit("Borrar mensaje", removeNode(definition, conversation.id, node.id)), { icon: "trash", iconOnly: true, class: "ghost", key: `node-del:${node.id}` })),
			textField({ label: "Mensaje", key: `node:${node.id}`, value: node.text, max: ACTOR_LIMITS.line, multiline: true, onCommit: (text) => this.edit("Cambiar mensaje", updateNode(definition, conversation.id, node.id, text)) }),
			issue && el("span", { class: "va-hint" }, issue.message),
			...this.shot(conversation, node),
			el("span", { class: "va-label" }, node.choices.length ? "El jugador puede responder" : "Sin respuestas: muestra «Continuar» y se cierra"),
			...node.choices.map((choice) => this.choiceCard(conversation, node, choice, tree, issues.find((entry) => entry.path === `${path}.choices.${choice.id}`))),
			node.choices.length < ACTOR_LIMITS.choices && button("Agregar respuesta", () => this.edit("Agregar respuesta", addChoice(definition, conversation.id, node.id)), { icon: "plus", key: `choice-add:${node.id}` })));
	}
	private shot(conversation: ActorConversation, node: ActorDialogueNode): (HTMLElement | null)[] {
		const { definition } = this.ctx, set = (label: string, shot: ActorDialogueNode["shot"] | null) => this.edit(label, setNodeShot(definition, conversation.id, node.id, shot ?? null));
		if (!node.shot) return [button("Añadir momento cinematográfico", () => set("Añadir momento cinematográfico", createDefaultShot()), { icon: "camera", key: `shot-add:${node.id}` })];
		return [el("div", { class: "va-action" }, el("div", { class: "va-fields" },
			el("div", { class: "va-row" }, el("span", { class: "va-label" }, "Momento cinematográfico"), button("Quitar la toma", () => set("Quitar momento cinematográfico", null), { icon: "trash", iconOnly: true, class: "ghost", key: `shot-del:${node.id}` })),
			...shotFields({ ctx: this.ctx, key: node.id, shot: node.shot, timed: false, pick: (mode) => this.ctx.overlay.pick(mode), save: (shot) => set("Cambiar toma",  shot),
				session: () => { const live = this.ctx.lazySession("Cambiar toma"); return { preview: (shot) => live.preview(setNodeShot(definition, conversation.id, node.id, shot)), commit: () => live.commit() }; } })))];
	}
	private choiceCard(conversation: ActorConversation, node: ActorDialogueNode, choice: ActorChoice, tree: ReturnType<typeof nodeTree>, issue?: { message: string }) {
		const { definition, game } = this.ctx, { result } = choice;
		const set = (next: ActorChoice["result"]) => this.edit("Cambiar resultado", updateChoice(definition, conversation.id, node.id, choice.id, { result: next }));
		const short = (text: string) => (text.length > 32 ? `${text.slice(0, 31)}…` : text || "(sin texto)");
		return el("div", { class: `va-action${issue ? " bad" : ""}` }, el("div", { class: "va-fields" },
			el("div", { class: "va-row" },
				textField({ label: "Respuesta", key: `choice:${choice.id}`, value: choice.label, max: ACTOR_LIMITS.choice, onCommit: (label) => this.edit("Cambiar respuesta", updateChoice(definition, conversation.id, node.id, choice.id, { label })) }),
				button("Quitar respuesta", () => this.edit("Quitar respuesta", removeChoice(definition, conversation.id, node.id, choice.id)), { icon: "trash", iconOnly: true, class: "ghost", key: `choice-del:${choice.id}` })),
			select({
				label: "Qué pasa después", key: `result:${choice.id}`, value: result.type === "goto" ? `goto:${result.nodeId}` : result.type,
				choices: [
					{ value: "close", label: "Se despide y sigue con lo suyo" },
					...(result.type !== "goto" && conversation.nodes.length < ACTOR_LIMITS.nodes ? [{ value: "reply", label: "Contesta con otro mensaje" }] : []),
					...tree.filter((item) => item.node.id !== node.id).map((item) => ({ value: `goto:${item.node.id}`, label: `Dice «${short(item.node.text)}»` })),
					{ value: "routine", label: "Empieza una rutina" }, { value: "emote", label: "Hace un emote" }, { value: "signal", label: "Envía una señal" },
				],
				onPick: (value) => {
					if (value === "reply") this.edit("Agregar mensaje", replyWith(definition, conversation.id, node.id, choice.id));
					else if (value.startsWith("goto:")) set({ type: "goto", nodeId: value.slice(5) });
					else if (value === "routine") set({ type: "routine", routineId: definition.routines.find((item) => item.id !== "main")?.id ?? "" });
					else if (value === "emote") set({ type: "emote", emoteId: "wave" });
					else if (value === "signal") set({ type: "signal", signal: "" });
					else set({ type: "close" });
				},
			}),
			result.type === "routine" && this.routinePicker(`choice-routine:${choice.id}`, result.routineId, (routineId) => set({ type: "routine", routineId })),
			result.type === "emote" && emotePicker(game, result.emoteId, (emoteId) => emoteId && set({ type: "emote", emoteId })),
			result.type === "signal" && signalField(game, `choice-signal:${choice.id}`, result.signal, (signal) => set({ type: "signal", signal })),
			issue && el("span", { class: "va-hint" }, issue.message)));
	}
	private routinePicker(key: string, value: string, onPick: (id: string) => void): HTMLElement {
		const { routines } = this.ctx.definition;
		if (routines.length < 2) return el("div", { class: "va-note" }, "Creá otra ruta en Rutina con el botón + para poder elegirla acá. ", button("Ir a Rutina", () => this.ctx.openTab("routine"), { key: `${key}:go` }));
		return select({ label: "Rutina", key, value, choices: [...(routines.some((item) => item.id === value) ? [] : [{ value, label: "Elegí una rutina" }]), ...routines.map((item) => ({ value: item.id, label: item.name }))], onPick });
	}

	private reactions(issues: { path: string; message: string }[]) {
		const { definition } = this.ctx;
		return el("section", { class: "va-section" },
			el("h3", { class: "va-h" }, "Reacciones"),
			...definition.reactions.map((reaction) => this.reactionCard(reaction, issues.find((entry) => entry.path === `reactions.${reaction.id}`))),
			this.choosing
				? el("div", { class: "va-menu" }, ...TRIGGERS.map((trigger) => el("button", { key: `trigger:${trigger.id}`, on: { click: () => {
					this.choosing = false;
					const next = addReaction(definition, trigger.id);
					this.reactionId = next.reactions[next.reactions.length - 1]?.id ?? null;
					this.edit("Agregar reacción", next);
				} } }, el("b", {}, `Cuando ${trigger.label.charAt(0).toLowerCase()}${trigger.label.slice(1)}`))), el("button", { on: { click: () => { this.choosing = false; this.ctx.refresh(); } } }, "Cancelar"))
				: definition.reactions.length < ACTOR_LIMITS.reactions && button("Agregar reacción", () => { this.choosing = true; this.ctx.refresh(); this.ctx.scrollTo("trigger:routine_end"); }, { icon: "plus", key: "reaction-add" }));
	}
	private reactionCard(reaction: ActorReaction, issue?: { message: string }) {
		const { definition, game } = this.ctx, open = reaction.id === this.reactionId, { effect } = reaction;
		const change = (patch: Partial<ActorReaction>) => updateReaction(definition, reaction.id, patch);
		const save = (patch: Partial<ActorReaction>) => this.edit("Cambiar reacción", change(patch));
		const range = (label: string, key: "radius" | "cooldown", min: number, max: number, unit: string) => {
			const session = this.ctx.lazySession("Cambiar reacción");
			return slider({ label, min, max, step: 1, value: reaction[key], format: (value) => `${value} ${unit}`, onInput: (value) => session.preview(change({ [key]: value })), onCommit: () => session.commit() });
		};
		const trigger = TRIGGERS.find((item) => item.id === reaction.trigger)!;
		const detail = effect.type === "say" ? `Dice «${effect.text || "…"}»` : effect.type === "emote" ? `Hace ${findEmote(game, effect.emoteId)?.name ?? "un emote"}` : effect.type === "talk" ? `Abre «${definition.conversations.find((item) => item.id === effect.conversationId)?.name ?? "…"}»` : effect.type === "routine" ? `Empieza «${definition.routines.find((item) => item.id === effect.routineId)?.name ?? "…"}»` : effect.type === "signal" ? `Envía «${effect.signal || "…"}»` : "Lo mira";
		return el("div", { class: `va-action${issue ? " bad" : ""}` },
			el("div", { class: "va-row" },
				el("button", { key: `reaction:${reaction.id}`, attrs: { "aria-expanded": String(open) }, on: { click: () => { this.reactionId = open ? null : reaction.id; this.ctx.refresh(); } } }, `${trigger.label}: ${detail.charAt(0).toLowerCase()}${detail.slice(1)}`),
				button("Quitar reacción", () => this.edit("Quitar reacción", removeReaction(definition, reaction.id)), { icon: "trash", iconOnly: true, class: "ghost", key: `reaction-del:${reaction.id}` })),
			open && el("div", { class: "va-fields" },
				reaction.trigger === "signal" && signalField(game, `reaction-signal:${reaction.id}`, reaction.signal ?? "", (signal) => save({ signal })),
				select({
					label: "Qué hace", key: `effect:${reaction.id}`, value: effect.type, choices: EFFECTS,
					onPick: (type) => save({ effect: type === "emote" ? { type, emoteId: "wave" } : type === "say" ? { type, text: "¡Hola!" } : type === "talk" ? { type, conversationId: definition.conversations[0]?.id ?? "" } : type === "routine" ? { type, routineId: definition.routines[definition.routines.length - 1]!.id } : type === "signal" ? { type, signal: "" } : { type: "look" } }),
				}),
				effect.type === "emote" && emotePicker(game, effect.emoteId, (emoteId) => emoteId && save({ effect: { type: "emote", emoteId } })),
				effect.type === "say" && textField({ label: "Frase", key: `reaction-say:${reaction.id}`, value: effect.text, max: ACTOR_LIMITS.line, multiline: true, onCommit: (text) => save({ effect: { type: "say", text } }) }),
				effect.type === "talk" && definition.conversations.length > 0 && select({ label: "Conversación", key: `reaction-talk:${reaction.id}`, value: effect.conversationId, choices: definition.conversations.map((item) => ({ value: item.id, label: item.name })), onPick: (conversationId) => save({ effect: { type: "talk", conversationId } }) }),
				effect.type === "routine" && this.routinePicker(`reaction-routine:${reaction.id}`, effect.routineId, (routineId) => save({ effect: { type: "routine", routineId } })),
				effect.type === "signal" && signalField(game, `reaction-emit:${reaction.id}`, effect.signal, (signal) => save({ effect: { type: "signal", signal } })),
				reaction.trigger === "near" && range("A qué distancia", "radius", ACTOR_LIMITS.radiusMin, ACTOR_LIMITS.radiusMax, "m"),
				reaction.trigger !== "interact" && field("", range("Espera antes de repetir", "cooldown", ACTOR_LIMITS.cooldownMin, 60, "s"), reaction.trigger === "near" ? "También tiene que alejarse y volver." : undefined),
				issue && el("span", { class: "va-hint" }, issue.message)));
	}
}
