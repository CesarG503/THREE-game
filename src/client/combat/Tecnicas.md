# Espadas · Técnicas, controles y propuestas

## Probar las tres técnicas

1. Abre **E → Librería de Objetos → Espada · Defensa astral**. Pulsa **Añadir las 3 técnicas de espada**. Las ranuras ocupadas conservan su habilidad y su tecla. Si hay una ranura vacía se reutiliza con su tecla actual.
2. Selecciona el icono que quieras ajustar. Puedes cambiar su tecla, activar la barra de ritmo y permitir otros combos. Los valores se guardan en cada copia de la espada. La tira de iconos muestra los controles que recibirás en partida.
3. Pulsa **Equipar** para probarla o **Nueva copia** para guardarla en el inventario. Para usarla al aparecer en Play, colócala en el inventario inicial del rol y guarda el mapa.

### X · Grand Flying Slash

Pulsa **X** tres veces. Cada pulsación apunta de nuevo. En el suelo, los cortes viajan horizontalmente. Durante un salto, caída o vuelo siguen la inclinación de la cámara. Los impactos contra un rival o una superficie producen un destello carmesí. [Grand Flying Slash #109](https://00gamedevs.com/en/effects/grand-flying-slash/) · [Crimson Slash Hit #107](https://00gamedevs.com/en/effects/crimson-slash-hit/)

| Panel | Valores iniciales |
|---|---|
| Trayectoria | Alcance de 18 m, semiancho de 2,6 m y vuelo de 550 ms. |
| Combo | 380 ms entre pulsaciones. Tras 1,5 s de pausa vuelves al primer corte. Cada golpe hace 20, 20 y 38 de daño respectivamente. El tercero empuja y abre una recarga de 5 s. |

Prueba a lanzar los dos primeros cortes en el suelo y a rematar desde el aire. El combo de clic izquierdo lleva una cuenta independiente.

### C · Energy Sword Wave

Mantén **C** para ver el arco del salto y el círculo azul de aterrizaje. Suelta para saltar. Si el arco está bloqueado, cambia de objetivo. En el editor, mientras tengas equipada una espada con C asignada, esa tecla controla la espada. Si usas la rueda del ratón, el salto es inmediato. [Energy Sword Wave #78](https://00gamedevs.com/en/effects/energy-sword-wave/)

| Panel | Valores iniciales |
|---|---|
| Salto y caída | Salto de hasta 16 m en 800 ms con arco de 4 m. El golpe de caída hace 35 de daño en un radio de 4 m. |
| Abanico | Tras 200 ms salen cinco hojas en un arco de 60°. Recorren 18 m en 1,1 s, hacen 28 de daño y empujan. Recarga de 9 s. |

Un rival puede recibir los dos golpes si sigue delante del personaje. Aunque lo atraviesen varias hojas, el abanico solo aplica su daño una vez. Si un obstáculo detiene el salto, el servidor comprueba el aterrizaje antes de resolver el golpe.

### B · Hellfire Pillar

Pulsa **B** una vez. [Hellfire Pillar #77](https://00gamedevs.com/en/effects/hellfire-pillar/) nace bajo tus pies. Gira la cámara mientras viajas para cambiar de rumbo. La línea lleva al círculo naranja y se acorta al agotarse el recorrido.

| Panel | Valores iniciales |
|---|---|
| Recorrido | Altura de 7 m, ascenso de 450 ms y mira de 18 m. Recorres 24 m en 2,1 s. La columna mide 3 m de radio y hace 75 de daño una vez por rival. La recarga de 15 s empieza al terminar. |
| Gravedad | El remate atrae a los rivales y objetos en un radio de 8 m durante la pausa. Con la pausa en cero, explota directamente. |
| Terreno | La zanja tiene 2,5 m de profundidad. El cráter final tiene su propio control de profundidad. Puedes proteger las construcciones, cambiar el tipo de destrucción o apagar ambas excavaciones. |
| Estallido | Tras 0,55 s de pausa, el remate hace hasta 35 de daño base por distancia. Ajusta impulso, temblor y distorsión por separado. |
| Fuego | Las llamas duran 3 s y se pueden extender hasta 3 m adicionales. Puedes apagar el fuego con duración 0 o dejarlo visual con daño 0. |
| Aspecto | Llamas realistas, ilustradas o híbridas con ajustes de humo, brasas y viento. |
| Clima | Activa un clima local en el cráter final y ajusta su duración y desvanecimiento. Requiere la grieta. |

**Estallido al terminar el recorrido** viene desmarcado. Así, las espadas actuales siguen abriendo su zanja y la columna se apaga al acabar el trayecto. Al marcarlo, la sala coloca el remate en el último tramo que recorrió el jugador. Puedes combinar el golpe de la columna y el estallido, cada uno con su propio daño. Los ajustes del remate se conservan al desmarcarlo.

En Destrucción 2 hay diez escombros físicos de partida. Al activar el remate se reserva un tercio para el cráter, redondeando hacia abajo. La grieta usa la física de RIFT y conserva su propia recarga. Las espadas anteriores conservan el tiempo de apuntado como duración del ascenso, con un máximo de 1,5 s.

### Y · Fire God Sword Descent

En la espada pulsa **+ Fire God Sword Descent**. Si tienes una tecla libre se propone **Y**. Comprueba la tecla en el icono antes de equipar. Ajusta el radio de la escena de 5 a 120 m, la duración de la caída de 1,8 a 9 s y el tamaño visual de la espada del 50 al 175 %.

Al pulsar, la sala selecciona al rival vivo más cercano dentro del radio. Quien esté en el mismo equipo ve la cinemática sin entrar en la selección de objetivos. Sin rivales dentro del círculo, la espada cae donde la invocaste. Quienes se encuentren en el radio al activarse permanecen inmóviles durante la caída y la pausa hasta el estallido. Fuera del círculo puedes seguir jugando.

De fábrica, el radio de escena es de 50 m, el descenso dura 4,5 s, la pausa dura 0,45 s y la recarga es de 30 s. El radio base de daño mide 16 m desde la espada. Al explotar aumenta un 35 % y aplica una vez hasta 110 de daño base con caída por distancia. El fuego puede herir después, con su propio intervalo. Los ajustes de **Gravedad**, **Terreno**, **Estallido**, **Fuego**, **Aspecto** y **Clima** se guardan por separado para esta habilidad.

El efecto [Fire God Sword Descent #89](https://00gamedevs.com/en/effects/fire-god-sword/) conserva el aviso MIT del autor en el archivo de la exportación. El tiempo visual de caída y la explosión siguen el reloj de la sala.

### U · Eco del reloj

Abre **E → Librería de Objetos → Espada · Defensa astral → + Eco del reloj**. Si añades una ranura, se propone **U**. Si reutilizas una vacía, conserva su tecla. El icono indica la asignación y los segundos restantes de la marca.

Pulsa una vez para dejar [Magic Clock Summon #110](https://00gamedevs.com/en/effects/magic-clock-summon/) en tu posición durante **12 s**. Puedes moverte, seguir el combo, cambiar de arma, hacer y recibir daño. Si sigues vivo al vencer el plazo, el sello desaparece. La recarga empieza al marcar.

Si mueres a tiempo, primero se ejecuta la animación de muerte del rol. La espera se ajusta a sus fases y dura entre 0,9 y 8 s. Al terminar, la sala elige a los jugadores cercanos al sello e incluye siempre al lanzador. La cámara toma el control y el HUD se oculta temporalmente. Los demás jugadores pueden continuar la partida.

| Tiempo desde que empieza la escena | Acción |
|---|---|
| 0 s | Las chispas se concentran sobre la marca. |
| 1,45 s | [Dark Pillar Burst #80](https://00gamedevs.com/en/effects/dark-pillar-burst/) golpea el suelo y hace daño una vez a quienes estén cerca, salvo al lanzador. |
| 4,45 s | Tras tres segundos dentro del pilar, el personaje sale caminando en la dirección de la invocación. El recorrido de hasta 2,6 m se acorta ante una pared o un desnivel. |
| 6,65 s | Revive con la salud completa, su inventario y sus recargas. El regreso no gasta una vida adicional del rol. |
| 6,97 s | La onda empuja a los demás participantes y devuelve el control. |
| 7,79 s | La cámara termina de volver y se recupera la visibilidad del HUD de cada rol. |

Desde la ranura puedes ajustar el radio de la escena y la onda (50 m), el radio del pilar (8 m), el empuje máximo (16 m/s), el daño base (65) y la recarga (45 s). Los dos últimos controles usan porcentajes. El radio del pilar queda dentro del radio de la escena. La muerte cuenta para las reglas de la partida y el regreso se cancela si termina la ronda.

## Otros efectos que ya usa la espada

| Acción disponible | Recurso de 00GameDevs | Uso en el combo |
|---|---|---|
| Cortes y golpe fuerte | [Fierce Slash #106](https://00gamedevs.com/en/effects/fierce-slash/) y [Crimson Slash Hit #107](https://00gamedevs.com/en/effects/crimson-slash-hit/) | Castiga a corta distancia después de aterrizar. |
| Defensa astral | [Azure Blade Barrage #85](https://00gamedevs.com/en/effects/energy-blade-flying-slash/) | Clic izquierdo durante la guardia para convertir el bloqueo en una ráfaga. |
| Carrera astral | [Spiraling Wind Spear #36](https://00gamedevs.com/en/effects/spiral-gale/) | Desplázate en diagonal para alinear el siguiente corte. |
| Lluvia astral | [Xianxia Sword Rain #105](https://00gamedevs.com/en/effects/xianxia-sword-rain/) | Cubre una entrada o la salida de un adversario. |
| Vórtice astral | [Luminous Vortex Black Hole #48](https://00gamedevs.com/en/effects/black-hole/) y [Rolling Flame Burst #68](https://00gamedevs.com/en/effects/rolling-fireburst/) | Atrae a un grupo y lanza la esfera al centro de la concentración. |

## Ideas para siguientes habilidades

Son propuestas de juego basadas en el [catálogo de efectos de 00GameDevs](https://00gamedevs.com/en/). Los tiempos, controles y contramedidas de esta tabla son ideas de diseño.

| Habilidad propuesta | Efectos | Cómo se jugaría | Cómo contrarrestarla |
|---|---|---|---|
| **Ciclón ascendente** | [Energy Tornado #108](https://00gamedevs.com/en/effects/energy-tornado/) | Eleva brevemente a quienes estén en el centro. El usuario puede saltar para encadenar el corte descendente de X. | Sal del círculo durante la carga o usa una carrera lateral. |
| **Mil tajos** | [Thousand Slashes #83](https://00gamedevs.com/en/effects/thousand-slashes/) | Tres aciertos de ritmo abren una ventana de remate. Dos pulsos de daño y un corte final atraviesan el área marcada. | Interrumpe la preparación o sal por detrás. |
| **Guardia de espejo** | [Energy Shield #104](https://00gamedevs.com/en/effects/energy-shield/) | Un bloqueo preciso refleja el primer proyectil frontal. Un bloqueo tardío solo reduce daño. | Amaga el disparo o ataca por el flanco. |
| **Ancla oscura** | [Hooked Binding Sigil #30](https://00gamedevs.com/en/effects/binding-curse/) y [Darkchain Sigil Rupture #53](https://00gamedevs.com/en/effects/darkchain-detonation/) | Fija al enemigo a un punto. Si intenta alejarse demasiado, la cadena frena la carrera y estalla una vez. | Acércate al ancla y destrúyela. |
| **Bumerán espectral** | [Afterimage Glaive #32](https://00gamedevs.com/en/effects/shadow-glaive/) | Lanza una hoja que vuelve a tu mano. Cambia de posición para redibujar el trayecto de regreso. Un golpe por trayecto. | Esquiva en diagonal y evita quedar entre el lanzador y la hoja. |
| **Pacto de espinas** | [Thornvine Blossom Crown #31](https://00gamedevs.com/en/effects/thorn-crown/) | Rodea a un aliado con una corona que absorbe el próximo ataque cuerpo a cuerpo y enraíza brevemente al atacante. | Gasta la protección con un ataque de poco daño. |
| **Paso dimensional** | [Gate of Astral Tracery #41](https://00gamedevs.com/en/effects/astral-gate/) | Conecta dos superficies transitables durante dos segundos. Cada compañero puede cruzar una vez. | Cubre la puerta de salida con una lluvia de espadas. |
| **Lanza de escarcha** | [Ice Lance #70](https://00gamedevs.com/en/effects/ice-lance-study/) y [Ground Ice Eruption #72](https://00gamedevs.com/en/effects/ground-freeze-study/) | El impacto crea una franja de hielo. Un enemigo que la cruza pierde aceleración. | Salta la franja o usa una habilidad de fuego para abrir un paso. |
| **Falla de magma** | [Molten Vein Fissure #38](https://00gamedevs.com/en/effects/magma-fissure/) | Marca el suelo sin romperlo al instante. Reactiva para abrir una grieta corta que respete las reglas de destrucción del mapa. | Usa la marca para anticipar el recorrido y saltar antes de la rotura. |
| **Drenaje vital** | [Dark Energy Siphon #42](https://00gamedevs.com/en/effects/soul-siphon/) | Mantén la mira sobre el rival para recuperar una fracción del daño realmente infligido. | Rompe la línea de visión con una pared o un escudo. |
| **Refugio** | [Healing Sigil #9](https://00gamedevs.com/en/effects/healing-field/) | Cura por pulsos a aliados dentro del sello. Dos sellos superpuestos usan solo la curación más alta. | Empuja al equipo fuera del área. |
| **Juicio estelar** | [Starblade Cataclysm #65](https://00gamedevs.com/en/effects/starblade-cataclysm/) | Consume tres marcas de combo para clavar una espada colosal. El centro golpea más fuerte que el borde. | Dispersa al equipo durante la advertencia. |
| **Tormenta conductora** | [Thunderstorm #94](https://00gamedevs.com/en/effects/thunderstorm/) | Señala tres puntos sucesivos. Si un enemigo recibe dos descargas, queda marcado para la tercera. | Alterna carrera y pausa para dejar atrás los avisos. |

**Orden recomendado**. Empezaría por Bumerán espectral para aprovechar las trayectorias de los cortes, luego por Guardia de espejo para dar una respuesta defensiva y por Ciclón ascendente para ampliar los combos aéreos.
