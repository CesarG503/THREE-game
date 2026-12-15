# Experience-Driven Development · Viper Motion

## Principios

- Sencillo por defecto. Profundamente personalizable por elección.
- One Canvas. One Timeline. One Runtime.
- Evaluar tareas hechas mediante controles visibles antes de proponer herramientas nuevas.
- Distinguir pruebas automatizadas de pruebas con personas; aún no hay pruebas con usuarios externos.

## Recorridos fundamentales

1. Aplicar plantilla: abrir configuración, explorar, previsualizar, aplicar y guardar.
2. Personalizar: cambiar texto, paleta, velocidad e intensidad; previsualizar y guardar.
3. Crear: añadir elementos, animar, ajustar curvas, previsualizar y guardar.
4. Jugar: morir, ver entrada/ambiente/salida, reaparecer con cámara, HUD y controles normales.

## Ciclo EDD 1 · 13 dic 2026

**Condiciones:** navegador integrado 510 × 540 px, mapa autenticado de prueba `viper-motion-eclipse-demo` (no `swing`), rama `Walter`, frontend 4178, API 8085. Recorrido hecho con controles visibles. No se midió tiempo humano: el recorrido incluyó exploración y diagnóstico, por lo que no sería comparable con una ejecución cronometrada.

**Recorrido inicial:** desde el mapa, `E` → `Config Partida` → `Modos y Muerte` → `Personalizar`. Cuatro acciones para llegar al editor rápido. La galería muestra miniaturas y permite aplicar con un clic, pero contiene muchas plantillas y no ofrece una vista completa separada antes de aplicar. La personalización ofrece textos, paleta, tipografía, fondo, velocidad, intensidad, transporte temporal y acceso al Studio. El mapa se guardó por separado mediante `Guardar / Cargar` → `Guardar en Plataforma`.

**Fricción P1, calidad visual/interacción:** a 510 px el editor rápido mantenía un panel fijo de 360 px y la vista previa quedaba en una tira de aproximadamente 75 px de ancho. No permitía juzgar composición ni ritmo sin entrar en pantalla completa. La prueba visual inicial mostró el problema.

**Decisión y mejora:** conservar los mismos controles y el mismo modelo de composición. Bajo 700 px, apilar la vista previa horizontal arriba, controles desplazables debajo y acciones de guardado visibles al pie. No se añadieron datos ni una ruta de edición nueva.

| Indicador | Antes | Después | Evidencia |
|---|---|---|---|
| Acciones para abrir personalización | 4 | 4 | Recorrido visible desde mapa |
| Vista previa a 510 px | Tira vertical casi ilegible | Lienzo 16:9 de aproximadamente 450 px de ancho | Capturas visuales del navegador integrado |
| Edición rápida | Texto, color, velocidad disponibles | Texto, color, velocidad disponibles | Controles visibles y previsualización actualizada |
| Persistencia autenticada | No medida en este ciclo | Título `PULSO CERO · EDD`, acento `#10b981`, velocidad `1.25` conservados tras `Guardar en Plataforma` (v4) y recarga | Recorrido visible del mapa de prueba |
| Tiempo para aplicar plantilla | No medido | No medido | Pendiente de recorrido cronometrado equivalente |

**Problemas pendientes:** recorrer y medir los Golden Paths A, C y D completos; probar creación cinematográfica «Reconstrucción» y una segunda dirección artística mediante la UI; verificar muerte real, respawn, importación/exportación y curvas por segmento en servidor; medir rendimiento de ambas composiciones. La galería extensa y el guardado separado del mapa requieren evaluación adicional. La mejora de 510 px no sustituye pruebas en laptop y con creadores humanos.

## EDD II · recorrido de descubrimiento · 13 dic 2026

**Condiciones:** mismo mapa QA autenticado y navegador integrado 510 × 540 px. No se modificó ni guardó la composición activa durante la inspección.

**Hallazgo:** la galería contiene 24 tarjetas en una lista desplazable. Las miniaturas ya reproducen movimiento al hover o foco y el registro `ScreenThumbnailRegistry` detiene la vista anterior al comenzar otra. Sin embargo, el encabezado no describía esa interacción y el nombre accesible de la tarjeta decía “Aplicar” aunque enfocar solo previsualiza. La selección sí aplica inmediatamente y cierra la galería; no hay una etapa de inspección amplia que preserve la composición activa.

**Mejora:** se aclaró que hover/foco previsualiza y seleccionar aplica, tanto en la guía visible como en el nombre accesible de cada tarjeta. La selección y el runtime no cambiaron. Verificado manualmente en navegador: el foco de teclado y hover ejecutan previsualización; cerrar deja la selección “Eclipse — Pulso Cero” intacta.

**Pendiente P1:** vista de inspección amplia e independiente antes de aplicar, organización de las 24 opciones por descubrimiento y prueba con personas. No se cronometró el recorrido ni se afirmó una evaluación humana.

**Siguiente desafío:** completar la personalización rápida y el salto al Studio; después crear y probar una composición cinematográfica con la UI. Las limitaciones existentes de autoría de cámara, iluminación global y manipulación espacial deben guiarse por este recorrido, no exponerse como paneles sin una tarea concreta.
