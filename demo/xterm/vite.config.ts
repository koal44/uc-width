import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  publicDir: false,
  server: {
    port: 3001,
  },
});
