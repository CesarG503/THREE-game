# Montañas y terreno procedural

Abre **E → Config Entorno → Límites y Reglas del Mapa → Montañas y terreno procedural** en el editor. En mapas nuevos el terreno se inicia desactivado. Al activarlo sustituye al suelo base y conserva objetos, paredes y techos del mapa.

## Prueba rápida

1. Selecciona **Valle de montaña** para el sendero cálido o **Pradera de granito** para rocas grises y césped más corto. Pulsa **Aplicar paisaje**. Ambos conservan la semilla, la extensión y las ediciones previas.
2. Pulsa **Probar pala 3D**. Haz clic para extraer una porción esférica de suelo. Arrastra para cavar una zanja y suelta para aplicar el gesto. Para profundizar, vuelve a apuntar al fondo. Apunta a una pared para extender una cavidad lateral.
3. Activa **Ver celda 3D** para ver las ocho esquinas de la celda bajo el cursor. El naranja marca suelo y el celeste marca aire. El panel indica el índice de la tabla y cuántos triángulos contiene ese caso antes de descartar degenerados.
4. Usa **Deshacer** o **Rehacer** para recorrer hasta 50 cambios locales. **Esc** termina la edición. **Regenerar excavaciones** elimina solo los cortes de la pala. El pincel clásico **Excavar** baja la altura del terreno y permanece intacto.
5. En **Editar terreno a mano**, pinta cualquiera de las ocho capas o usa **Restaurar bioma automático**. El mapa cenital representa la superficie superior. Para trabajar bajo un techo usa la vista 3D.

La pala pertenece al editor de mapas. Las ediciones se guardan en `environmentConfig.proceduralTerrain.strokes`, junto con el resto de la receta, y siguen la exportación y sincronización del mapa. Cada corte guarda su centro mundial (`x`, `height`, `z`) y radio. Cambiar de semilla o paisaje conserva esas coordenadas, de modo que una excavación puede quedar enterrada o fuera del nuevo relieve.

## Paisajes y vegetación

El selector conserva las siete recetas originales. Las ocho adicionales funcionan con la misma cuadrícula, edición, semilla y física. Para recorrerlas por primera vez se recomienda una extensión de 100 × 100 m centrada en el origen, con sectores de 32 m y resolución 64. En mapas pequeños algunas formaciones quedan fuera de los límites.

| Paisaje | Qué buscar |
| --- | --- |
| Pantano y humedales | Bajíos fangosos, juncos, nenúfares y árboles con raíces expuestas |
| Sabana | Pradera seca, acacias de copa ancha, charcas y roca rojiza |
| Campo y praderas | Trigo en hileras, caminos, colinas y río sinuoso |
| Costa y acantilados | Playa hacia X positivo, frente rocoso hacia X negativo e islotes erosionados |
| Cuevas y cavernas | Entrada en el origen, bóvedas excavables, estalactitas y cristales junto al río |
| Mesetas y altiplanos | Cimas planas, estratos, taludes y arbustos dispersos |
| Bosque templado | Coníferas, árboles de hoja caduca, hojarasca y musgo |
| Terreno volcánico | Conos, cráteres, ceniza, agujas de basalto y grietas emisivas |

En **Elementos naturales y árboles** elige **Poligonales**, **EZ-Tree** o **Mezcla**. La proporción de mezcla va de 0 a 1 y afecta a los árboles, no al césped ni a las rocas. El mapa guarda las elecciones por paisaje en `natureByLandscape`. Los lugares sin árboles, como el interior de las cuevas, mantienen sus elementos propios. Las recetas clásicas sin arbolado mantienen su distribución de origen mientras no personalices los elementos. Al cambiar el estilo o la densidad, se reconstruyen únicamente las instancias, en una cola separada de la malla y los colisionadores.

En **Agua y costas**, Water2 añade reflejos y refracción. El campo y las cuevas tienen una cascada en la orilla derecha cerca de Z = −16 m. Para encontrarla, desde el origen sigue el cauce hacia Z negativo. Se oculta al secar el cauce o quitar su apoyo. El agua se ajusta al nivel configurado y las pinceladas. La corriente y la lava son efectos visuales, sin simulación hidráulica, daño ni desplazamiento del personaje.

