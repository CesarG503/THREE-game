// Regenerates docs/viper-motion/motion.schema.json from the shared contract (node scripts/generate-motion-schema.mjs).
import { writeFileSync } from "node:fs";
import { buildMotionSchema } from "../server/shared/viperMotionContract.ts";
const target = new URL("../docs/viper-motion/motion.schema.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(buildMotionSchema(), null, 2)}\n`);
console.log("motion.schema.json actualizado");
