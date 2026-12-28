let canvas: HTMLCanvasElement | null = null;

/** Our own plain 64x64 skin, painted here. Shown when a skin is missing or cannot be loaded: never an invisible character. */
export function fallbackSkin(): HTMLCanvasElement {
	if (canvas) return canvas;
	canvas = document.createElement("canvas");
	canvas.width = canvas.height = 64;
	const ctx = canvas.getContext("2d")!;
	const paint = (color: string, ...rects: [number, number, number, number][]) => { ctx.fillStyle = color; for (const rect of rects) ctx.fillRect(...rect); };
	paint("#d9a886", [0, 0, 32, 16], [40, 16, 16, 16], [32, 48, 16, 16]);
	paint("#39404d", [8, 0, 8, 8], [0, 8, 32, 2], [24, 8, 8, 5], [0, 10, 2, 2], [22, 10, 2, 2]);
	paint("#ffffff", [9, 12, 2, 1], [13, 12, 2, 1]);
	paint("#1f6f8b", [10, 12, 1, 1], [13, 12, 1, 1]);
	paint("#a8745a", [11, 14, 2, 1]);
	paint("#2f8f9d", [16, 16, 24, 16], [40, 16, 16, 10], [32, 48, 16, 10]);
	paint("#267682", [20, 20, 1, 12], [27, 20, 1, 12]);
	paint("#343b52", [0, 16, 16, 16], [16, 48, 16, 16], [16, 30, 24, 2]);
	paint("#20242f", [0, 29, 16, 3], [16, 61, 16, 3]);
	return canvas;
}
