import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env");
const templatePath = resolve(process.cwd(), ".env.example");

function newSecret(bytes = 32) {
	return randomBytes(bytes).toString("base64url");
}

function parseEnv(text) {
	return new Map(text.split(/\r?\n/).flatMap((line) => {
		const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
		return match ? [[match[1], match[2].replace(/^['"]|['"]$/g, "")]] : [];
	}));
}

function validate(text) {
	const env = parseEnv(text);
	const required = ["POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB", "DATABASE_URL", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
	const missing = required.filter((key) => !env.get(key) || env.get(key) === "SETUP_REQUIRED");
	if (missing.length) {
		console.error(`Configuración local incompleta (${missing.join(", ")}). No se mostraron valores secretos; ejecuta npm run setup:local en una copia nueva.`);
		process.exitCode = 1;
		return false;
	}
	const weak = ["POSTGRES_PASSWORD", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]
		.filter((key) => (env.get(key)?.length ?? 0) < 24);
	if (weak.length) {
		console.error(`Hay credenciales locales de ejemplo (${weak.join(", ")}). Rótalas antes de levantar la pila; no se imprimieron sus valores.`);
		process.exitCode = 1;
		return false;
	}
	try {
		const databaseUrl = new URL(env.get("DATABASE_URL"));
		if (decodeURIComponent(databaseUrl.password) !== env.get("POSTGRES_PASSWORD")) {
			console.error("DATABASE_URL y POSTGRES_PASSWORD no coinciden. Ajusta la configuración local sin compartir sus valores.");
			process.exitCode = 1;
			return false;
		}
	} catch {
		console.error("DATABASE_URL no tiene un formato válido.");
		process.exitCode = 1;
		return false;
	}
	return true;
}

try {
	const current = await readFile(envPath, "utf8").catch(() => null);
	if (current !== null) {
		if (validate(current)) console.log("Configuración local presente; no se modificó .env.");
	} else {
		const template = await readFile(templatePath, "utf8");
		const password = newSecret();
		const accessKey = `viperio${randomBytes(12).toString("hex")}`;
		const s3Secret = newSecret();
		const generated = template
			.replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${password}`)
			.replace(/^S3_ACCESS_KEY_ID=.*$/m, `S3_ACCESS_KEY_ID=${accessKey}`)
			.replace(/^S3_SECRET_ACCESS_KEY=.*$/m, `S3_SECRET_ACCESS_KEY=${s3Secret}`)
			.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=postgresql://game_user:${encodeURIComponent(password)}@127.0.0.1:5433/threejs_game?schema=public`);
		if (!validate(generated)) process.exitCode = 1;
		else {
			await writeFile(envPath, generated, { flag: "wx", mode: 0o600 });
			console.log("Creado .env local con credenciales aleatorias. No se imprimieron secretos.");
		}
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : "No se pudo preparar el entorno local.");
	process.exitCode = 1;
}
