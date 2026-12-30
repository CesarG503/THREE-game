# Arquitectura de la UI intercambiable

> [Guía de relevo para agentes](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md) · Responsabilidades, ejemplos, migración por fases y pruebas de intercambio.

Este plan sustituye al [primer ciclo del motor HUD](UI_COMPONENT_ENGINE_PLAN_HISTORY.md). El [plan visual](VP_DESIGN_SYSTEM_PLAN.md) recoge la migración de pantallas. Consulta también la [guía de desarrollo](CREATING_UI_COMPONENTS.md) y las [reglas de UiPack](UI_PACK_SECURITY.md).

## Decisión y dependencias

El administrador del servicio controla la identidad visual de la instalación. Los creadores conservan sus temas de HUD por experiencia. El cliente compone ambos ámbitos.

| Paquete | Responsabilidad | Límites |
| --- | --- | --- |
| `@viper/ui-engine/core` | Contratos, ciclo de vida, registro, layout, runtime, resolución, compilación de UiPacks y gestión de temas globales | Sin dependencias del cliente ni del tema concreto |
| `@viper/ui-components` | Controles, eventos, accesibilidad, editor HUD y selector de posición | Usa las primitivas del núcleo y clases públicas |
| `@viper/ui-hud` | 18 definiciones, estados, esquemas, previsualizaciones, cálculos y eventos | Sin importaciones de gameplay o servidor |
| `@viper/ui-theme-vanilla` | Valores Toon, estilos del sistema y HUD, registro del tema predeterminado | Conserva la exportación de widgets por compatibilidad |
| Cliente y servidor | Composición, datos de partida, permisos, almacenamiento y publicación | El cliente traduce estados mediante GameHUD y GameHUDBridge |

La entrada histórica `@viper/ui-engine` mantiene reexportaciones durante la transición. Los paquetes internos usan `/core` para evitar ciclos. La aplicación instala el tema predeterminado una vez. Los temas de sistema se registran desde módulos de confianza. La resolución de un UiPack nunca activa un tema del servicio.

## Migración por etapas

> **Estado actual (2026-12-29): Migración de UI actual completada.** Las pantallas y superficies activas del servicio, editores, menús (`Esc`, `H`), chat (`T`), Emotes, Viper Motion y la barra rápida/hotbar ya están unificadas sobre `--vp-*` Vanilla Toon. Los puntos abiertos abajo (**D.2**, **F**–**J**) corresponden a extensiones futuras (nuevas UIs por venir, segundo tema completo, proveedores intercambiables de iconos y publicación administrativa), no a deuda bloqueante de la migración actual.

