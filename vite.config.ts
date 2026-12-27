import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const clientRoot = fileURLToPath(new URL('./src/client', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.API_PROXY_TARGET || `http://127.0.0.1:${env.PORT || '8085'}`;
  return {
  root: '.',
  publicDir: 'public',
  appType: 'spa',
  plugins: [{
    name: 'viper-vite-services',
    config(config) {
      // SSR middleware instances have no HTTP server for Vite's HMR socket.
      if (config.server?.middlewareMode === true) {
        return {
          cacheDir: resolve(process.cwd(), 'node_modules', `.vite-ssr-${process.pid}`),
          server: { ws: false },
          optimizeDeps: { noDiscovery: true }
        };
      }
      return { optimizeDeps: { include: ['three/addons/controls/OrbitControls.js'] } };
    }
  }],
  resolve: {
    alias: {
      '@': clientRoot
    }
  },
  build: {
    outDir: 'dist',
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
