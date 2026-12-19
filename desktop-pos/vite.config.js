import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // ./ base so the packaged app loads assets from file:// correctly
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
        // Single entry chunk — no code splitting.
        // The POS renderer is loaded from file:// in the packaged Electron app;
        // dynamic import() chunks cannot be fetched cross-origin from file://.
        // inlineDynamicImports handles that correctly without TDZ issues when
        // combined with moving class declarations to their own modules.
        inlineDynamicImports: true,
        // Suppress the chunk-size warning — POS bundle is intentionally monolithic.
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
    // Raise the warning threshold so the expected ~1.5 MB bundle is not noisy.
    chunkSizeWarningLimit: 2000,
  },
});
