import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  publicDir: false,
  // server: {
  //   port: 3001,
  // },
  server: {
    proxy: {
      // HTTP endpoints
      '/terminals': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      // WS endpoint (same prefix)
      '^/terminals/.*': {
        target: 'ws://127.0.0.1:3000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
