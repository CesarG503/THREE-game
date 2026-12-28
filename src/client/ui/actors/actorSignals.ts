/** Names the creator already uses in this map, to pick from instead of remembering them. */
export function mapSignals(game: any): string[] {
	const names = new Set<string>();
	const visit = (value: unknown, depth: number) => {
		if (!value || typeof value !== "object" || depth > 8) return;
		for (const [key, item] of Object.entries(value)) {
			if (/^(signal|signalName|emitSignal|onEnterSignal|onExitSignal|pulseSignal)$/.test(key) && typeof item === "string" && item.trim()) names.add(item.trim());
			else visit(item, depth + 1);
		}
	};
	for (const object of game.sceneManager.scene.children) if (object.userData?.isEditableMapObject) visit(object.userData.logicProperties, 0);
	visit(game.gameConfig?.sequences, 0);
	return [...names].sort((a, b) => a.localeCompare(b)).slice(0, 80);
}
