/** Minimal ZIP store writer for a sequence of PNG frames. No compression or dependencies. */
export interface ZipEntry { name: string; data: Uint8Array }
const encoder = new TextEncoder();
const crcTable = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
	return table;
})();
export function crc32(data: Uint8Array): number { let crc = 0xffffffff; for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
const u16 = (v: number) => [v & 255, (v >>> 8) & 255];
const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
export function buildStoredZip(entries: ZipEntry[]): Uint8Array {
	const chunks: Uint8Array[] = [], central: Uint8Array[] = []; let offset = 0;
	for (const entry of entries) {
		const name = encoder.encode(entry.name), data = entry.data, crc = crc32(data);
		const local = new Uint8Array([0x50,0x4b,3,4,20,0,0,0,0,0,0,0,0,0,...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0,...name]);
		chunks.push(local, data);
		// Central header: signature, made by, needed, flags, method, time, date (46 bytes before the name).
		central.push(new Uint8Array([0x50,0x4b,1,2,20,0,20,0,0,0,0,0,0,0,0,0,...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0,0,0,0,0,0,0,...u32(0),...u32(offset),...name]));
		offset += local.length + data.length;
	}
	const centralBytes = central.reduce((n, part) => n + part.length, 0);
	const end = new Uint8Array([0x50,0x4b,5,6,0,0,0,0,...u16(entries.length),...u16(entries.length),...u32(centralBytes),...u32(offset),0,0]);
	const out = new Uint8Array(offset + centralBytes + end.length); let at = 0;
	for (const part of [...chunks, ...central, end]) { out.set(part, at); at += part.length; }
	return out;
}
