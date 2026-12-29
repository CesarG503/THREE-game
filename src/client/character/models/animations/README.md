# Procedural · Combate

En el editor de roles, elige **Procedural · Combate** en **Estilo de Animación** para usar la locomoción con las manos libres. Para conservar otro estilo y cambiar al sacar la espada, deja marcada **Usar combate procedural al equipar espadas**. La casilla se activa por defecto y se guarda por rol.

| Acción | Control predeterminado |
| --- | --- |
| Caminar de lado o hacia atrás manteniendo la mirada | A, D o S y mover la cámara |
| Correr con espada | Mayús izquierda. Con dirección lateral o hacia atrás empieza con una voltereta |
| Agacharse | Mantener Mayús derecha |
| Arrastrarse | Mantener Mayús derecha y moverse por el suelo durante más de 0,42 s |
| Apoyar la mano | Caminar contra una pared |
| Recoger las piernas | Saltar con Espacio al acercarse a un obstáculo bajo |

El arrastre reduce la velocidad y conserva la altura de colisión. Al saltar, el personaje recoge las piernas si detecta un obstáculo bajo. La altura que puede superar sigue dependiendo del salto del rol.

## Probar con Mario
En **Esc → Personaje → Tipo de Modelo**, elige **Mario · GLB**. El archivo `/assets/mario_obj.glb` es una malla estática. `MarioRig` la articula al cargarla usando las dimensiones y materiales de ese archivo. El personaje usa la locomoción procedural incluso sin espada. Al cambiar de personaje se recupera el estilo del rol.

Mantén Espacio y desplázate en cualquier dirección. Cada impulso alterna la pierna que se recoge y combina tres tipos de salto con las dos piernas. La dirección ajusta el balanceo en el aire. La fuerza del salto sigue dependiendo del rol. La sala transmite el modelo y el índice de salto junto con la posición.

## Cómo ampliar las animaciones

- Cada personaje tiene su propio `AvatarMotion`. `ActionMotion.sample` compone el paso, la postura, los contactos y la acción de espada en el mismo fotograma. Usa el desplazamiento local real para avanzar el paso y el tiempo de la habilidad para animar los ataques.
- El personaje cúbico, el poligonal y los GLB humanoides comparten esa pose. Para un GLB nuevo, comprueba la correspondencia de huesos en `GLBEmoteRig` y el anclaje de la mano derecha. Los modelos sin un esqueleto reconocible siguen usando sus clips.
- Los clientes intercambian la selección del rol, el contacto y las acciones de combate. Cada cliente calcula los ángulos de sus personajes. Para añadir un contacto, amplía `Contact`, su detección en `CharacterController` y la mezcla en `ActionMotion`.
- El arma en primera persona, el apuntado de armas de fuego, RIFT y el vuelo tienen sus propias poses.

Pruebas de movimiento en `tests/proceduralMotion.test.mjs` y escenarios de editor y multijugador en `tests/e2e/editor.spec.ts` con el filtro `Procedural combat`.

Referencias de diseño consultadas para la implementación propia en Three.js

- [three-procedural-locomotion](https://github.com/PabloMesquida/three-procedural-locomotion)
- [procedural-3d-characters](https://github.com/giaBaoJS/procedural-3d-characters)
- [anima](https://github.com/pariharshyamu/anima)
