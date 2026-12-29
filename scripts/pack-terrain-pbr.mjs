// node scripts/pack-terrain-pbr.mjs <source-directory>
// Poly Haven JPGs, named <asset>_{col,arm,nor,disp}.jpg (nor = OpenGL).
// Pack each active set for two WebGL2 array textures, with no runtime CDN dependencies.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const input = process.argv[2];
if (!input) throw Error('Provide the source texture directory.');
const output = 'public/assets/textures/terrain';
await mkdir(output, { recursive: true });
const size = 512;
const layers = [
  ['dirt','grass_path_3',0], ['grass','aerial_grass_rock',2.2],
  ['rock','rock_wall_02',0], ['sand','aerial_beach_01',0],
  ['gravel','rocks_ground_05',4.8], ['mud','brown_mud_03',3.0],
  ['snow','snow_02',1.5], ['vegetation','forrest_ground_01',2.6],
  ['track','grass_path_2',0], ['scree','rocks_ground_04',3.5],
  ['dry','brown_mud_dry',2.8], ['cliff','rock_face',4.3], ['dune','coast_sand_01',1.7],
];
const clamp = value => Math.min(255,Math.max(0,Math.round(value)));
for (const [layer,name,strength] of layers) {
  const decode = suffix => sharp(join(input, name + '_' + suffix + '.jpg'))
    .resize(size,size).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const [col,arm,relief] = await Promise.all([decode('col'),decode('arm'),decode(strength ? 'disp' : 'nor')]);
  const albedo = Buffer.alloc(size*size*4), surface = Buffer.alloc(size*size*3);
  const h = (x,y) => relief[3*((y+size)%size*size + (x+size)%size)] / 255;
  const average = [0,1,2].map(ch => {
    let sum = 0;
    for (let i=ch; i<col.length; i+=3) sum += col[i];
    return sum/(size*size);
  });
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const i = y*size+x, j = i*3;
    // Keep the measured texture variations relative to the artist's tint.
    for (let c=0; c<3; c++) albedo[i*4+c] = clamp(180 + (col[j+c] - average[c])*0.78);
    albedo[i*4+3] = arm[j];
    if (strength) {
      const dx = strength * (h(x-1,y)-h(x+1,y)), dy = strength * (h(x,y+1)-h(x,y-1));
      const length = Math.hypot(dx,dy,1);
      surface[j] = clamp(127.5*(1+dx/length));
      surface[j+1] = clamp(127.5*(1+dy/length));
    } else {
      surface[j]=relief[j]; surface[j+1]=relief[j+1];
    }
    surface[j+2]=arm[j+1];
  }
  const save = (data,channels,suffix) => sharp(data,{raw:{width:size,height:size,channels}})
    .webp({quality:channels===3 ? 94 : 86,alphaQuality:75,smartSubsample:true})
    .toFile(join(output,layer+'-'+suffix+'.webp'));
  await Promise.all([save(albedo,4,'color-ao'),save(surface,3,'normal-roughness')]);
}
