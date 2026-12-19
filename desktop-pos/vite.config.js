import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5180,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        // Keep a single renderer chunk: the POS is loaded from file:// in the
        // packaged app, and lazy modules (bwip-js barcode engine) must resolve
        // from the same chunk rather than a runtime-fetched split chunk.
        inlineDynamicImports: true,
      },
    },
  },
});
