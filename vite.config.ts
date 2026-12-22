import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {adsenseHeadTags, supportConfig} from './server/monetization';
import {renderSitePages, robotsTxt, siteUrlFromEnv, sitemapXml} from './shared/sitePages';

// Bakes the AdSense verification meta tag and script into index.html, so the
// static build (e.g. on Vercel) carries them without the Node server.
const adsenseHead = (): Plugin => ({
  name: 'adsense-head',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('</head>', adsenseHeadTags() + '</head>'),
});

// Writes the guides, About, Privacy and Contact pages as static HTML, plus
// sitemap.xml and robots.txt.
const staticPages = (): Plugin => ({
  name: 'static-pages',
  apply: 'build',
  generateBundle() {
    const siteUrl = siteUrlFromEnv(process.env);
    const pages = renderSitePages({
      siteUrl,
      headTags: adsenseHeadTags(),
      contactEmail: (process.env.CONTACT_EMAIL || '').trim(),
      ownerName: supportConfig([]).name,
    });
    for (const [slug, html] of Object.entries(pages)) {
      this.emitFile({type: 'asset', fileName: `${slug}.html`, source: html});
    }
    this.emitFile({type: 'asset', fileName: 'robots.txt', source: robotsTxt(siteUrl)});
    if (siteUrl) {
      this.emitFile({type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(siteUrl, Object.keys(pages))});
    }
  },
});

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), adsenseHead(), staticPages()],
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
