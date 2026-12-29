# Impact Frames y Filo astral

## Probar la espada

En el editor, abre **E → Librería de Objetos → Espada · Filo astral**. Elige **Equipar** o arrastra el icono a una casilla. Para una partida, copia la espada al inventario inicial del rol y guarda el mapa. Las propiedades se conservan al intercambiar la espada.

| Acción | Entrada | Daño base | Recarga |
|---|---|---:|---:|
| Combo | Clic izquierdo hasta tres veces | 18, 21, 32 | 310, 310, 570 ms |
| Golpe fuerte | Clic derecho | 42 | 940 ms |
| Impulso | Mayús con W, A, S o D, o solo Mayús para ir al frente | 0 | 1,55 s |
| Lluvia astral | Z | 68 por rival alcanzado | 11 s |

El combo vuelve a empezar si transcurren más de 930 ms entre ataques. Se admite un clic adelantado al final de la recuperación. El impulso desplaza al jugador hasta 5,4 m en 190 ms. El controlador de movimiento del mapa resuelve las colisiones. Los botones circulares muestran la recarga y también sirven como controles.

En **Impact Frames**, usa la secuencia automática, un estilo fijo o **Mi secuencia**. Puedes combinar hasta seis pasos, moverlos con la flecha y cambiar su duración en fotogramas de referencia a 60 Hz. La inversión admite uno o dos fotogramas. Usa **Probar impacto** para ver la secuencia sin causar daño. **Sin destellos** suprime el filtro de pantalla. La pausa base se ajusta por la fuerza del golpe y se limita a 120 ms. Para eliminar la pausa, ajústala a cero. La preferencia del dispositivo por movimiento reducido suprime los destellos de pantalla.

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

El shader usa el fotograma de la escena y una máscara de siluetas a media resolución. No copia el fotograma si el efecto está inactivo. El reloj visual avanza mientras la animación y el movimiento del combatiente local se detienen. Los controles, la interfaz, el reloj de partida y las físicas compartidas siguen activos. Los pasos ya vencidos se omiten.

## Multijugador y presupuesto

El ataque se anima localmente con la entrada. El servidor comprueba la sala, el rol o la recogida del arma, el estado de equipo, la recarga y el combo. Al llegar el instante del golpe, el cliente atacante consulta la visibilidad con Rapier y envía los posibles blancos. El servidor comprueba tiempo, dirección, alcance, número máximo de blancos e identidad del ataque. Registra el impacto una vez por víctima. La salud y las protecciones se resuelven con el controlador de personaje existente. La oclusión depende del cliente atacante. El servidor no reproduce la geometría del mapa.

La lluvia cubre un radio de 5,5 m centrado 3 m delante del lanzador. La animación representa un ataque de área con un único instante de daño a los 680 ms. Un máximo de doce rivales puede recibirlo. La estela aparece incluso si se falla. Los destellos de impacto solo se muestran a los participantes del golpe. Los demás ven los efectos de la escena. Quien se conecta tarde no recibe golpes ni destellos pasados.

Los tres efectos de 00GameDevs se cargan bajo demanda y se reutilizan. El máximo simultáneo es de cuatro cortes, cuatro impactos y dos lluvias. Las seis estelas de impulso usan instancias. Los efectos a más de 95 m se descartan visualmente.

## Recursos

El modelo Lightweight Sword y los efectos Fierce Slash, Crimson Slash Hit y Xianxia Sword Rain proceden de las exportaciones MIT de [00GameDevs](https://00gamedevs.com/en/). Se mantienen los avisos en cada módulo y en [la copia de licencia](../../../public/licenses/sword/00GameDevs.txt). El shader de pantalla se desarrolló para el motor del proyecto tomando [Impact Frame 2](https://00gamedevs.com/en/effects/impact-frame-2/) como referencia visual.

