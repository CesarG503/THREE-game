/** Whether the screen is showing "F" next to something: then F is for it and for nothing else. */
export const offersInteraction = (): boolean => {
	const prompt = document.getElementById("button-interaction-prompt");
	return !!prompt && prompt.style.display !== "none" && prompt.style.display !== "";
};
