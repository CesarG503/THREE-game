# Defensa astral y fotogramas de impacto

## Configurar una espada

Abre **E → Librería de Objetos → Espada · Defensa astral**. Elige una de las cuatro ranuras y selecciona una habilidad. Arrastra un icono sobre otro para intercambiar sus controles. Puedes dejar ranuras vacías o recuperar **Golpe fuerte** en cualquiera de ellas.

**Traer de mi espada** copia las habilidades y el ritmo de la espada seleccionada en el inventario. **Nueva copia** guarda los ajustes en una casilla libre. También puedes elegir **Equipar** o arrastrar el icono a una casilla. Para usar la espada en Play, cópiala al inventario inicial del rol y guarda el mapa.

| Entrada predeterminada | Acción | Efecto |
|---|---|---|
| Clic izquierdo | Combo de tres cortes | 18, 21 y 32 de daño base. El combo se reinicia tras 930 ms sin atacar. |
| Clic derecho | Defensa astral | Hasta 3 s de guardia. Reduce un 80 % el daño de ataques de jugadores. La recarga de 5 s comienza al levantar la espada. |
| Clic izquierdo durante la guardia | Azure Blade Barrage | Termina la defensa y dispara ocho hojas hacia delante. Cada una hace entre 10 y 5 de daño base según la distancia, hasta 19 m. |
| Mayús con W, A, S o D | Carrera astral | Corre automáticamente 2,3 s. A los lados y hacia atrás empieza con una voltereta. Puedes cambiar de dirección al correr. La recarga de 3,2 s empieza al terminar. |
| Z | Lluvia astral | 68 de daño base en un radio de 5,5 m, centrado 3 m delante del personaje. Recarga de 11 s. |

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

El modelo Lightweight Sword y los efectos Fierce Slash, Crimson Slash Hit, Xianxia Sword Rain, Azure Blade Barrage y [Spiraling Wind Spear](https://00gamedevs.com/en/effects/spiral-gale/) proceden de las exportaciones MIT de [00GameDevs](https://00gamedevs.com/en/). Se mantienen los avisos en cada módulo y en [la copia de licencia](../../../public/licenses/sword/00GameDevs.txt). El shader de pantalla se desarrolló para el motor del proyecto tomando [Impact Frame 2](https://00gamedevs.com/en/effects/impact-frame-2/) como referencia visual.
