import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // import x from '@/services/...' instead of long ../../ paths
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // The backend's CORS rules allow any http://localhost:* origin in development
    port: 5173,
  },
  build: {
    // hls.js is about 580 kB in one piece. It is downloaded only when someone plays an HLS
    // stream, so it does not slow anything else down; the default warning (500 kB) is about it.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // React and the router change rarely: in a file of their own, a returning visitor's
            // browser keeps them cached across releases of the app
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    include: ['src/**/*.test.{js,jsx}'],
    // Tests must not depend on a developer's .env.local
    env: { VITE_API_BASE_URL: 'http://localhost:8080' },
    restoreMocks: true,
    coverage: {
      // `npm run test:coverage`. The entry point and the generated shadcn/ui components are
      // exercised by the browser tests, not by these.
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/**/*.test.{js,jsx}', 'src/test/**', 'src/components/ui/**', 'src/main.jsx'],
      reporter: ['text-summary', 'html'],
    },
  },
})
