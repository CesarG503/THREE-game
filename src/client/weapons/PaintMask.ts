import { paintMask } from "../../../server/shared/PaintShape";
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
  const base=120-amount*27;
  const {radius,drops}=paintMask(amount);
  ctx.beginPath();
  radius.forEach((r,i)=>{
    const angle=tau*i/radius.length;
    ctx.lineTo(127*r*Math.cos(angle),127*r*Math.sin(angle));
  });
  ctx.closePath();
  ctx.fill();
  for(const d of drops)drop(127*d.x,127*d.y,127*d.r);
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
