import { TerrainField } from './TerrainField';
import { grassTileData } from './GrassTileData';
import type { TerrainBounds, TerrainSettings } from './TerrainSettings';
let field: TerrainField;
let bounds: TerrainBounds | null;
let revision = 0;
self.onmessage = (event: MessageEvent) => {
  const message = event.data;
  if (message.type === 'configure') {
    field = new TerrainField(message.settings as TerrainSettings);
    bounds = message.bounds; revision = message.revision;
  } else if (message.type === 'tile' && message.revision === revision && field) {
    const job = grassTileData(field,bounds,message.x,message.z);
    let result = job.next(); while (!result.done) result = job.next();
    const data = result.value;
    self.postMessage({ ...message, data }, { transfer: [data.roots.buffer, data.normals.buffer] });
  }
};
