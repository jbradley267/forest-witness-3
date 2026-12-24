import { defineConfig } from 'vite';

// Relative base so the build works from a GitHub Pages subdirectory.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
