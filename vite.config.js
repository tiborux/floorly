import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages sub-paths and when opened from any static host.
export default defineConfig({ base: './', build: { target: 'es2022' } });
