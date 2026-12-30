# Bloques de construcción y recursos de Java Edition

Abre **E → Librería de Objetos → Bloques · Minecraft Java Edition**. Selecciona una miniatura, ajusta las propiedades disponibles y pulsa **Equipar bloque**. También puedes hacer doble clic o arrastrar la pieza a una casilla. El ajuste a cuadrícula se comparte con la configuración del editor. **R** gira la pieza un cuarto de vuelta.

## Packs

Importa un ZIP o la carpeta raíz que contiene `assets/`. Se admiten carpetas contenedoras dentro del ZIP. El pack es una preferencia local guardada en IndexedDB. **Restaurar** vuelve a los archivos del proyecto en `public/assets/texture_pack/Simplista 64x R36/`. Vite indexa esa carpeta al arrancar o compilar, así que reinicia el servidor si añades archivos allí.

Un mapa conserva `blockId`, `blockState` y `blockTint` en `logicProperties` de cada `java_block`. Para ver un modelo personalizado en otros equipos hay que instalar allí su pack. La geometría del modelo también interviene en las colisiones. En una partida compartida conviene usar los mismos modelos en todos los equipos.

El lector busca `assets/<namespace>/blockstates/<id>.json`, `models/block/*.json` y `textures/block/*.png`, con animación opcional en `*.png.mcmeta`. El tamaño de entrada máximo es 256 MB. Se aplican límites adicionales de 30 000 recursos, 512 MB descomprimidos y 32 MB por recurso. La importación lee datos e imágenes y no ejecuta código del pack.

## Alcance de la primera fase

- El catálogo inicial contiene 41 piezas. Al importar recursos también aparecen identificadores de modelos y estados del pack. Una textura plana por sí sola no define la geometría de un bloque nuevo.
- Se leen modelos de elementos y caras, herencia, referencias de texturas, UV, giros, tintes, variantes ponderadas y condiciones multipart. Para las formas que normalmente aporta el cliente de Java Edition hay plantillas locales en `src/client/blocks/Catalog.ts`. Una textura sin resolver aparece a cuadros magenta.
- Cada pieza ocupa una celda de 1 × 1 × 1 salvo puertas y camas, que ocupan dos. Escaleras, losas, vallas y otras piezas usan cajas de colisión según su forma. Las formas rotadas usan cajas envolventes locales. Las plantas, raíles, antorchas, fuego y fluidos de muestra permiten el paso.
- Esta fase se ocupa de construcción y representación. La cama usa una aproximación con lana si falta su textura de entidad. No hay simulación de fluidos, circuitos, interacción de descanso ni compatibilidad general con entidades especiales, extensiones OptiFine, mapas PBR o código de mods.
- La escena agrupa caras en regiones de 16 × 16 × 16. Cada página de atlas y tipo de transparencia usa una geometría compartida por región. Las páginas animadas se actualizan por separado. Se descartan caras internas entre vecinos y se reconstruyen como máximo dos regiones por fotograma. Se mantienen las transformaciones individuales para seleccionar, guardar y recuperar las piezas.

## Ampliación

Añade la pareja de ID y nombre en `palette` de `Catalog.ts`. Para cubos con textura homónima basta esa línea. Para formas sin JSON de origen, añade la plantilla correspondiente y revisa `dimensions`, `permeable` y `connecting`. Las pruebas de Chrome en `tests/e2e/editor.spec.ts` cubren cuadrícula, colisiones, recarga, ZIP, animación, catálogo y descarte entre regiones. Al ampliar el catálogo actualiza también la cantidad esperada.
