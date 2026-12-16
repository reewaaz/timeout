import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages project sites live at https://<user>.github.io/<repo>/.
// The workflow passes BASE_PATH=/${{ github.event.repository.name }}/.
const basePath = process.env.BASE_PATH ?? '/timeout/';

export default defineConfig(({ command, isPreview }) => {
  // Dev runs at the root; production builds and `vite preview` use the Pages base path.
  const base = command === 'serve' && !isPreview ? '/' : basePath;
  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          id: base,
          name: 'Made-Up — half trivia, half nonsense',
          short_name: 'Made-Up',
          description:
            'A phone-only party game for 3–8 players. Invent a lie, spot the truth, write something ridiculous.',
          lang: 'en',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#F6F0E2',
          theme_color: '#F6F0E2',
          categories: ['games', 'entertainment', 'social'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
        },
        devOptions: { enabled: false },
      }),
    ],
    build: {
      target: 'es2020',
      cssTarget: 'safari16',
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
          },
        },
      },
    },
    server: {
      port: 5173,
      host: true,
    },
  };
});
