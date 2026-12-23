import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { marketPlugin } from './tools/market/api.ts'
const single = process.env.SINGLE === '1'
export default defineConfig({
  base: single ? './' : '/',
  plugins: [react(), tailwind(), marketPlugin()],
  build: {
    target: 'es2022',
    modulePreload: false,
    outDir: single ? 'portable/build' : 'dist',
    assetsInlineLimit: single ? 10_000_000 : 0,
    cssCodeSplit: false,
    rolldownOptions: single ? { output: { codeSplitting: false } } : undefined,
    chunkSizeWarningLimit: single ? 5000 : 850,
  },
})
