import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const policy =
  "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'local-only',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: () => [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
  ],
})
