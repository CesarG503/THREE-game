# Desarrollo local de VIPER IO

## Una sola pila local

Usa la raíz de este repositorio como configuración principal. `npm start` prepara `.env` si falta, levanta PostgreSQL, Redis y MinIO con Docker Compose, y ejecuta la interfaz y la API/WebSocket.

```text
Interfaz Vite:       http://127.0.0.1:4178
API y WebSocket:     http://127.0.0.1:8085/api
PostgreSQL:          127.0.0.1:5433
Redis:               127.0.0.1:6379
MinIO API/console:   127.0.0.1:9000 / 127.0.0.1:9001
```

La interfaz usa rutas relativas (`/api` y `/ws`) que Vite reenvía a la API local. `CORS_ALLOWED_ORIGINS` limita los orígenes de navegador aceptados por HTTP y WebSocket; actualízalo si cambias el puerto o usas otra interfaz. Para desplegar UI y API en dominios distintos, configura también `VITE_API_BASE_URL` y `VITE_GAME_SERVER_URL`. No pongas secretos en variables `VITE_`, que se publican en el navegador.

Los emotes y Viper Motion forman parte de esta misma interfaz. Abre `4178` y usa `B` para la rueda o la pestaña de emotes del editor del mapa para abrir su estudio. La copia `THREE-game-emotes` queda como referencia independiente y no es necesaria para iniciar el juego. Las copias antiguas de muerte, pantallas y respaldo se conservan como archivos de trabajo; no son servicios de esta pila.

La textura base y el modelo de personaje se configuran con `VITE_DEFAULT_SKIN_URL` y `VITE_CHARACTER_MODEL_URL`. Los ejemplos apuntan a recursos públicos externos; sustituye esas URLs por recursos propios para evitar peticiones a terceros. El decodificador Draco se sirve desde la dependencia local de Three.js.

## Comandos

- `npm start`: pila local completa.
- `npm run infra:up`: iniciar solo las dependencias Docker.
- `npm run infra:down`: detener los contenedores sin borrar sus volúmenes.
- `npm run setup:local`: comprobar `.env` o crearlo con secretos aleatorios; nunca imprime ni reemplaza un `.env` ya existente.

Los servicios escuchan en loopback por defecto. Los proyectos alternos deben ejecutarse desde su propia copia de trabajo, con un `VITE_DEV_PORT` y `PORT` libres. Si también necesitan su propia infraestructura, configura puertos distintos en `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`, `MINIO_HOST_PORT` y `MINIO_CONSOLE_HOST_PORT`, y un nombre de proyecto Docker distinto. No uses `--host 0.0.0.0` para desarrollo local.
