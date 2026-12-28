# Montañas y terreno procedural

Abre **E → Config Entorno → Límites y Reglas del Mapa → Montañas y terreno procedural** en el editor. En mapas nuevos el terreno se inicia desactivado. Al activarlo sustituye al suelo base y conserva objetos, paredes y techos del mapa.

## Prueba rápida

1. Selecciona **Valle de montaña** para el sendero cálido o **Pradera de granito** para rocas grises y césped más corto. Pulsa **Aplicar paisaje**. Ambos conservan la semilla, la extensión y las ediciones previas.
2. Pulsa **Probar pala 3D**. Haz clic para extraer una porción esférica de suelo. Arrastra para cavar una zanja y suelta para aplicar el gesto. Para profundizar, vuelve a apuntar al fondo. Apunta a una pared para extender una cavidad lateral.
3. Activa **Ver celda 3D** para ver las ocho esquinas de la celda bajo el cursor. El naranja marca suelo y el celeste marca aire. El panel indica el índice de la tabla y cuántos triángulos contiene ese caso antes de descartar degenerados.
4. Usa **Deshacer** o **Rehacer** para recorrer hasta 50 cambios locales. **Esc** termina la edición. **Regenerar excavaciones** elimina solo los cortes de la pala. El pincel clásico **Excavar** baja la altura del terreno y permanece intacto.
5. En **Editar terreno a mano**, pinta cualquiera de las ocho capas o usa **Restaurar bioma automático**. El mapa cenital representa la superficie superior. Para trabajar bajo un techo usa la vista 3D.

La pala pertenece al editor de mapas. Las ediciones se guardan en `environmentConfig.proceduralTerrain.strokes`, junto con el resto de la receta, y siguen la exportación y sincronización del mapa. Cada corte guarda su centro mundial (`x`, `height`, `z`) y radio. Cambiar de semilla o paisaje conserva esas coordenadas, de modo que una excavación puede quedar enterrada o fuera del nuevo relieve.

## Volumen, regeneración y física

- `TerrainField.ts` genera el relieve con Perlin, fBm, crestas y amortiguación por pendiente. El valle añade un sendero sinuoso y terrazas. La densidad es positiva en suelo sólido. A la altura base menos Y se le restan volúmenes esféricos mediante el mínimo con la distancia firmada de cada corte.
- `TerrainVolume.ts` recorre una cuadrícula 3D en coordenadas mundiales. Para cada columna usa las alturas de las esquinas y los intervalos de las excavaciones para omitir el volumen uniforme. Marching Cubes emplea las tablas de 256 configuraciones de Three.js, interpola los cruces de densidad cero y comparte vértices por arista. La malla del agua es independiente.
- El paso horizontal es el tamaño del sector dividido por la resolución. El vertical es el mayor entre ese paso y la altura configurada dividida por 96. Con sectores de 32 m y resolución 64, el valle usa celdas de 0,5 m. El radio mínimo de la pala se adapta al detalle. Si necesitas huecos pequeños, aumenta la resolución antes de cavar.
- `ProceduralTerrain.ts` mantiene sectores cerca del jugador y la cámara. Un golpe de pala invalida solo sectores cercanos al corte. Cada sector conserva su malla y su colisión hasta sustituirlas juntas. Un parche temporal de Rapier evita caídas mientras se carga el suelo bajo el jugador. La consulta de altura usa la intersección superior de los mismos triángulos.
- `TerrainMaterial.ts` mezcla ocho pesos normalizados por pendiente, humedad, costa, sendero, nieve, tierra expuesta y trazos. La proyección triplanar usa coordenadas del mundo y dos texturas de arreglo con mipmaps. El color de cada capa se ajusta en **Materiales PBR y biomas**.
- `GrassStreaming.ts` distribuye la grama en sectores de 8 m. Cerca del jugador cada hoja usa tres triángulos y se curva con el viento. A partir de 12 m o del 44 % del radio, lo que ocurra primero, cada sector usa hasta cinco triángulos por mata. Al final del radio se desvanece la geometría y queda la textura. Los sectores fuera de cámara pueden conservarse en caché sin dibujarse. Si el worker falla, las raíces se calculan por filas en el hilo principal.
- `ValleyFoliage.ts` agrupa por instancia árboles, arbustos, flores y rocas. Son elementos decorativos sin colisión propia. La iluminación, la niebla y la muerte por caída dependen de la configuración del mapa. El agua es visual y no añade natación.

## Texturas y verificación

Los 16 WebP locales están en `public/assets/textures/terrain/`. Consulta `SOURCES.md` en esa carpeta para conocer la procedencia y el empaquetado. No se descargan recursos externos durante la partida.

Ejecuta `node --test tests/terrain-sculpt.test.mjs` para comprobar trazos, cavidades, uniones, capas, LOD, colisiones y regeneración. Usa `npm run typecheck` para validar el proyecto.
