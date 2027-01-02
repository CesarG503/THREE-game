# Bloques de construcción y recursos de Java Edition

Abre **E → Librería de Objetos → Bloques · Minecraft Java Edition**. Selecciona una miniatura, ajusta las propiedades disponibles y pulsa **Equipar bloque**. También puedes hacer doble clic o arrastrar la pieza a una casilla. El ajuste a cuadrícula se comparte con la configuración del editor. **R** gira la pieza un cuarto de vuelta.

La mano muestra una miniatura 3D del bloque equipado en ambas cámaras. Usa las texturas, el tinte y las propiedades de la variante elegida. Al colocarla, la mano avanza y rebota. La pieza da un pequeño rebote vertical si tiene espacio encima. Su base, su posición y sus colisiones quedan fijas desde el primer instante. Si el editor rechaza la posición, la mano permanece quieta.

## Ítems y equipo

En **E → Librería de Objetos → Ítems · Minecraft Java Edition**, filtra por categoría o busca por nombre o identificador. Pulsa **Equipar ítem**, haz doble clic o arrastra la miniatura a una casilla. En primera persona la mano sigue a la cámara. En tercera persona el objeto se coloca en el brazo del personaje.

| Acción | Control |
| --- | --- |
| Picar o atacar | Clic izquierdo con la herramienta. Mantén pulsado para repetir los golpes de minería. La barra indica los usos restantes. |
| Espadas de madera, piedra, cobre, hierro, oro, diamante y netherita | Usan Defensa astral. Clic izquierdo para los cortes, derecho para la guardia e izquierdo durante la guardia para contraatacar. Mayús izquierda activa la esquiva y Z la lluvia de espadas. |
| Descortezar, labrar, crear un camino o usar un cubo | Clic derecho sobre un bloque con el hacha, la azada, la pala o el cubo. |
| Plantar | Clic derecho sobre la cara superior de tierra de cultivo con semillas, patata o zanahoria. |
| Comer o beber | Clic derecho. Cambiar de casilla durante la animación cancela el consumo. Los alimentos recuperan salud. |
| Vestir o intercambiar | Clic derecho en una casilla con armadura o con la pieza en la mano. Pulsa una pieza en **Equipo** para devolverla a una casilla libre. |
| Usar el arco o el catalejo | Mantén pulsado y suelta. El arco necesita flechas en partida. |
| Lanzar un objeto | Clic derecho con un proyectil, el tridente o una poción arrojadiza. |

El arco sigue el estilo de animación del personaje. En **Clásica** aparece a la derecha en primera persona, sin brazos, y usa los tres fotogramas de tensión del paquete. En **Procedural** una mano sostiene la empuñadura y la otra tira de la cuerda. Al soltarla, la cuerda vibra y los brazos vuelven a su postura inicial. Los avatares GLB necesitan dos cadenas de hombro, codo y muñeca reconocibles para mover las dos manos.

Simplista incluye los sprites de Rappenem. Los PNG en `assets/minecraft/textures/item/` se extruyen bajo demanda, con una geometría compartida por variante. Los fotogramas del arco y las capas auxiliares se usan al dibujar el objeto. La armadura se adapta a los avatares de bloques y admite hojas de equipo cuadradas y capas clásicas 64 × 32. Cada punto de defensa reduce el daño en un 4 %, hasta el 80 %.

La minería afecta a bloques Java individuales. Una estructura importada como prefab sigue siendo una unidad. Los materiales sin acción específica se pueden sostener, mostrar y soltar. El panel identifica las pociones que solo tienen animación. Las reglas de uso están en `src/client/items/java/`.

Los agarres se ajustan en `Grip.ts`. Cada guía indica la palma y la punta en una cuadrícula de referencia de 16 × 16. Al cargar una textura el agarre busca el píxel visible más cercano. El brazo usa cinemática inversa para alcanzar el objetivo o la boca. La fase de impacto en `ActionPose.ts` sincroniza el gesto, el desgaste y la modificación del bloque. Cambiar de casilla antes del contacto cancela el golpe.

## Packs

