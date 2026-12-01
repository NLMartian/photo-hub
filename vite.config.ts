import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { captionDevPlugin } from './scripts/caption-dev-plugin.mjs';

export default defineConfig({
  plugins: [react(), tailwindcss(), captionDevPlugin()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
});
