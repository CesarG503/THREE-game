import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { SERVICE_THEME } from './src/client/serviceTheme.ts';
import { resolve } from 'node:path';
import { readdirSync, existsSync } from 'node:fs';

const clientRoot = fileURLToPath(new URL('./src/client', import.meta.url));
const uiEngineRoot = fileURLToPath(new URL('./packages/ui-engine/src', import.meta.url));
const uiThemeVanillaRoot = fileURLToPath(new URL('./packages/ui-theme-vanilla/src', import.meta.url));
const uiThemeMinimalRoot = fileURLToPath(new URL('./packages/ui-theme-minimal/src', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const resourcePack = resolve(clientRoot, '../../public/assets/texture_pack/Simplista 64x R36/assets');
  const apiTarget = env.API_PROXY_TARGET || `http://127.0.0.1:${env.PORT || '8085'}`;
  return {
  root: '.',
  publicDir: 'public',
  // Index public resources without bundling their images or probing missing URLs.
  define: {
    'import.meta.env.BLOCK_PACK_FILES': JSON.stringify(existsSync(resourcePack)
      ? readdirSync(resourcePack, { recursive: true, encoding: 'utf8' })
        .map(p => p.replaceAll('\\', '/'))
        .filter(p => /\/(textures|blockstates|models\/block)\/.*\.(json|png|mcmeta)$/.test(p) && !/\/optifine\//.test(p))
      : []),
  },
  appType: 'spa',
  plugins: [{
    name: 'viper-vite-services',
    transformIndexHtml(html) {
      return html.replace('__SERVICE_THEME__', SERVICE_THEME);
    },
    config(config) {
      // SSR middleware instances have no HTTP server for Vite's HMR socket.
      if (config.server?.middlewareMode === true) {
        return {
          cacheDir: resolve(process.cwd(), 'node_modules', `.vite-ssr-${process.pid}`),
          server: { ws: false },
          optimizeDeps: { noDiscovery: true }
        };
      }
      // LabPBR loads the decoder lazily, sometimes after Vite has already finalized its dependency cache.
      return { optimizeDeps: { include: ['three/addons/controls/OrbitControls.js', 'fast-png'] } };
    }
  }],
  resolve: {
    alias: {
      '@': clientRoot,
      '@viper/ui-engine': uiEngineRoot,
      '@viper/ui-components': resolve(clientRoot, '../../packages/ui-components/src'),
      '@viper/ui-hud': resolve(clientRoot, '../../packages/ui-hud/src'),
      '@viper/ui-theme-vanilla': uiThemeVanillaRoot,
      '@viper/ui-theme-minimal': uiThemeMinimalRoot
    }
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        shaderbrew: fileURLToPath(new URL('./shaderbrew.html', import.meta.url))
      },
      output: {
        manualChunks(id) {
          if (id.includes('animejs')) {
            return 'animejs';
          }
        }
      }
    }
  },
  server: {
    host: '127.0.0.1',
    port: Number(env.VITE_DEV_PORT) || 5173,
    strictPort: true,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/ws': { target: apiTarget, changeOrigin: true, ws: true },
    },
    watch: {
      ignored: ['**/playwright-report/**', '**/test-results/**', '**/graphify-out/**', '**/.git/**']
    }
  }
  };
});
