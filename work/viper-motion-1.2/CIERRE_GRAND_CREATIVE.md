# Grand Creative Evolution · tablero de cierre

Rama de trabajo: `Walter`. Sin publicación remota. Este tablero distingue código terminado de pruebas realizadas en el juego.

| Entrega | Estado | Evidencia / siguiente condición de cierre |
|---|---|---|
| A · sistema temporal | En curso | Copia/pegado de valor y curva entre propiedades, Value Graph seleccionable y cambio proporcional de duración implementados. En mapa autenticado `cmxmrywgg001resvku5a8mnig`, tiempos `[0,534,1800]`, valores `[0,0.8,0.7]`, curvas, 2 pistas, fases, referencias y duraciones permanecieron idénticos tras guardar y recargar. Muerte, CTA y respawn correctos. Falta ampliar Auto-Key en el lienzo, revisión de operaciones temporales entre propiedades y prueba de carga creativa prolongada. |
| B · manipulación espacial | Núcleo funcional verificado | Dos mallas seleccionables mediante clic real; desplazamiento X/Y, rotación Y y escala uniforme desde controles visibles en el lienzo; encuadre proyectado, Inspector, historial y Auto-Key en 800/1000/1200 ms. Cantidad y distribución de instancias actualizan solo la malla afectada; el renderer se conserva y los recursos se liberan. Mapa autenticado `cmxnehakq000cw4vkxqo16kxp`: datos espaciales idénticos tras guardar/recargar, muerte con WebGL y respawn. Pendientes: pivotes y movimientos colectivos, integrados con C. |
| C · cámara, luz y materiales | Pendiente | Diseñar con las capacidades existentes, integrar controles y comprobar runtime. |
| D · composiciones | Pendiente | Dos composiciones originales, JSON, reproducción y evidencias. |
| E · experiencia y WebMCP | Pendiente | Recorrido de principiante y experto; verificar operaciones de agente. |
| F · runtime y cierre | Pendiente | Muertes consecutivas, respawn, entorno, rendimiento, seguridad, capturas y videos. |

Referencias previas: `ESTADO_GRAN_EVOLUCION_2026-12-13.md`, `qa-studio-persistence-results.json`, `timed-persistence-qa.json`. Ninguna entrega se marca cerrada sin su evidencia de interfaz, persistencia y reproducción.

## Evidencia de la entrega temporal

- `qa-temporal-auth-results.json`: PostgreSQL, edición desde Studio, recarga y muerte en juego; MinIO no intervino porque el mapa no contiene assets.
- `qa-temporal-auth-studio.png` y `qa-temporal-auth-death.png`: capturas del mapa QA.
- `qa-value-graph.png`: gráfico de valores y selección de fotogramas en Studio.
- `tests/e2e/motionTemporalAuthoring.spec.ts`: copia/pegado entre propiedades, colisión sin sobrescritura, undo/redo, Value Graph, retiming y recarga. Edge 1/1.
- `npm run build`: correcto. La revisión de tipos del cliente aún informa errores previos de cámara, personaje y otros módulos; ningún diagnóstico corresponde a los archivos temporales modificados.

## Evidencia espacial

- `qa-spatial-auth-results.json`, `qa-spatial-auth-studio.png`, `qa-spatial-auth-death.png`: guardado autenticado, recarga, muerte y respawn con dos objetos y Auto-Key espacial. MinIO no intervino porque la composición no utilizó assets.
- `qa-spatial-direct-selection.png`: captura del control espacial tras la prueba de interfaz.
- `tests/e2e/spatialCanvasSelection.spec.ts`: selección de ambas mallas, posición, rotación, escala, Inspector, undo/redo, Auto-Key, encuadre, actualización localizada y liberación de recursos. Edge 1/1.
- El primer intento de guardado devolvió 400 por pérdida de metadatos espaciales en `syncMotionLayersFromElements`. Tras la corrección, el mismo recorrido pasó. Los mapas QA fallidos se conservaron.
