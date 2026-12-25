# Terreno procedural

Se configura desde **E → Config Entorno → Límites y Reglas del Mapa → Montañas y terreno procedural**.

La referencia visual es [Fractal Mountains de Three.js Demos](https://threejsdemos.com/demos/raymarching/fractals). Esta implementación usa Perlin con gradientes, fBm, crestas y amortiguación del detalle por pendiente. Se materializa en mallas Three.js y colisiones Rapier para permitir caminar, colocar objetos y esculpir dentro del editor. No utiliza la pasada de ray marching de la demostración.

- `TerrainSettings.ts` valida parámetros y calcula los límites. La configuración predeterminada está desactivada y usa el ancho y largo del mapa al activarla. Los mapas circulares y las formas dibujadas se cubren con su rectángulo envolvente.
- `TerrainField.ts` evalúa la semilla y los trazos en coordenadas mundiales. Las ediciones se indexan espacialmente. Agua y biomas tienen máscaras independientes de la altura.
- `ProceduralTerrain.ts` mantiene sectores alrededor de la cámara y del jugador. La carga durante el desplazamiento tiene un presupuesto de dos sectores por fotograma, priorizando el sector del jugador antes de la física. Los sectores retirados liberan geometrías y colisiones. Las normales se calculan con muestras mundiales para conservar continuidad en las uniones.
- `TerrainPanel.ts` expone presets, controles y un lienzo cenital con pinceles. Cada gesto es un cambio que se puede deshacer. Conserva 50 cambios locales de la sesión.

La receta completa se guarda en `environmentConfig.proceduralTerrain`, incluidos los trazos. Pasa por la exportación, carga y sincronización colaborativa existentes. Los mapas antiguos sin esta propiedad desactivan el terreno. La malla se reconstruye a partir de la receta, sin guardar todos sus vértices.

El agua es una superficie visual animada al nivel seleccionado, recortada por el relieve y la máscara pintada. No añade natación ni flotabilidad. La vegetación es el color del bioma, no instancias de plantas. Las reglas de paredes, muerte por caída, iluminación y niebla del mapa siguen siendo independientes. El terreno infinito se genera al desplazarse y mantiene en memoria una zona acotada por el radio de sectores. El detalle y el radio se pueden reducir para ahorrar GPU, CPU y colisiones.

La generación sustituye al suelo base mientras está activa. Conserva objetos, paredes y techos. Al elevar el terreno se coloca al jugador sobre la superficie si queda debajo, y la reaparición considera la altura del terreno.
