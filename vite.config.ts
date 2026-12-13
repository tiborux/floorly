import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages sub-paths and when opened from any static host.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 600, // the dedicated three.js chunk is ~520 kB
    rollupOptions: {
      output: {
        // Three.js changes rarely: keeping it in its own chunk lets browsers cache it across deployments.
        manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
});
