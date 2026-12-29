La textura `public/assets/fire/plume.webp` contiene 64 imágenes de una simulación original con [Three.js Fire Pro](https://github.com/dgreenheck/threejs-fire-pro/tree/c284f0b13ed2234752087b8dce24f0cb38854147), de Daniel Greenheck. La licencia MIT se conserva junto a la textura. No se usan los modelos, fuentes ni texturas del editor de Fire Pro.

Para regenerarla, copia `bake.js` a la raíz de una copia aparte de ese repositorio en la revisión indicada, instala sus dependencias con `npm ci` y arranca `npm run dev`. Abre en Chrome con WebGPU una página de ese servidor que incluya `<script type="module" src="/bake.js"></script>`. En la consola del navegador ejecuta

```js
const a = document.createElement('a')
a.download = 'plume.webp'
a.href = await window.bake()
a.click()
```

Guarda el resultado en `public/assets/fire/`. El juego solo necesita el atlas, con las filas en orden de arriba abajo. La simulación de fluidos se ejecuta al generar este archivo.
