import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the site at https://lukhashka.github.io/test-platform/
const BASE = '/test-platform/'

// Light lavender --bg from theme.css (also the default theme-color in index.html).
const LAVENDER_BG = '#f7f3ff'

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    // Installable PWA + offline. The service worker precaches the app shell
    // (index.html + hashed JS/CSS — the question banks are bundled into the JS)
    // and the icons, so after the first visit the whole app works offline.
    // Updates: registerType 'prompt' → src/app/UpdatePrompt.tsx asks
    // "Доступна нова версія" and activates the waiting worker on "Оновити".
    VitePWA({
      registerType: 'prompt',
      includeManifestIcons: false, // already matched by globPatterns below (avoids duplicate entries)
      injectRegister: false, // registered by src/app/UpdatePrompt.tsx (virtual:pwa-register/react)
      manifest: {
        id: BASE,
        name: 'Тренажер тестів',
        short_name: 'Тренажер',
        description:
          'Тренажер тестів з господарського права: тренування, іспит, інтервальне повторення та картки термінів. Працює без інтернету.',
        lang: 'uk',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        theme_color: LAVENDER_BG,
        background_color: LAVENDER_BG,
        categories: ['education'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only the root index.html: per-route prerendered pages (dist/<route>/index.html,
        // written after `vite build` by scripts/prerender.mjs) and 404.html are not
        // precached — offline, every in-app URL is served the root index.html below.
        globPatterns: ['index.html', 'assets/**/*.{js,css,woff2,svg,png,webp}', '*.{svg,png}'],
        globIgnores: ['og-image.png'],
        // BrowserRouter deep links / reloads (also the e-mail auth callback, which lands
        // on the base URL with tokens in the hash) → the SPA shell.
        navigateFallback: 'index.html',
        // …but not URLs of real files (robots.txt, og-image.png, sw.js, …).
        navigateFallbackDenylist: [/^[^?]*\/[^/?]+\.[a-z0-9]+(?:\?.*)?$/i],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // skipWaiting stays off (prompt mode): the new worker activates when she taps "Оновити".
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // the bundled question banks grow over time
        runtimeCaching: [
          {
            // Auth + sync must always hit the network (never a cached response).
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Only names the lazy supabase-js chunk (reachable solely through import() in
        // src/lib/supabase.ts). Vendor/content groups (react, question banks) were
        // measured and dropped: same bytes, but extra critical requests made the
        // Lighthouse mobile FCP/LCP ~0.3 s worse.
        codeSplitting: {
          groups: [{ name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ }],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
})
