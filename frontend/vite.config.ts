import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH ?? '/',
  // The real system never contains the demo: its modules are left out of every other build.
  build: { rolldownOptions: { external: mode === 'demo' ? [] : [/\/demo\/(server|DemoLogin)$/] } },
  plugins: [
    react(), tailwindcss(),
    // Keep the public demo out of search engines, where it could pass for the live system.
    mode === 'demo' && { name: 'noindex', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' as const }] },
  ],
  server: { proxy: { '/api': 'http://localhost:8080' } },
}))
