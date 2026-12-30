import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const DEFAULT_PROD_API = 'https://shri-ram-clothing-2-0-1.onrender.com/api';
  const apiUrl = env.VITE_API_URL || (mode === 'production' ? DEFAULT_PROD_API : '/api');
  const siteUrl = env.VITE_SITE_URL || (mode === 'production' ? 'https://shivnoveltynx.com' : 'http://localhost:5174');
  const tenantKey = env.VITE_TENANT_KEY || 'shiv_novelty_nx';

  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl),
      'import.meta.env.VITE_SITE_URL': JSON.stringify(siteUrl),
      'import.meta.env.VITE_TENANT_KEY': JSON.stringify(tenantKey),
    },
    server: {
      port: 5174,
      proxy: {
        '/api': {
          target: env.VITE_DEV_BACKEND || 'http://localhost:5000',
          changeOrigin: true,
          secure: false,
        },
        '/uploads': {
          target: env.VITE_DEV_BACKEND || 'http://localhost:5000',
          changeOrigin: true,
          secure: false,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router-dom')) return 'vendor';
            if (id.includes('node_modules/framer-motion') || id.includes('node_modules/lucide-react') || id.includes('node_modules/react-hot-toast')) return 'ui';
            if (id.includes('node_modules/axios')) return 'http';
          },
        },
      },
    },
  };
});
