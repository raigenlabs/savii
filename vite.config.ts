import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const DEFAULT_SITE_ORIGIN =
  'https://ais-pre-hqeszp76gq2vdiaq2znsqb-273336388474.asia-southeast1.run.app';

function resolveSiteOrigin(): string {
  const raw =
    process.env.APP_URL ||
    process.env.VITE_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '');
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_SITE_ORIGIN;
}

export default defineConfig(() => {
  const siteOrigin = resolveSiteOrigin();
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sync-seo-origin',
        transformIndexHtml(html: string): string {
          if (siteOrigin === DEFAULT_SITE_ORIGIN) {
            return html;
          }
          return html.replaceAll(DEFAULT_SITE_ORIGIN, siteOrigin);
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
