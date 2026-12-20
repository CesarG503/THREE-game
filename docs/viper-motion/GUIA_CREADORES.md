# Guía breve para creadores de Viper Motion

Viper Motion te permite diseñar y animar las pantallas de tu mapa (muerte, carga, transiciones y HUD) directamente desde el editor visual, sin programar.

## 1. Primeros pasos

Desde aquí eliges qué pantalla verá el jugador en cada momento de la partida y accedes a los editores de Viper Motion.

1. Abre tu mapa en el editor y entra en el panel **Configuración de Partida**.
2. Selecciona la pestaña **Modos y Pantallas** en la barra superior del panel.
3. Comprueba qué modo estás editando en el selector **Modo:** y asegúrate de estar en la vista **Pantallas** (junto a **Reglas de partida**).
4. Verás cinco tarjetas con vista previa animada al pasar el cursor: **Muerte**, **Carga**, **Entrada**, **Salida** y **HUD**.
5. Cada tarjeta incluye tres botones: **Cambiar** (elegir plantilla o preset), **Personalizar** (editar textos, colores y estilo) y **Probar** (verla en pantalla).
6. En la tarjeta **HUD** puedes activar la casilla **Usar HUD animado** y enlazar estados con las señales del mapa.
7. Cuando hagas cambios sin persistir, pulsa **Cambios sin guardar · Guardar en el mapa** en la barra superior para guardarlos.

## 2. Personalización rápida

1. En la tarjeta **Muerte**, pulsa **Cambiar** para abrir la galería **Plantillas de pantalla de muerte**; pasa el cursor sobre cualquier tarjeta para previsualizarla y haz clic para aplicarla.
2. Pulsa **Personalizar** para abrir el editor rápido con vista previa en vivo.
3. Edita los campos de texto y usa los chips de **Insertar variable en el campo activo:** (como `{killer_name}`, `{killer_weapon}`, `{cause}` o `{countdown}`).
4. En **Paleta**, ajusta el **Color de acento** y, si la plantilla los ofrece, los **Colores de la plantilla**.
5. En **Tipografía**, elige entre **Rajdhani**, **Inter**, **Mono**, **Serif**, **Display** o **Redondeada** y marca **Aplicar a todos los textos** si quieres unificar toda la pantalla.
6. En **Fondo**, alterna entre **Ninguno**, **Viñeta 3D**, **Competitivo** y **Cubos 3D**.
7. En **Movimiento**, regula **Intensidad**, **Velocidad** y la **Animación del título** (**Entrada**, **Mientras está en pantalla** y **Salida**).
8. Si necesitas volver al estado original, despliega **Más opciones** y pulsa **Restablecer plantilla**.
9. Usa **Probar en el juego** para verificar el resultado real y confirma con **Guardar y aplicar** (en **Carga**, **Entrada** y **Salida** también tienes **Solo guardar** y **Usar en el mapa**).

## 3. Creación visual

1. Desde el editor rápido pulsa **Studio avanzado** (o **Abrir en el Studio** si partes de una plantilla oficial de carga o transición).
2. Organiza tu espacio desde las ventanas **Lienzo**, **Herramientas**, **Inspector**, **Timeline**, **Código** y **Validación**, o cambia de espacio de trabajo (**Esencial**, **Profesional**, **Motion Design**, entre otros).
3. Pulsa `Ctrl+K` para abrir la paleta de comandos y ejecutar cualquier acción por nombre.
4. Añade elementos con **Añadir título**, **Añadir texto**, **Añadir cuadrado**, **Añadir círculo**, **Añadir estrella**, **Añadir hexágono** o **Añadir botón** (exclusivo de muerte).
5. Haz clic en una capa del **Lienzo** para seleccionarla, arrástrala para moverla y usa los controles del lienzo o del **Inspector** para rotar, escalar, cambiar colores, opacidad o tipografía.
6. Gestiona el orden y las copias con **Duplicar capa** (`Ctrl+D`), **Eliminar selección** (`Supr`) y **Repetir capa…**.
7. Selecciona una capa y abre **Explorar efectos…** para aplicar animaciones predefinidas de entrada, ambiente o salida.
8. Usa **Reproducir animación**, **Pausar animación** y **Previsualizar** para revisar el resultado a pantalla completa.

