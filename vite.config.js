import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: '.',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        hub: resolve(__dirname, 'index.html'),
        fishing: resolve(__dirname, 'fishing.html'),
        warehouse: resolve(__dirname, 'warehouse.html'),
        warehouseBoard: resolve(__dirname, 'warehouse-board.html'),
      },
    },
  },
  server: {
    port: 3000,
  },
});