## Volumen, regeneración y física

- `TerrainField.ts` genera el relieve con Perlin, fBm, crestas y amortiguación por pendiente. El valle añade un sendero sinuoso y terrazas. La densidad es positiva en suelo sólido. A la altura base menos Y se le restan volúmenes esféricos mediante el mínimo con la distancia firmada de cada corte.
- `TerrainVolume.ts` recorre una cuadrícula 3D en coordenadas mundiales. Para cada columna usa las alturas de las esquinas y los intervalos de las excavaciones para omitir el volumen uniforme. Marching Cubes emplea las tablas de 256 configuraciones de Three.js, interpola los cruces de densidad cero y comparte vértices por arista. La malla del agua es independiente.
- El paso horizontal es el tamaño del sector dividido por la resolución. El vertical es el mayor entre ese paso y la altura configurada dividida por 96. Con sectores de 32 m y resolución 64, el valle usa celdas de 0,5 m. El radio mínimo de la pala se adapta al detalle. Si necesitas huecos pequeños, aumenta la resolución antes de cavar.
- `ProceduralTerrain.ts` mantiene sectores cerca del jugador y la cámara. Un golpe de pala invalida solo sectores cercanos al corte. Cada sector conserva su malla y su colisión hasta sustituirlas juntas. Un parche temporal de Rapier evita caídas mientras se carga el suelo bajo el jugador. La consulta de altura usa la intersección superior de los mismos triángulos.
- `TerrainMaterial.ts` mezcla ocho pesos normalizados por pendiente, humedad, costa, sendero, nieve, tierra expuesta y trazos. La proyección triplanar usa coordenadas del mundo y dos texturas de arreglo con mipmaps. El color de cada capa se ajusta en **Materiales PBR y biomas**.
- `GrassStreaming.ts` distribuye la grama en sectores de 8 m. Cerca del jugador cada hoja usa tres triángulos y se curva con el viento. A partir de 12 m o del 44 % del radio, lo que ocurra primero, cada sector usa hasta cinco triángulos por mata. Al final del radio se desvanece la geometría y queda la textura. Los sectores fuera de cámara pueden conservarse en caché sin dibujarse. Si el worker falla, las raíces se calculan por filas en el hilo principal.
- `BiomeProfiles.ts` define el relieve y los materiales de cada zona. En las cuevas se resta un volumen entre suelo y bóveda antes de aplicar los cortes de la pala. El agua y los minerales se colocan en el piso interior. La consulta normal de altura conserva la superficie superior.
- `NaturalElements.ts` distribuye instancias por semilla y conserva la distribución de `ValleyFoliage.ts`. `NatureShapes.ts` usa curvas Catmull-Rom con tubos afilados para ramas, raíces y juncos. `TreePrototypes.ts` genera dos niveles de detalle a partir de cada esqueleto de EZ-Tree y crea localmente la máscara de las hojas. Son elementos decorativos sin colisión propia. La iluminación y la niebla dependen del mapa.
- `TerrainWater.ts` comparte un par de capturas de 384 × 384 por cámara y actualización entre los sectores visibles. El mapa de flujo y las partículas usan la tangente y el recorrido de la misma spline que excava el río. Un plano vertical curvado con sombreador animado y espuma simula la cascada. Desactiva Water2 para volver al agua sencilla.

## Texturas y verificación

Los 26 WebP locales de 13 conjuntos están en `public/assets/textures/terrain/`. Consulta `SOURCES.md` en esa carpeta para conocer la procedencia y el empaquetado. Cada perfil usa ocho capas PBR simultáneas. No se descargan recursos externos durante la partida.

El código de [EZ-Tree](https://github.com/dgreenheck/ez-tree/tree/dcf309bd86bd521083d9c70f01f2de45fdc7c457/src/lib) de Daniel Greenheck está en `src/client/vendor/ez-tree` con su licencia MIT. Se incluye también el aviso en `public/assets/licenses/ez-tree.txt`. Se usa el generador directamente con Three.js del proyecto, sin cargar la aplicación de demostración.

Ejecuta `node --test tests/terrain-sculpt.test.mjs` para comprobar trazos, cavidades, uniones, capas, LOD, colisiones y regeneración. Usa `npm run typecheck` para validar el proyecto.