## 4. Timeline

El **Timeline** controla cuándo aparece cada capa, cómo cambia a lo largo del tiempo y con qué ritmo se mueve.

1. Abre la ventana **Timeline** en el **Studio avanzado** para ver todas las pistas organizadas en las fases **Entrada**, **Ambiente** y **Salida**.
2. Mueve el cabezal de tiempo al instante deseado y activa **Auto-Key** o añade keyframes desde las propiedades de la capa para animar posición, escala, rotación, color u opacidad.
3. Cambia entre **Dope Sheet** (vista de barras y keyframes) y **Graph Editor** (curvas de aceleración) para pulir el ritmo del movimiento.
4. Crea marcadores de tiempo en los momentos clave y renómbralos (por ejemplo, para sincronizar varias pistas al mismo golpe visual).
5. Selecciona una o varias pistas y usa las herramientas de tiempo para estirar o comprimir su duración (entre 0,25× y 4×) o desplazarlas en bloque sin romper su relación interna.
6. Define la ventana de visibilidad de cada capa con los campos «Aparece en» y «Desaparece en»: la capa permanecerá oculta antes del inicio y después del final indicados.
7. Comprueba que ninguna pista desplazada o estirada sobrepase la duración total de la composición.

## 5. Componentes y precomposiciones

Los componentes y precomposiciones te permiten crear bloques reutilizables con sus propias capas y animaciones.

1. Cuando necesites reutilizar un bloque formado por varias capas (por ejemplo, una tarjeta de marcador o un marco animado), selecciona todas esas capas en el **Studio avanzado**.
2. Convierte la selección en un componente reutilizable (precomposición) y dale un nombre claro; sus pistas de animación se conservarán dentro del bloque.
3. Los colores detectados en las capas originales se exponen automáticamente como parámetros personalizables (**Color 1**, **Color 2**, etc.).
4. Inserta tantas instancias del componente como necesites y cambia sus parámetros en cada copia sin alterar el diseño maestro.
5. Si editas el componente maestro, los cambios se propagan a todas sus instancias automáticamente.
6. Cuando una copia necesite un cambio estructural único, desvincúlala para convertirla de nuevo en capas independientes editables.
7. Recuerda mantener una jerarquía sencilla: puedes crear hasta 8 precomposiciones, con un máximo de 16 capas cada una y 3 niveles de anidación.

## 6. Spatial Motion

Spatial Motion integra objetos y composiciones 3D ligeras dentro de tus pantallas, sincronizadas con el mismo reloj que las capas 2D.

1. En el **Studio avanzado**, añade una capa **Objeto 3D** o ejecuta el comando **Crear o editar geometría 3D…** para activar la escena espacial.
2. Elige una primitiva 3D (cubo, esfera, toroide, cilindro, cono, icosaedro, octaedro, dodecaedro, cápsula, plano, anillo o nudo toroidal) y ajusta sus dimensiones, posición, rotación y material (titanio, cerámica, cian, ámbar o color personalizado con metalicidad, rugosidad y emisión).
3. Abre los ajustes de distribución (Geometry Lab) para multiplicar hasta 64 instancias por capa en anillo, hélice, línea, rejilla, espiral, esfera, dispersión o trayectoria curva, con paletas de color y variación aleatoria reproducible.
4. Si prefieres un objeto propio, selecciona un modelo **GLB** de tu biblioteca (máximo 20 MB y 1 instancia por capa), ajusta su altura y elige uno de sus clips de animación sincronizados al reloj.
5. Para dar volumen a un logotipo o icono, extruye una capa vectorial con formas rellenas indicando profundidad, bisel y tamaño (los trazos sin relleno se quedan en 2D).
6. Configura la cámara 3D (posición, objetivo y campo de visión entre 20° y 90°) y la iluminación de la escena (ambiente, principal y de relleno), que también puedes animar en el **Timeline**.
7. Si quieres que el 3D aparezca entre dos capas 2D en lugar de al fondo, indica sobre qué capa 2D debe dibujarse.