Importa un ZIP o la carpeta raíz que contiene `assets/`. Se admiten carpetas contenedoras dentro del ZIP. El pack es una preferencia local guardada en IndexedDB. **Restaurar** vuelve a los archivos del proyecto en `public/assets/texture_pack/Simplista 64x R36/`. Vite indexa esa carpeta al arrancar o compilar, así que reinicia el servidor si añades archivos allí.

Un mapa conserva `blockId`, `blockState` y `blockTint` en `logicProperties` de cada `java_block`. Para ver un modelo personalizado en otros equipos hay que instalar allí su pack. La geometría del modelo también interviene en las colisiones. En una partida compartida conviene usar los mismos modelos en todos los equipos.

El lector busca `assets/<namespace>/blockstates/<id>.json`, `models/block/*.json` y `textures/block/*.png`, con animación opcional en `*.png.mcmeta`. El tamaño de entrada máximo es 256 MB. Se aplican límites adicionales de 30 000 recursos, 512 MB descomprimidos y 32 MB por recurso. La importación lee datos e imágenes y no ejecuta código del pack.

## Relieve y reflejos de Simplista

En **E → Config Entorno → Shaders de bloques · LabPBR**, marca **Activar LabPBR**. El ajuste se guarda con el mapa y está apagado por defecto. **Simplista** aplica los valores recomendados. **Ligero** conserva las normales y el brillo y omite los cálculos de profundidad y sombras pequeñas. Ambos botones activan el efecto. Los ajustes de cámara se pueden combinar con este material.

Para probarlo, coloca arenisca cincelada, hierro y oro juntos. Activa la luz solar directa y oriéntala en diagonal hacia la pared, con una elevación de unos 40°. Prueba una intensidad solar de 3 y ambiente de 1,05. Un cielo con cubemap permite reflejar el entorno en los metales. Con un cielo procedural se aproxima el reflejo del cielo y el suelo según las luces. No se reflejan los objetos cercanos en tiempo real.

