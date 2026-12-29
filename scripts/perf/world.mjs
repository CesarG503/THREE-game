// Saves the physics world of a map to time routes without a browser. node scripts/perf/world.mjs <url> <slug> <file>
import { writeFileSync } from "node:fs";
import { account, launch, open } from "./lab.mjs";
const [, , url, slug, file] = process.argv;
const auth = await account(process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130"), browser = await launch();
try {
	const page = await open(browser, url, `/play/${slug}`, { auth });
	const text = await page.evaluate(() => { const bytes = window.__viperGame.world.takeSnapshot(); let s = ""; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
	writeFileSync(file, Buffer.from(text, "base64")); console.log(file, Buffer.from(text, "base64").length);
} finally { await browser.close(); }
