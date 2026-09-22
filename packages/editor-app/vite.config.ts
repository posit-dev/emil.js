import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
  },
  // Tauri's tauri.conf.json hardcodes devUrl to http://localhost:5173; without
  // strictPort, Vite silently picks a different port when 5173 is taken and
  // the Tauri window loads nothing at the stale URL (a blank window with no
  // error). clearScreen/watch.ignored match Tauri's own Vite template so the
  // dev server doesn't clear Tauri's CLI output or reload on Rust rebuilds.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
});
