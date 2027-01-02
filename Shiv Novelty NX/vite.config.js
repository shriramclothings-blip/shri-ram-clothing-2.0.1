import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import cesium from 'vite-plugin-cesium';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  // LOCKED PRODUCTION BACKEND URL (Centralized Multi-Tenant API)
  const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';
  const PRODUCTION_BACKEND_URL = 'https://shri-ram-clothing-2-0-1.onrender.com';
  const PRODUCTION_SITE_URL = 'https://www.shivnoveltynx.in';
  const TENANT_KEY = env.VITE_TENANT_KEY || 'shiv_novelty_nx';

  return {
    plugins: [react(), tailwindcss(), cesium()],
    define: {
      'import.meta.env.VITE_TENANT_KEY': JSON.stringify(TENANT_KEY),
      'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(
        env.VITE_GOOGLE_CLIENT_ID ||
          process.env.VITE_GOOGLE_CLIENT_ID ||
          '637562510102-bg275jftoknqm5b5omsnde69su88r6h3.apps.googleusercontent.com'
      ),
      'import.meta.env.VITE_API_URL': JSON.stringify(
        mode === 'production' ? PRODUCTION_API_URL : (env.VITE_API_URL || '/api')
      ),
      'import.meta.env.VITE_BACKEND_URL': JSON.stringify(
        mode === 'production' ? PRODUCTION_BACKEND_URL : (env.VITE_BACKEND_URL || 'http://localhost:5000')
      ),
      'import.meta.env.VITE_SITE_URL': JSON.stringify(
        mode === 'production' ? PRODUCTION_SITE_URL : 'http://localhost:5174'
      ),
    },
    optimizeDeps: {
      exclude: ['cesium', '@react-three/drei', '@react-three/fiber', 'three'],
    },
    server: {
      port: 5174,
      proxy: {
        '/api': {
          target: 'https://shri-ram-clothing-2-0-1.onrender.com',
          changeOrigin: true,
          secure: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/react-router-dom')
            ) return 'vendor';
            if (
              id.includes('node_modules/framer-motion') ||
              id.includes('node_modules/lucide-react') ||
              id.includes('node_modules/react-hot-toast')
            ) return 'ui';
            if (id.includes('node_modules/axios')) return 'http';
          },
        },
      },
    },
  };
});
