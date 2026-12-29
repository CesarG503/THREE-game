# Sistema visual intercambiable del servicio

> [Guía de relevo para agentes](UI_COMPONENT_ENGINE_PLAN_HANDOFF.md) · Responsabilidades, ejemplos, migración por fases y pruebas de intercambio.

El [plan de arquitectura](UI_COMPONENT_ENGINE_PLAN.md) define las fases vigentes. El [historial de unificación Toon](VP_DESIGN_SYSTEM_PLAN_HISTORY.md) conserva el inventario anterior y las fases A–C originales.

## Estado actual (2026-12-29): Migración completada

La migración de las UIs actuales del proyecto está **completada** hasta que nuevas UIs necesiten unificarse. Ya existen tokens comunes, estilos de formularios, botones, pestañas, badges compactos, tarjetas, radios, barra de actividad y filas de árbol (`system/dock.ts`), iconos Solar y controles de HUD. Están migrados autenticación, lobby (acotado bajo `.vp-shell`), configuración de jugador y partida, biblioteca de construcción, edición de armas y jetpack, Lógica interactiva, Guardar / Cargar, Entorno, editor HUD (`hudEditorCss.ts`), acrobacias, Emotes (`emoteWheelCss.ts`, `emoteStudioCss.ts`), Viper Motion (`motionStudioCss.ts`), Ajustes `Esc` (`settingsPanelCss.ts`), Explorador `H` (`editorExplorerCss.ts`) y Chat `T` (`chatCss.ts`). Cualquier nuevo componente o pantalla debe construirse directamente sobre este sistema; estilos locales residuales como `ObjectInspector.ts`, `UIPositionSelector.ts` y `environmentMenu.css` quedan solo como mantenimiento opcional al intervenirlos.

## Botones con tinte

Para distinguir acciones relacionadas por color, usa `createVpButton` de `@viper/ui-components` con `variant: "tinted"`. En Vanilla el botón hereda `--vp-item-accent` del grupo y, si falta, usa `--vp-accent`. El parámetro `accent` permite personalizar una acción concreta. La distribución y el ancho pertenecen al menú.

```ts
createVpButton({ label: "Descargar JSON", icon: "download", variant: "tinted" })
createVpButton({ label: "Tiempo", icon: "clock", variant: "tinted", accent: "var(--vp-indigo)", size: "sm" })
```

Usa `ghost` para acciones discretas sin tinte y `danger` para acciones destructivas.

## Dos ámbitos visuales

| Ámbito | Selección | Superficie |
| --- | --- | --- |
| Servicio | Administrador, con Vanilla como valor inicial | Documento, login, lobby, Studio, editores, menús y valores heredados por el HUD |
| Experiencia | Creador mediante UiPack | HUDStage y área de vista previa del editor |

En el documento usar `data-vp-system-theme`. Mantener `data-ui-theme` y `data-ui-themes` en los contenedores HUD. Los tokens del servicio se heredan por CSS. Un pack puede sobrescribirlos localmente. Evitar copiar la paleta Vanilla a cada instancia porque bloquearía la herencia. Mantener el ID de respaldo HUD `vanilla` para mapas existentes.

## Contrato y aplicación

- El registro global acepta módulos del servicio con `schemaVersion: 1`, `id`, `name`, `version`, `tokens`, `styles` y un padre opcional `extends`. Las capas se resuelven desde la raíz hasta el hijo. Los estilos son CSS de confianza. Validar el contrato antes de publicar o activar.
- Mantener los nombres CSS `--vp-*`. Priorizar tokens semánticos como `--vp-text`, `--vp-success` y `--vp-danger`. Los colores primitivos quedan disponibles para acentos explícitos. Introducir tokens por componente cuando exista variación real entre temas.
- Reservar en la lógica los tamaños funcionales, el layout, la interacción y los datos. Mantener en el tema las superficies, bordes, sombras, tipografía y movimiento. Preservar los colores elegidos por el usuario para materiales, niebla, luces y contenido del mapa.
- Usar las clases públicas `.vp-*` y las fábricas de [componentes](CREATING_UI_COMPONENTS.md). Evitar paletas locales, concatenar alpha a variables CSS y duplicar controles. Para texto recibido usar textContent.
- Las fuentes, colecciones de iconos y representaciones HUD alternativas son extensiones futuras. El catálogo Solar actual incluye 90 alias y tres estilos (`270` iconos offline). Usar los alias semánticos y regenerar el subconjunto con `node scripts/sync-solar-icons.mjs`.
- El tema activo se aplica sin remontar la aplicación. Una activación inválida conserva el tema previo. Al revertir, eliminar las propiedades exclusivas del tema anterior. No modificar roles, ajustes del navegador ni propiedad de mapas.

## Ejemplo de desarrollo

El siguiente tema es una prueba local en un módulo de confianza. La aplicación ya instala Vanilla antes de crear pantallas.

```ts
import { systemThemes } from "@viper/ui-engine/core";

systemThemes.register({
  schemaVersion: 1,
  id: "prueba",
  name: "Prueba local",
  version: "1.0.0",
  extends: "vanilla",
  tokens: { "--vp-accent": "#75c6b5" },
  styles: ".vp-btn { border-radius: 6px; }",
});
systemThemes.activate("prueba");
// Para revertir
systemThemes.activate("vanilla");
```

Registrar una vez por ID, primero el padre. El gestor combina los tokens, añade el CSS hijo tras el del padre y reemplaza el contenido de `#vp-system-styles`. Para un tema raíz se comprueban cinco tokens mínimos de arranque (`--vp-bg`, `--vp-text`, `--vp-panel`, `--vp-accent`, `--vp-font`). La cobertura visual completa sigue requiriendo pruebas. La validación de este contrato no sustituye la sanitización de un UiPack.

## Prueba de aceptación

El segundo tema deberá alterar controles, HUD base, iconos y tipografía sin modificar código de menús ni de gameplay. Verificar escritorio y móvil, contraste, navegación por teclado, estados deshabilitados, foco, selectores y números compactos. Cambiar con formularios abiertos y conservar textos, scroll, pestañas y posiciones. Comprobar un mapa con UiPack parcial y otro sin personalización. Solo el administrador podrá publicar el cambio del servicio cuando exista la API correspondiente.
