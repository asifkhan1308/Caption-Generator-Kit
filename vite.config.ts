import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {adsenseHeadTags} from './server/monetization';

// Bakes the AdSense verification meta tag and script into index.html, so the
// static build (e.g. on Vercel) carries them without the Node server.
const adsenseHead = (): Plugin => ({
  name: 'adsense-head',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('</head>', adsenseHeadTags() + '</head>'),
});

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), adsenseHead()],
    // The on-device speech engine runs in an ES-module Web Worker.
    worker: { format: 'es' as const },
    optimizeDeps: { exclude: ['@huggingface/transformers'] },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