## 7. Cámaras en Emote Studio

1. En **Configuración de Partida**, abre la pestaña **Emotes ✨** y selecciona o crea un emote.
2. En el panel derecho, despliega la tarjeta **Cámara cinematográfica** y coloca el cabezal de tiempo donde quieras empezar la toma.
3. Mueve la cámara libre con el ratón o usa los accesos de **Encuadrar:** (**Cuerpo**, **Medio**, **Primer plano**).
4. Pulsa **Añadir cámara: capturar esta toma** (y **Capturar toma aquí** en otros instantes para crear cortes o travellings).
5. Activa **Ver por la cámara** para previsualizar el recorrido; haz clic en **Toma 1** (o la toma deseada) para ajustar **Zoom (FOV)** y el tipo de transición.
6. Elige si la cámara **Sigue al personaje** o queda **Fija**, añade rotación continua con **Órbita** o elimina todas las tomas con **Quitar la cámara**.
7. Despliega **Presentación** (solo afecta a la vista del Studio y sus capturas o vídeos): elige **Luz** (**Sin cambio**, **Estudio**, **Neón**, **Atardecer**, **Drama**, **Héroe**) y su **Intensidad**.
8. En **Fondo**, selecciona **Ninguno**, **Color** o **Degradado** y define **Color 1** (y **Color 2** en degradado).

## 8. Biblioteca

La biblioteca guarda tus pantallas en tu cuenta para reutilizarlas en otros mapas o compartirlas con la comunidad.

1. Para reutilizar pantallas de **Carga**, **Entrada** o **Salida** entre mapas, edita **Nombre del preset** y **Descripción** en el editor de pantallas y confirma el tipo (**Pantalla de carga** o **Transición**).
2. Pulsa **Guardar preset** (o **Guardar nueva versión** si ya existía) para guardarlo en tu biblioteca; si quieres aplicarlo al mapa en un solo paso, pulsa **Guardar y aplicar**.
3. Abre **Galería** en cualquier momento para elegir entre tus presets guardados, las plantillas oficiales o los presets públicos de la comunidad y pulsa **Usar en el mapa**.
4. Para reutilizar una pantalla de **Muerte**, usa la opción «Guardar en la biblioteca» del editor de muerte: tu diseño aparecerá al pulsar **Cambiar** junto a las plantillas integradas.
5. Controla quién puede ver tu creación con la casilla **Preset público (visible para otros creadores)**: desmarcada permanece privada solo para tu cuenta.
6. Antes de publicar un preset, comprueba que todas las imágenes, sonidos y modelos GLB que utiliza también sean públicos.

## 9. Exportación

Puedes exportar cualquier composición como imagen fija, vídeo o secuencia de fotogramas para usarla en miniaturas, tráilers o edición externa.

1. En el **Studio avanzado**, abre el menú **⋯** de la barra superior: **Exportar secuencia PNG…**, **Exportar vídeo WebM…** o **Exportar Motion JSON**.
2. **Exportar vídeo WebM…** graba la composición completa (con su audio); **Exportar secuencia PNG…** descarga un ZIP con todos los fotogramas numerados; **Exportar Motion JSON** guarda la composición editable.
3. Elige **Resolución** (1280 × 720, 1920 × 1080, 1080 × 1080 o 1080 × 1920), **Fotogramas por segundo** (24, 30 o 60) y **Calidad** (Borrador, Estándar o Alta).
4. Inicia la exportación y espera a que se descargue el archivo automáticamente en tu navegador.
5. Ten en cuenta que la secuencia PNG admite hasta **600 fotogramas** y **400 MB** en memoria; si la animación es larga, reduce la resolución o los fps.
6. Si necesitas detener el proceso, pulsa **Cancelar** en el diálogo de exportación: se detiene sin afectar a tu composición.