- El lector de [LabPBR](https://shaderlabs.org/wiki/LabPBR_Material_Standard) busca, por ejemplo, `chiseled_sandstone_n.png` y `chiseled_sandstone_s.png` junto al archivo de color. Admite el pack incluido, carpetas y ZIP. Los mapas auxiliares siguen los fotogramas de la textura base o se pueden dejar estáticos. Se admiten hasta 4 194 304 píxeles por mapa auxiliar.
- **Intensidad del relieve**, **Oclusión en hendiduras** y **Profundidad y sombras** utilizan las normales, la oclusión y la altura de `_n`. La profundidad se atenúa a distancia. El efecto es visual y conserva la geometría, la cuadrícula y las colisiones.
- **Reflejos**, **Humedad** y **Emisión** aprovechan la suavidad, reflectancia, tipo de metal, porosidad y emisión de `_s`. La emisión hace visible el material en la oscuridad. Para iluminar otras superficies añade una luz a la escena.
- Los mapas auxiliares se cargan para bloques y construcciones en uso. Si sustituyes la imagen de color, incluye sus propios mapas auxiliares para obtener estos detalles. Los canales ausentes usan valores neutros. No hace falta instalar shaders de Minecraft.

## Construcciones de la comunidad

En **Prefabs → Minecraft** están **Burro** (Sponge v2), **Puente de los faroles** (Sponge v3) y **Fuente del patio** (Structure Block). Pulsa **Importar .schem · .nbt** para elegir otro archivo de Java Edition. La importación abre una vista previa y añade el prefab a tu biblioteca local. Con **R** giras 90°, con **G** activas o desactivas el imán y con **Re Pág** o **Av Pág** ajustas la altura. Confirma con **Enter** o **Colocar**. **Esc** cancela la colocación y conserva el archivo en la biblioteca.

El botón **⋯ → Sincronizar** permite guardar una copia privada en el servidor con tu cuenta. **Exportar JSON** genera un prefab del editor. Si el navegador se queda sin espacio local, la biblioteca avisa y mantiene la importación en memoria durante la sesión.

- Se leen NBT sin comprimir, gzip y zlib. Se usa la primera paleta en estructuras de Java con varias alternativas. Se conservan identificadores, propiedades de bloque y posiciones relativas. El punto de colocación es el centro de la base. Se omiten el aire, las entidades, los inventarios, los comandos, los biomas y los metadatos de edición.
- Cada construcción se guarda como un objeto `java_structure`. Se agrupan las caras visibles por regiones, con colisiones de superficie y una cuadrícula de ocupación para poder construir encima o en los huecos. Se mueve y se gira como una unidad. Los bloques internos no son objetos editables por separado.
- Para proteger la memoria del navegador se admiten hasta 48 MiB de entrada y descomprimidos, 4096 celdas por eje, 16 777 216 celdas de volumen, 500 000 bloques ocupados, 8192 entradas de paleta y 1 500 000 caras visibles. Un modelo complejo puede llegar al límite de caras antes que al de bloques. El formato antiguo `.schematic` de IDs numéricos y los archivos de Bedrock quedan fuera de este lector.

## Catálogo y propiedades

- El catálogo ofrece 914 identificadores en 139 tarjetas agrupadas en Materiales, Terreno, Naturaleza, Decoración, Taller, Construcción, Mecanismos y Especiales. Los modelos y estados adicionales del pack aparecen en **Del pack**. El número de la tarjeta indica cuántas variantes contiene. Al pulsar **Tablas de roble** puedes elegir entre 13 variantes. La búsqueda encuentra también las variantes por nombre sin tildes o por identificador.
- En las escaleras, **Forma → Automático** coloca un tramo recto al apuntar al suelo. Al apuntar a una escalera existente, el peldaño bajo crea una esquina interior y el alto una exterior. El lado depende del punto de impacto y del giro elegido con **R**. Puedes fijar otra forma en el selector. La elección automática se calcula por colocación y queda guardada con la pieza.
- El modo automático también orienta troncos, cadenas y varas, cuelga linternas al apuntar al techo, ajusta la mitad de losas y trampillas, elige el montaje de palancas y botones, y alterna la bisagra al apuntar a otra puerta. Los ajustes manuales tienen prioridad.
- Los controles cambian según la pieza. Puedes abrir puertas y cofres, ajustar bisagras, cambiar la forma de escaleras, montar accesorios en paredes o techos, elegir la cantidad de velas, plantas en macetas, niveles de líquido o estados de mecanismos. Ajusta las propiedades antes de equipar. **Atravesable** permite pasar por una pieza sólida. Algunas decoraciones permiten el paso siempre.
- La biblioteca reserva 1 × 1 × 1 celda por pieza, salvo camas, puertas, soportes de armadura y plantas altas, que ocupan dos celdas. Las colisiones individuales usan las cajas de las partes del modelo. Las formas rotadas usan cajas envolventes locales.
- Se leen modelos de elementos y caras, herencia, referencias de texturas, UV, giros, tintes, variantes ponderadas y condiciones multipart. Las formas sin modelo propio recurren a plantillas locales. Algunos objetos especiales, como cuadros, cabezas y cofres, tienen una representación aproximada con texturas de bloque. Una textura sin resolver aparece a cuadros magenta. Para bloques personalizados instala el pack de la construcción.
- Las propiedades representan estados de construcción. El editor no simula circuitos, crecimiento, recipientes, descanso, fluidos ni código de mods. El soporte de packs no incluye extensiones OptiFine.
- La escena agrupa las caras por regiones de 16 × 16 × 16. Cada página del atlas y tipo de transparencia comparte geometría por región. Las páginas animadas se actualizan por separado. Se descartan las caras internas entre vecinos. Los bloques sueltos mantienen sus transformaciones individuales para selección y guardado.

## Ampliación

Añade la pareja de ID y nombre a la categoría correspondiente de `BlockTypes.ts`, junto con sus propiedades y etiquetas. Las variantes se generan por material y color en `Families.ts`. Para las formas sin JSON de origen, añade la plantilla a `SpecialModels.ts` o `Catalog.ts` y revisa `dimensions`, `permeable` y `connecting`. Las pruebas de `tests/javaStructures.test.mjs` cubren los lectores y la validación. Las pruebas de Chrome en `tests/e2e/editor.spec.ts` cubren cuadrícula, colisiones, recarga, importación, sincronización simulada, ZIP, animación, estados del catálogo y descarte entre regiones.
