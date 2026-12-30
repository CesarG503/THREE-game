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
| Ascenso y mira | Altura de 7 m, ascenso de 450 ms y alcance de mira de 18 m. |
| Fuego | Recorrido de 24 m en 2,1 s con radio de 3 m. Hace 75 de daño una vez por rival. Recarga de 15 s al terminar. |
| Destrucción | Zanja de 2,5 m de profundidad con diez escombros físicos en total. Puedes conservar las construcciones, usar los bordes clásicos o apagar la fractura. |

La sala sigue las posiciones del jinete y une tramos superpuestos de la zanja. El fuego termina con el recorrido. La grieta comparte la física de RIFT y conserva su propia recarga. Las espadas anteriores conservan el tiempo de apuntado como duración del ascenso, con un máximo de 1,5 s.

### Y · Fire God Sword Descent

En la espada pulsa **+ Fire God Sword Descent**. Si tienes una tecla libre se propone **Y**. Comprueba la tecla en el icono antes de equipar. Ajusta el radio de la escena de 5 a 120 m, la duración de la caída de 1,8 a 9 s y el tamaño visual de la espada del 50 al 175 %.

Al pulsar, la sala selecciona al rival vivo más cercano dentro del radio. Quien esté en el mismo equipo ve la cinemática sin entrar en la selección de objetivos. Sin rivales dentro del círculo, la espada cae donde la invocaste. Quienes se encuentren en el radio al activarse permanecen inmóviles durante la caída y la pausa hasta el estallido. Fuera del círculo puedes seguir jugando.

De fábrica, el radio de escena es de 50 m, el descenso dura 4,5 s, la pausa dura 0,45 s y la recarga es de 30 s. El radio base de daño mide 16 m desde la espada. Al explotar aumenta un 35 % y aplica una vez hasta 110 de daño base con caída por distancia. El fuego puede herir después, con su propio intervalo. Los ajustes de **Gravedad**, **Terreno**, **Estallido**, **Fuego**, **Aspecto** y **Clima** se guardan por separado para esta habilidad.

El efecto [Fire God Sword Descent #89](https://00gamedevs.com/en/effects/fire-god-sword/) conserva el aviso MIT del autor en el archivo de la exportación. El tiempo visual de caída y la explosión siguen el reloj de la sala.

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
| **Eco del reloj** | [Magic Clock Summon #110](https://00gamedevs.com/en/effects/magic-clock-summon/) | Marca tu posición durante tres segundos. Pulsa otra vez para volver a ella. Conservas el daño recibido y las recargas. | Vigila el símbolo y prepara un golpe de área en el regreso. |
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