## 10. Límites

Viper Motion aplica límites automáticos para que todas las pantallas carguen rápido, se reproduzcan con fluidez en cualquier equipo y sean seguras (sin código externo ni descargas arbitrarias).

1. **Duración y tamaño**: hasta 30 segundos (`30000` ms), 48 KB de datos y 8 KB de estilos.
2. **Capas y pistas**: hasta 48 capas declaradas (32 visibles a la vez), 96 pistas (64 activas a la vez) y 12 keyframes por propiedad.
3. **Textos y vectores**: hasta 500 caracteres por texto, 160 segmentos animados por capa (400 en total) y 48 formas por capa vectorial (96 en total).
4. **Partículas y 3D**: hasta 300 partículas por capa (600 en total), 64 instancias 3D por capa (256 en total), 4 modelos GLB (20 MB cada uno) y 60 000 triángulos por extrusión.
5. **Precomposiciones**: hasta 8 por composición, 16 capas cada una y 3 niveles de anidación.

Ejemplo mínimo de los límites de tiempo y una capa básica:

```json
{ "durationMs": 3000, "layers": [{ "id": "titulo", "type": "title", "content": "LISTO" }] }
```

## 11. Solución de problemas

Si algo no se ve o no se guarda como esperabas, revisa estos cuatro casos habituales antes de rehacer tu diseño:

1. **La escena 3D no se ve**: por defecto la escena 3D se dibuja detrás de todas las capas 2D.
   - Si un fondo o panel opaco la cubre, revisa el aviso en **Validación** y configura la capa de referencia en `spatialScene.above` (o haz transparente el fondo) para situar el 3D por encima de esa capa.
2. **El guardado es rechazado**: el editor valida la composición antes de guardarla en la plataforma.
   - Abre la ventana **Validación** para ver qué regla o límite se superó (duración, capas, tamaño o referencias inválidas), corrígelo y vuelve a pulsar **Guardar y aplicar**. Si el mapa aún no está guardado en la plataforma, ábrelo primero desde tu biblioteca.
3. **Un texto no aparece fuera de la pantalla de muerte**: en **Carga**, **Entrada**, **Salida** y **HUD** se omiten los elementos exclusivos de muerte (botones de acción, contador de reaparición o datos de eliminación) y el texto escrito dentro de paneles o figuras no se pinta.
   - Usa capas de título, subtítulo, texto o insignia y variables válidas para esa pantalla (como `{map_name}` o `{mode}`).
4. **Recursos privados en presets públicos**: un preset público no puede depender de archivos privados de tu cuenta.
   - Si activas **Preset público (visible para otros creadores)** pero usas imágenes, audios o modelos GLB privados, otros creadores no podrán cargarlos o se rechazará la publicación; haz públicos esos recursos o cámbialos por recursos públicos antes de guardar.

## Etiquetas no confirmadas

Las siguientes etiquetas de interfaz se describieron de forma genérica porque no se verificó su texto literal exacto en los archivos consultados:

- Botón de entrada a **Configuración de Partida** desde el menú principal del editor de mapas.
- Controles específicos de mover, rotar y escalar dentro del panel **Inspector** del **Studio avanzado**.
- Botones de añadir/renombrar marcadores en la regla del **Timeline** (los rótulos «Aparece en» / «Desaparece en» con su botón «Aquí», y «Estirar tiempo…» / «Desplazar…» sí están confirmados).
- Botones de crear componente/precomposición, insertar instancia y desvincular instancia en el **Studio avanzado**.
- Controles y pestañas internas del panel de **Spatial Motion** (primitivas, Geometry Lab, selección de modelo GLB, extrusión vectorial, luz y cámara).
