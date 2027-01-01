import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Workspace-пакеты резолвятся напрямую в TS-исходники, а не в dist:
 * dev всегда работает по актуальному коду, stale-сборка после правок
 * в core/react не выдаёт старое поведение (например, dissolve-каскад).
 * Продакшн-сборка демо (vite build) тоже идёт по src — dist пакетов
 * нужен только для публикации в GitHub Packages.
 */
const aliases = {
  '@thredit/core': fileURLToPath(new URL('../core/src', import.meta.url)),
  '@thredit/react': fileURLToPath(new URL('../react/src', import.meta.url)),
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: Object.entries(aliases).map(([find, replacement]) => ({ find, replacement })),
  },
});

