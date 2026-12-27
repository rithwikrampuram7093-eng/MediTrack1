import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const frontendRoot = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve('.'), '');
  const apiPort = process.env.API_PORT || env.API_PORT || process.env.PORT || env.PORT || '5000';
  return { root: frontendRoot, plugins: [react()], server: { port: 5173, proxy: { '/api': `http://localhost:${apiPort}` } }, build: { outDir: 'dist', emptyOutDir: true } };
});
