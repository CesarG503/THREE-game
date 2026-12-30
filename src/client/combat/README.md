# Defensa astral y fotogramas de impacto

## Configurar una espada

Abre **E → Librería de Objetos → Espada · Defensa astral**. Usa **+** o **−** para tener de una a doce ranuras. Elige una y pulsa **Cambiar** para asignarle una tecla, un botón del ratón o el giro de la rueda. Si otra ranura usa el mismo control, sus asignaciones se intercambian. **−** quita la última ranura. Las espadas ya guardadas conservan su distribución. Arrastra un icono sobre otro para intercambiar sus controles. Puedes dejar ranuras vacías o recuperar **Golpe fuerte** en cualquiera de ellas.

**Permitir otros combos durante la habilidad** habilita el siguiente ataque tras la preparación inicial. Cada habilidad conserva su recarga. Las espadas nuevas traen esta opción activa para **Carrera astral**. Ajusta el daño, la recarga, el empuje de la defensa (0 lo desactiva), la velocidad de la carrera y el radio del vórtice desde cada icono.

**Traer de mi espada** copia los controles, los ajustes, las habilidades y el ritmo de la espada seleccionada en el inventario. **Nueva copia** guarda los ajustes en una casilla libre. También puedes elegir **Equipar** o arrastrar el icono a una casilla. Para usar la espada en Play, cópiala al inventario inicial del rol y guarda el mapa.