**Arranque del servicio (2026-12-30).** Vite y `src/client/themeBootstrap.ts` comparten `SERVICE_THEME`, actualmente Vanilla. El HTML inicial y el cliente usan la misma selección sin consultar ni escribir `localStorage`. Ambos temas se distribuyen y registran en el cliente. La selección se fija al compilar y la publicación desde servidor sigue pendiente en I. Consulta el [flujo de arranque, límites y pruebas manuales](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md#arranque-del-tema-del-servicio).

Las rutas de TypeScript se comparten en `tsconfig.ui-paths.json`. Los paquetes se consumen desde el código fuente del repositorio.

En la prueba aislada de navegador se registró un tema derivado temporal. Cambió el acento del sistema y del HUD base y el radio de un botón. El HUD personalizado conservó su propio acento. Al volver a Vanilla se mantuvieron el foco, el texto del input, la instancia de vista previa y una sola hoja global. La prueba temporal cubre la mecánica de activación. Minimal ya está integrado. Su validación visual y de intercambio en vivo queda en H.

- [x] **A. Contratos**. Distinguir SystemTheme y UIThemePack, versionar el esquema y conservar los IDs persistidos.
- [x] **B. Gestor**. Registrar, heredar, validar y sustituir tokens y CSS sin reconstruir el DOM. Rechazar duplicados, ciclos y padres ausentes sin perder el tema vigente.
- [x] **C. Componentes**. Extraer fábricas, editor y selector. Mantener las rutas públicas anteriores y verificar TypeScript, Vite y pruebas.
- [x] **D.1. Identidad visual**. Valores en `ui-theme-vanilla/src/tokens.ts` y hoja de sistema en `styles/systemCss.ts`.
- [x] **D.1.1. Biblioteca y equipamiento**. Vanilla reúne los estilos de biblioteca, grupos de configuración, armas, jetpack y editor avanzado en `src/styles/`. Los antiguos inyectores del cliente delegan en el tema activo. Los formularios usan `applyVpConfigGroup` y `syncVpRange` de `ui-components`.
- [x] **D.1.2. Lógica interactiva**. El árbol de objetos y el inspector de escena comparten los formularios del sistema. Vanilla define su presentación en `styles/logicCss.ts`. La selección y el renombrado permanecen en `ConstructionMenu` y las propiedades en `LogicSystem` y los editores especializados.
- [x] **D.1.3. Guardar / Cargar**. `MapSaveLoad.ts` agrupa la gestión de archivos, el guardado en plataforma, la colaboración y el visor JSON. Los filtros afectan solo a la vista previa. Vanilla define los estilos y el resaltado en `styles/mapSaveLoadCss.ts`.
- [x] **D.1.4. Forma del mapa**. `MapShapeEditor.ts` conserva el dibujo y la edición de Suelo, Paredes y Techo. El diálogo, las pestañas y los botones proceden de `@viper/ui-components`. Vanilla reúne la presentación adaptable en `styles/mapShapeCss.ts`. El lienzo lee los tokens del servicio y conserva los colores de los grupos del mapa.
- [x] **D.1.5. Calles y pistas**. `RoadTrackEditor.ts` gestiona el trazado, el perfil y el historial. El diálogo compartido admite controles en `headerActions`. Las nueve pestañas y los paneles de ciudad, peralte, saltos, loops y controles usan los componentes del servicio y `styles/roadEditorCss.ts`. El coordinador de entrada da prioridad al menú de prueba al cerrar con Escape. La prueba de cambio de tema en `tests/e2e/editor.spec.ts` conserva el lienzo, el zoom, la configuración y el índice del historial.
- [x] **D.1.6. Modos y Muerte**. `ExperienceModeEditor.ts` gestiona la selección del modo y las reglas. `ScreenCards.ts` usa los controles y el diálogo del servicio para las tarjetas y la galería. Vanilla define su aspecto en `styles/experienceModesCss.ts`. Las miniaturas y animaciones mantienen sus propios renderizadores. La prueba de cambio de tema conserva el nombre y el tiempo de reaparición.
- [x] **D.1.7. Personalización rápida y Editor de pantallas**. `MotionQuickEditor.ts`, `ScreenPresetEditor.ts` y `ScreenBasicPanel.ts` conservan el borrador y los callbacks. Usan los controles del servicio e iconos Solar. Vanilla compone `quickEditorCss.ts`, `screenEditorCss.ts` y `screenBasicCss.ts`. Los colores de las muestras, las miniaturas y el escalado del escenario son datos dinámicos. La reproducción, las pistas y las curvas quedan fuera de la migración. La prueba en `editor.spec.ts` verifica el foco y el texto al cambiar de tema.
- [x] **D.1.8. Emotes y Viper Motion**. Vanilla compone `emoteWheelCss.ts`, `emoteStudioCss.ts` y `motionStudioCss.ts`. Los editores conservan los datos del creador, el lienzo y la reproducción. Se comparten las acciones, los campos del inspector, la barra temporal, los estados de selección y los paneles de código (`StudioWindowsMenu`, `StudioAgentPanel`, `MotionValueGraph`, `StudioCommandPalette`, `StudioGraphEditor`, `StudioBackgroundManager`). Se eliminaron `rgba()`/hex cromáticos y reglas duplicadas de `.es-side`/`.es-tab`; la confirmación de `EmoteStudio` usa `.vp-modal` y `role="alertdialog"`. Los iconos de emotes del mapa, gradientes de muestras y símbolos técnicos de curvas se conservan.
- [x] **D.1.9. Ajustes (`Esc`), Explorador (`H`), Chat, `hudEditorCss` y limpieza de fugas** *(cierre de migración de UI actual)*.
  - `HUD_EDITOR_CSS` se movió de `packages/ui-components/src/editor/` a `packages/ui-theme-vanilla/src/styles/hudEditorCss.ts` y se registró en `system.ts`.
  - `#settings-panel` (`Esc`) usa `styles/settingsPanelCss.ts`, `#overlay`, `.vp-modal`, `.vp-tabs`, `.vp-config-group`, `.vp-config-row`, `applyVpConfigGroup`, `applyVpItemAccent`, `createVpIcon`, `syncVpRange` y teclado `ArrowLeft`/`ArrowRight`. Se retiraron 226 líneas legadas de `public/resources/style/main.css` (se deja `#overlay, #settings-panel { display: none; }` contra destello inicial).
  - `EditorExplorer.ts` (`H`) migró a `styles/editorExplorerCss.ts` con primitivas reutilizables en `packages/ui-components/src/system/dock.ts` (`createVpActivityBar`, `createVpTreeRow`), `.vp-resizer-v`, `.vp-dropzone` y `.vp-dock-glass` (conservado en `systemCss.ts` para herencia futura). Usa estilo Toon sólido por defecto con acentos semánticos `--vp-*`, reemplaza emojis por iconos Solar y usa `textContent` en lugar de `innerHTML`.
  - `ChatManager.ts` migró a `styles/chatCss.ts` reutilizando `.vp-input`, `hidden`, `.is-leaving` y `#chat-hint.is-quiet` (que se atenúa tras enviar un mensaje). Se retiraron 104 líneas legadas de `public/resources/style/main.css`.
  - En `systemCss.ts` se corrigió el orden de `.vp-btn--icon` antes de las variantes semánticas y se añadieron `.vp-btn--icon.vp-btn--sm` (`34×34`) y `.vp-btn--icon.vp-btn--xs` (`28×28`) con `padding: 0`.
  - En `src/client/ui/platform/styles.ts` se acotaron `.vp-panel`, `.vp-icon`, `.vp-nav-icon`, `.vp-brand-icon`, `.vp-activity-list`, `.vp-rank-list`, `.vp-activity-item` y `.vp-rank-item` bajo `.vp-shell` para evitar fugas globales hacia Emotes y el Explorador (`H`).
  - En `styles/vanillaThemeCss.ts` se añadió `z-index: 2` a `.vp-hotbar-slot-num` y `.vp-hotbar-slot-count` sobre `.vp-hotbar-slot-icon` / `.vp-hotbar-slot-label` (`position: relative; z-index: 1`).
  - `MotorbikeLogic.ts` (secciones 2–9) y el bloque de dimensiones de `ConstructionMenu.ts` migraron a `styles/vehicleEditorCss.ts` (`.vp-veh-*`, `.vp-input`, `.vp-select`, `.vp-color`, `.vp-check`, `.vp-check-row`, `createVpCallout`, `createVpButton`, iconos Solar sin emojis). Se añadieron los acentos `effects` y `score` en `SectionedItemEditor.ts`.
- [ ] **D.2. Nuevas UIs y estilos locales opcionales** *(mantenimiento futuro)*. Aplicar el sistema `--vp-*` a futuras UIs que se creen y, cuando se intervengan, extraer estilos locales residuales (`ObjectInspector.ts`, `UIPositionSelector.ts`, `environmentMenu.css`, paridad legacy en `public/js/*`). Conservar las propiedades que sean datos del usuario.
- [x] **E. HUD**. Mover definiciones y esquemas al paquete funcional. Comprobar los 18 tipos y la herencia de los temas de mapa.
- [ ] **F. Iconos**. Separar los alias del proveedor y permitir colecciones intercambiables. Mantener Solar offline y estilos fijados explícitamente.
- [ ] **G. Experiencias**. Completar la sustitución de representaciones y estilos del HUD base. Verificar alias anteriores, temas parciales, vista previa y partida con mapas guardados.
- [ ] **H. Segundo tema**. Probar Vanilla → Minimal → Vanilla sin editar pantallas. Incluir tipografía, controles, iconos, HUD, móvil, foco, scroll y selección del editor.
- [ ] **I. Administración**. Publicar, versionar y revertir desde servidor. Probar permisos y arranque de sesión anónima, autenticada y en otro navegador.
- [ ] **J. Adopción**. Continuar Studio, overlays, construcción y pantallas pendientes. Retirar las rutas de compatibilidad cuando no queden consumidores.

## Integración de main en aparicio

Los estilos nuevos de los menús de partida, entorno y plataforma se registran en `VP_SYSTEM_CSS`. Los UiPacks se mantienen dentro de la escena HUD y de su vista previa. El editor de rol usa `HUDConfigEditor` y convierte el número de ranuras mediante `GameHUDBridge`. La barra transmite el identificador de la instancia durante el arrastre para que dos objetos del mismo catálogo conserven sus diferencias. Verifica el ciclo de día, las señales, el cambio de tema con ediciones abiertas y el inventario al entrar en partida. La [guía de relevo](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md) recoge las superficies pendientes de revisión.

## Verificación

Desde la raíz del repositorio

```sh
for pkg in ui-engine ui-components ui-hud ui-theme-vanilla; do
  node node_modules/typescript/bin/tsc -p packages/$pkg --noEmit || exit 1
done
node --test tests/systemThemes.test.mjs tests/vpDesignTokens.test.mjs tests/uiComponentEngine.test.mjs tests/uiPackCompiler.test.mjs tests/uiPackOwnership.test.mjs tests/hudPersistenceWheel.test.mjs
npm run build
```

`npm run build` / `vite build` y el chequeo completo del cliente son pruebas distintas. Última línea base verificada tras D.1.9: 4 paquetes UI con `tsc --noEmit` sin errores, `34/34` pruebas en las 6 suites de `node --test`, y build de Vite en verde (`~390ms`). Diagnóstico preexistente ajeno al estilo en `EditorExplorer.ts`: `Property 'tags' does not exist on type 'PlatformPrefabDto'`. En navegador verificar login, Entorno, panel de roles, Ajustes (`Esc`), Explorador (`H`), Chat (`T`), Emotes, Viper Motion, hotbar y un UiPack con sobrescrituras. Confirmar que cambiar el tema no escribe en los mapas ni cambia la selección de rol.
