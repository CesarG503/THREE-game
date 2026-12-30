# Estándar de habilidades de espada

## Qué se define una vez

1. **Identidad y entrada.** Registra un identificador estable en `SKILLS` en [sword.ts](../../../server/shared/sword.ts). Define su tecla sugerida, activación por pulsación o por mantener y soltar, compatibilidad con rueda, ritmo y bloqueo de otros combos. La ranura asigna el control. La habilidad consume la acción que recibe de [BladeCombat](BladeCombat.ts), sin escuchar otra tecla por separado.
2. **Parámetros.** Define unidades, mínimo, máximo, paso y valor inicial en el módulo compartido. Para controles numéricos de técnicas usa [artFields](../../../server/shared/bladeArts.ts). Para el perfil de impacto usa [vortexControls y vortexOptions](../../../server/shared/vortex.ts). Normaliza los valores al cargar, copiar y recibir una espada. Cada habilidad tiene su propia copia, incluidos clima y escombros. Una opción que añade daño a una espada guardada empieza desactivada.
3. **Fases.** Especifica cuándo empieza la recarga y qué cancela cada fase. Deriva el progreso, los contactos y el final de marcas de tiempo de la sala en milisegundos. El servidor valida la activación y el destino. Para un golpe ligado al movimiento, toma la última posición válida del personaje. La mira sirve para orientar al jugador.
4. **Presentación.** Define el icono, color y ayuda en [BladeHUD](BladeHUD.ts). Reutiliza el icono y la tecla de la ranura en el editor. Añade un ejemplo jugable y las unidades en [Técnicas](Tecnicas.md).

## Cómo elegir el menú

[SkillSlots](../ui/SkillSlots.ts) gestiona selección, asignación, ritmo y combos. La habilidad proporciona sus propios ajustes debajo. Usa [SkillPanel](../ui/SkillPanel.ts) para crear pestañas, controles, casillas y restablecimiento por sección. Monta solo el contenido de la pestaña activa. Desactivar una función conserva sus valores. El restablecimiento de una pestaña respeta las demás y las otras habilidades.

| Tipo de habilidad | Componente que se reutiliza |
|---|---|
| Corte, salto o combo sin cráter | `artSettings` con grupos de claves de `artFields` |
| Impacto, explosión o cráter | `impactSettings` con un perfil propio de la habilidad |
| Trayectoria de Hellfire | `Recorrido` antes del perfil de impacto. La zanja usa los controles de Terreno y el remate es opcional |
| Carga aérea del Vórtice | `flightKey` activa Vuelo y adapta la carga al botón elegido |
| Grieta lineal de RIFT | `riftPanel` con la configuración de la espada |
| Marca o cinemática | Controles propios de duración, alcance o empuje. Si hay una explosión configurable, añade el perfil común |

Ejemplo para una habilidad con un destino fijo y un perfil ya normalizado en la espada.

```ts
tune.append(impactSettings({
  title: 'Impacto',
  options: perfil.options,
  hints: { Estallido: 'La pausa empieza al tocar el suelo.' },
}))
```

En [VortexSettings](../ui/VortexSettings.ts) se mantiene el orden **Gravedad · Terreno · Estallido · Fuego · Aspecto · Clima**. Los controles propios de vuelo, recorrido o selección de objetivo van primero. Reutiliza `rockPanel` e `impactPanel` para escombros y clima. Cuando un ajuste dependa de otro, muestra cómo activarlo. Si una técnica necesita una nueva sección, amplía el componente compartido y añade una prueba para las técnicas anteriores.

## Contrato de ejecución

- El servidor registra una vez cada combinación de ataque, víctima y fase. Una onda posterior y un pulso de fuego tienen identificadores o índices distintos. Un empuje sin daño mantiene el impulso y deja intacto el historial de bajas.
- En red, el cliente dibuja los efectos y aplica los impactos confirmados. La simulación local utiliza las mismas funciones de trayectoria y geometría. Al reanudar o entrar tarde se reconstruye el momento actual desde la sala. Los destellos, golpes y ondas vencidos se omiten.
- Los cambios de cámara, HUD y animación pertenecen a la escena activa. Libéralos al terminar, cancelar, morir de nuevo, cambiar de mapa o salir. Conserva la configuración del rol.
- Si el destino ya se conoce, prepara los materiales y la geometría por lotes. Una predicción permanece fuera de la escena y del mundo físico. Contrasta los datos con el corte confirmado antes de usarla y descártala si el terreno o los objetos cambiaron. El presupuesto de escombros es por ataque, incluso si hay varias fases.

## Pruebas antes de integrar

En [blade.test.mjs](../../../tests/blade.test.mjs) cubre valores antiguos, límites, copia, entrada, recarga, cancelación y daño único. En [editor.spec.ts](../../../tests/e2e/editor.spec.ts) prueba el menú real, equipa la espada y comprueba el efecto con la sala. Para una cinemática añade un testigo y una pestaña suspendida. Para destrucción verifica con [rift.test.mjs](../../../tests/rift.test.mjs) que la preparación no altere colisiones y que el corte final coincida. Compara los mayores tiempos por fotograma al activar, mover, lanzar y resolver el impacto en el mismo mapa.
