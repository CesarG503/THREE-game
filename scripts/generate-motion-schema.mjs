// Regenerates docs/viper-motion/motion.schema.json from the shared contract (node scripts/generate-motion-schema.mjs).
import { writeFileSync } from "node:fs";
import { createServer } from "vite";
const target = new URL("../docs/viper-motion/motion.schema.json", import.meta.url);
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
try {
	const { buildMotionSchema } = await vite.ssrLoadModule("/server/shared/viperMotionContract.ts");
	writeFileSync(target, `${JSON.stringify(buildMotionSchema(), null, 2)}\n`);
	console.log("motion.schema.json actualizado");
} finally {
	await vite.close();
}
