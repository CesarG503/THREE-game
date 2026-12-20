import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Motion export ZIP store, CRC, bitrate, fps and frame limit', async () => {
  const server = await createServer({ configLoader: 'runner', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const zip = await server.ssrLoadModule('/src/client/ui/studio/MotionZip.ts');
    const frame = await server.ssrLoadModule('/src/client/ui/studio/MotionFrameExport.ts');
    const webm = await server.ssrLoadModule('/src/client/ui/studio/MotionWebm.ts');
    assert.equal(zip.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
    const bytes = zip.buildStoredZip([{ name: 'frame-0001.png', data: new Uint8Array([1, 2, 3]) }]);
    const view = new DataView(bytes.buffer);
    assert.equal(view.getUint32(0, true), 0x04034b50);
    assert.equal(view.getUint16(8, true), 0);
    assert.equal(view.getUint32(14, true), zip.crc32(new Uint8Array([1, 2, 3])));
    const central = bytes.findIndex((_, i) => bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 1 && bytes[i + 3] === 2);
    assert.ok(central > 0);
    assert.equal(new DataView(bytes.buffer).getUint32(central, true), 0x02014b50);
    // Every central header is 46 bytes plus its name: the directory size must match exactly.
    const dv = new DataView(bytes.buffer), eocd = bytes.length - 22;
    let at = dv.getUint32(eocd + 16, true);
    for (let n = 0; n < dv.getUint16(eocd + 10, true); n++) { assert.equal(dv.getUint32(at, true), 0x02014b50); at += 46 + dv.getUint16(at + 28, true) + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true); }
    assert.equal(at, eocd);
    assert.equal(webm.motionVideoBitrate(1280, 720, 'draft'), 2_500_000);
    assert.equal(webm.motionVideoBitrate(1280, 720, 'standard'), 6_000_000);
    assert.equal(webm.motionVideoBitrate(1280, 720, 'high'), 12_000_000);
    assert.equal(webm.motionVideoBitrate(1920, 1080, 'high'), 27_000_000);
    assert.equal(webm.validateMotionExportFps(60), 60);
    assert.throws(() => webm.validateMotionExportFps(11), /12 y 60/);
    assert.throws(() => webm.validateMotionExportFps(61), /12 y 60/);
    assert.equal(frame.motionFrameCount(10_000, 60), 600);
    assert.throws(() => frame.motionFrameCount(10_001, 60), /600 fotogramas/);
  } finally { await server.close(); }
});
