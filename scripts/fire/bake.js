import * as T from 'three/webgpu';
import { FireSimulation } from './src/index.ts';
window.bake = async () => {
  const r = new T.WebGPURenderer({ antialias: false });
  r.toneMapping = T.ACESFilmicToneMapping;
  r.setSize(256, 256);
  document.body.appendChild(r.domElement);
  await r.init();
  if (!r.backend.device) throw Error('no GPU');
  const sc = new T.Scene(),
    cam = new T.PerspectiveCamera(26, 1, 0.1, 30);
  sc.background = new T.Color(0);
  cam.position.set(0, 1.11, 5.27);
  cam.lookAt(0, 1.11, 0);
  sc.add(new T.HemisphereLight(0xffd9ae, 0x552522, 0.4));
  const sim = new FireSimulation({
    voxelSize: 0.016,
    brickSize: 16,
    velocityDivisor: 2,
    smokeDivisor: 2,
    grid: { maxVoxels: 3200000 },
    seed: 456,
    flame: {
      lifespan: 0.81,
      temperature: 2450,
      brightness: 1.65,
      opacity: 1.35,
      smokeRate: 0.45,
      expansionRate: 1.4,
    },
    smoke: { density: 1, dissipation: 1.8 },
    motion: { vorticity: 9.5, buoyancy: 1.85 },
    lighting: { illuminateScene: false },
    rendering: { halfResolution: false, raySteps: 175 },
  });
  sc.add(sim);
  for (let i = -2; i <= 2; i++) {
    const src = sim.addEmitter({
      shape: { type: 'sphere', radius: 0.255 - 0.043 * Math.abs(i) },
      emission: { flame: 1, heatRate: 16, smokeRate: 0.12 },
      velocity: {
        direction: [-0.28 * i, 0.83, Math.cos(i * 3.3) * 0.7],
        speed: 1.24 + Math.sin(i * 2) * 0.45,
      },
    });
    src.object.position.set(i * 0.335, 0.148, Math.sin(i * 1.7) * 0.16);
  }
  await sim.initialize(r);
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 2048;
  const ctx = sheet.getContext('2d');
  for (let f = 0; f < 216; f++) {
    sim.update(1 / 60);
    r.render(sc, cam);
    if (f % 12 === 0) console.log(f);
    if (f >= 88 && f % 2 === 0) {
      const i = (f - 88) / 2;
      const x = (i % 8) * 256,
        y = Math.floor(i / 8) * 256;
      ctx.drawImage(r.domElement, x, y);
      if (!ctx.getImageData(x + 96, y + 156, 64, 100).data.some((v, j) => j % 4 === 0 && v > 50))
        throw Error('Empty frame ' + i);
    }
    if (f % 12 === 0) await r.backend.device.queue.onSubmittedWorkDone();
  }
  return sheet.toDataURL('image/webp', 0.93);
};
