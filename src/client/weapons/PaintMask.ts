import * as THREE from "three";

// A shared atlas keeps the number of textures independent of map size and
// weapon colours. The upper row has gravity streaks for upright surfaces.
const tile = 256;
export function drawPaintMask(ctx: CanvasRenderingContext2D, amount: number, wall: boolean, color = "white") {
  let seed = 809;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tau = Math.PI * 2;
  ctx.save();
  ctx.translate(tile / 2, tile / 2);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = "round";
  const drop = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  };
  const base = 103 - amount * 35;
  const spikes = Array.from({ length: 14 }, () => [next() * tau, next() ** 2 * 44, 0.001 + next() * 0.009]);
  ctx.beginPath();
  for (let i = 0; i <= 360; i++) {
    const a = (tau * i) / 360;
    let r = base + (1 + amount * 4) * (Math.sin(5 * a) + Math.sin(8 * a + 2) + 0.6 * Math.cos(17 * a));
    for (const [angle, height, falloff] of spikes)
      r += amount * height * Math.exp((Math.cos(angle - a) - 1) / falloff);
    r = Math.min(119, r);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < amount * 72; i++) {
    const a = next() * tau,
      d = base + next() * (118 - base);
    drop(Math.cos(a) * d, Math.sin(a) * d, 1 + next() ** 3 * 6);
  }
  if (wall) {
    for (let i = 0; i < 6; i++) {
      const x = (next() - 0.5) * base * 1.65,
        y = base * 0.8 + next() * (119 - base * 0.8);
      ctx.lineWidth = 2 + next() * 5;
      ctx.beginPath();
      ctx.moveTo(x, 12);
      ctx.quadraticCurveTo(x + 3, 66, x, y);
      ctx.stroke();
      drop(x, y, ctx.lineWidth * 0.75);
    }
  }
  ctx.restore();
}

export function paintAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 4 * tile;
  canvas.height = 2 * tile;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate((i % 4) * tile, Math.floor(i / 4) * tile);
    drawPaintMask(ctx, (i % 4) / 3, i < 4);
    ctx.restore();
  }
  // Feather the height, keeping the actual paint edge crisp. A single shared
  // height texture gives the rim a wet highlight under the scene lights.
  const bump = document.createElement("canvas");
  bump.width = canvas.width;
  bump.height = canvas.height;
  const height = bump.getContext("2d")!;
  height.fillStyle = "black";
  height.fillRect(0, 0, bump.width, bump.height);
  height.filter = "blur(3px)";
  height.drawImage(canvas, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return { map: texture, bumpMap: new THREE.CanvasTexture(bump) };
}
