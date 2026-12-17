export function isValidDeathPresetName(name) {
	return typeof name === "string" && name.trim().length >= 1 && name.trim().length <= 60;
}
