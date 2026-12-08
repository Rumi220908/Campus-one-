import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'CampusOne Operations',
          short_name: 'CampusOne',
          description: 'The operations nervous system of a campus — QR asset reporting, CampusCredits, and Blindspot intelligence.',
          theme_color: '#0F172A',
          background_color: '#F8FAFC',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/public\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'campusone-public-api',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 15,
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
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
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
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
      hmr:
        process.env.DISABLE_HMR === 'true' ||
        Boolean(process.env.K_SERVICE) ||
        Boolean(process.env.CLOUD_RUN_JOB) ||
        (process.env.APP_URL || '').includes('.run.app')
          ? false
          : true,
      watch:
        process.env.DISABLE_HMR === 'true' ||
        Boolean(process.env.K_SERVICE) ||
        Boolean(process.env.CLOUD_RUN_JOB) ||
        (process.env.APP_URL || '').includes('.run.app')
          ? null
          : {},
    },
  };
});
