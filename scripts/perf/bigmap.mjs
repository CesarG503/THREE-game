// Can a map of several furnished buildings be saved and read back intact? node scripts/perf/bigmap.mjs <copies>
import { account, api } from "./lab.mjs";
const base = process.env.VIPER_LAB_API ?? "http://127.0.0.1:8130", copies = Number(process.argv[2] ?? 2);
const auth = await account(base), token = auth.session.token;
const { map } = await api(base, "/maps/lab-alameda", { token }).then((r) => ({ map: r.map ?? r }));
const data = map.currentVersion.data;
const objects = Array.from({ length: copies }, (_, i) => data.objects.map((o) => ({ ...o, uuid: `${o.uuid}-${i}`, name: `Pieza ñandú ${i}` }))).flat();
const body = { name: "lab-grande", title: "lab-grande", data: { ...data, objects } };
const mb = (Buffer.byteLength(JSON.stringify(body)) / 1048576).toFixed(2);
let id;
try {
	const started = performance.now(), saved = await api(base, "/maps", { method: "POST", token, body });
	id = (saved.map ?? saved).slug ?? (saved.map ?? saved).id;
	const saveMs = Math.round(performance.now() - started), back = await api(base, `/maps/${id}`, { token }), read = (back.map ?? back).currentVersion.data.objects;
	console.log(`${mb} MB guardado en ${saveMs} ms; ${read.length} de ${objects.length} piezas; nombres intactos: ${read.every((o, i) => o.name === objects[i].name)}`);
} catch (e) { console.log(`${mb} MB NO se guarda: ${e.message.slice(0, 160)} ${e.cause?.code ?? ""}`); }
if (id) await api(base, `/maps/${id}`, { method: "DELETE", token });