| Entrada predeterminada | Acción | Efecto |
|---|---|---|
| Clic izquierdo | Combo de tres cortes | 18, 21 y 32 de daño base. El combo se reinicia tras 930 ms sin atacar. |
| Clic derecho | Defensa astral | Hasta 3 s de guardia. Reduce un 80 % el daño de ataques de jugadores. Al bloquear un golpe cuerpo a cuerpo empuja al atacante. La recarga de 5 s comienza al levantar la espada. |
| Clic izquierdo durante la guardia | Azure Blade Barrage | Termina la defensa y dispara ocho hojas hacia delante. Cada una hace entre 10 y 5 de daño base según la distancia, hasta 19 m. |
| Mayús con W, A, S o D | Carrera astral | Corre automáticamente 2,3 s. A los lados y hacia atrás empieza con una voltereta. Puedes cambiar de dirección al correr. La recarga de 3,2 s empieza al terminar. |
| U al añadirla | [Eco del reloj](./Tecnicas.md#u--eco-del-reloj) | Marca el lugar durante 12 s. Si mueres, un pilar te devuelve a la marca y emite una onda expansiva. |
| Z | Lluvia astral | 68 de daño base en un radio de 5,5 m, centrado 3 m delante del personaje. Recarga de 11 s. |
| V | Vórtice astral | Pulsa para ascender. Muévete con WASD y vuelve a pulsar para lanzar en la dirección horizontal de la cámara. |

## Desarrollo

Para añadir una habilidad o ampliar una existente, sigue el [estándar de habilidades y paneles](./EstandarHabilidades.md).

## Técnicas adicionales

Pulsa **Añadir las 3 técnicas de espada** o selecciona cada una por separado. Con las teclas libres, X encadena tres cortes a distancia, C traza el salto y B dirige una columna de fuego. Consulta [los controles, los ajustes de cada ataque y las propuestas para futuras habilidades](Tecnicas.md).

Pulsa **+ Fire God Sword Descent** para añadir la espada divina. Si la tecla está libre, se asigna **Y**. Consulta [cómo ajustar la cinemática y la explosión](Tecnicas.md#y--fire-god-sword-descent).

## Vórtice astral

Selecciona el icono de **Vórtice astral** en la espada. El radio de atracción es de 16 m por defecto y admite de 6 a 30 m. Las cuatro pestañas se guardan con cada copia del arma.

| Pestaña | Qué puedes ajustar |
|---|---|
| Vuelo | Velocidad con WASD, altura y tiempo de carga de 1 a 30 s. De fábrica se lanza a los 3,2 s en la dirección inicial. Pulsa otra vez tras 0,85 s para apuntar y lanzar antes. |
| Gravedad | Atracción, gravedad restante, control del rival al resistirse y fuerza sobre objetos dinámicos. Un rival puede alejarse con las teclas de movimiento. Si se solapan varios campos, para el jugador se aplica el más intenso. |
| Terreno | Radio del suelo, profundidad inicial, alcance sobre construcciones y radio interior que absorbe prefabs completos por su centro. El radio interior nunca supera el de las construcciones. Un valor de 0 desactiva la absorción completa. Las piezas indestructibles se conservan. |
| Estallido | Pausa al llegar, impulso radial, temblor de cámara, distorsión térmica y duración de las llamas entre 0 y 12 s. El fuego dura 5 s de fábrica y es visual. Se extingue sin propagarse ni causar daño adicional. |

Con **Mantener sin límite hasta soltar**, usa una tecla, un botón de ratón o el icono del HUD. Al soltar se toma la dirección horizontal de la cámara. Si sueltas antes de 0,85 s, se completa la carga mínima. La rueda siempre utiliza el modo temporizado. La protección termina al lanzar. Cambiar de arma o perder el foco cancela la carga. El servidor también la cancela al pasar cinco segundos sin recibir la confirmación de que el control sigue pulsado.

El recorrido es de 32 m en 1,45 s. La altura de destino se obtiene del terreno local del lanzador y el servidor limita el desnivel a 32 m. Durante la carga se abre una sola grieta en un máximo de tres etapas. Las rocas visuales siguen desprendiéndose durante toda la espera. El trayecto y el impacto añaden dos cortes al historial compartido con RIFT, que conserva los diez más recientes. La profundidad final equivale a 1,7 veces la inicial.

La sala registra los pulsos de daño cada 300 ms y una sola explosión de hasta 110 de daño base en un radio un 35 % mayor. La recarga base es de 24 s. Quien entra tarde recibe la trayectoria activa y las fracturas vigentes. Las fuerzas se calculan localmente desde el reloj compartido, con hasta 32 cuerpos dinámicos por consulta y campo. Los efectos de escombros y las llamas no crean cuerpos físicos. La onda y el anillo comparten una esfera. Las brasas usan hasta cuatro emisores reutilizables de Three Quarks.

Los destellos de lanzamiento y explosión se pueden desactivar con **Impact Frames → Sin destellos**. La preferencia de movimiento reducido del sistema también evita los destellos, la distorsión de pantalla y el cambio de encuadre.

## Barra de ritmo

En **Barra de ritmo · Ajustes**, elige Fácil, Normal o Experto. Para personalizar el ritmo, cambia el tiempo de un recorrido, la anchura de la zona central y los porcentajes de daño. El indicador va de un extremo al otro y regresa. En Normal llega al centro por primera vez en medio segundo.

- **Ajustar daño** aplica el porcentaje de acierto en verde y el de fallo en rojo. En Normal son el 150 % y el 65 % del daño base. El primer corte abre la barra y los siguientes se evalúan al pulsar. En defensa se evalúa el clic que lanza las ocho hojas.
- **Exigir verde** cancela la habilidad si fallas. En defensa, un fallo baja la guardia sin disparar. Para otras habilidades, pulsa su control para abrir la barra y repite la pulsación en verde.
- Desactiva el ritmo en una ranura para ejecutar esa habilidad sin comprobar la barra.

## Impact Frames

Elige la secuencia automática, un estilo fijo o **Mi secuencia**. Combina hasta seis pasos y cambia la duración en fotogramas de referencia a 60 Hz. La inversión admite uno o dos fotogramas. **Probar impacto** permite revisar el efecto sin causar daño. **Sin destellos** y la preferencia del dispositivo por movimiento reducido suprimen el filtro de pantalla. La pausa local se limita a 120 ms y puede ajustarse a cero.

## Usar el sistema desde otra habilidad

Llama al efecto una vez por impacto confirmado. En este ejemplo, `point` está en coordenadas del mundo y `target` es el modelo animado que se debe destacar. Ambos son opcionales.

```ts
import { impactPresets } from './combat/ImpactFrames';

game.impacts.play(impactPresets.explosion, { point, target, intensity: 0.75 });

game.impacts.play({
  stopMs: 48,
  beats: [
    { style: 'negative', frames: 1 },
    { style: 'electric', frames: 3, primary: '#a0f5ff' },
    { style: 'critical', frames: 3, mix: 0.6, zoom: 0.08 },
  ],
}, { point, target, speed: 1, rays: 0.8 });
```

Los estilos disponibles son `manga`, `negative`, `red`, `electric`, `critical` e `ink`. Los presets son `strike`, `counter`, `finisher`, `heavy`, `magic` y `explosion`. Para probar un preset por separado, ejecuta solo una llamada. Las activaciones próximas se agrupan durante 160 ms. Un evento de prioridad mayor puede reemplazar el activo.

El shader usa el fotograma de la escena y una máscara de siluetas a media resolución. No copia el fotograma si el efecto está inactivo. El reloj visual avanza mientras la animación y el movimiento del combatiente local se detienen. Los controles, la interfaz, el reloj de partida y las físicas compartidas siguen activos. La secuencia empieza al dibujarse por primera vez. Cada imagen puede consumir como máximo dos fotogramas de referencia y nunca salta al paso siguiente sin mostrar el actual. Al volver de una pausa prolongada se descartan los destellos atrasados.

## Multijugador

El cliente y el servidor comparten las reglas de ranuras, ritmo, combo y recargas de `server/shared/sword.ts`. Usa `skillKit` para obtener una copia independiente de la configuración de cada espada. En Play el servidor consulta la configuración guardada para el rol y la casilla o la que acompaña al objeto recogido.

Para ataques cuerpo a cuerpo y lluvia, el lanzador consulta la visibilidad con Rapier. El servidor comprueba el alcance, la dirección y los límites de blancos y registra un impacto por víctima. En la ráfaga, el cliente mide nueve trayectorias al lanzar. Las paredes que se muevan después de ese instante no se vuelven a medir. El servidor comprueba las posiciones de los jugadores durante el vuelo y contabiliza cada hoja una sola vez por objetivo. Los participantes ven un destello en el primer impacto de la ráfaga. Los jugadores que entran tarde no reciben golpes pasados.

## Recursos

El modelo Lightweight Sword y los efectos Fierce Slash, Crimson Slash Hit, Xianxia Sword Rain, Azure Blade Barrage y [Spiraling Wind Spear](https://00gamedevs.com/en/effects/spiral-gale/) proceden de las exportaciones MIT de [00GameDevs](https://00gamedevs.com/en/). Se mantienen los avisos en cada módulo y en [la copia de licencia](../../../public/licenses/sword/00GameDevs.txt). El vórtice carga las exportaciones MIT de [Luminous Vortex Black Hole #48](https://00gamedevs.com/en/effects/black-hole/), [Impact Frame #61](https://00gamedevs.com/en/effects/impact-frame/), [Impact Frame 2 #99](https://00gamedevs.com/en/effects/impact-frame-2/) y [Rolling Flame Burst #68](https://00gamedevs.com/en/effects/rolling-fireburst/) desde la carpeta local `vendor`. Las licencias se conservan en los módulos originales, incluidas las exportaciones de Grand Flying Slash, Energy Sword Wave, Hellfire Pillar, Magic Clock Summon y Dark Pillar Burst.
