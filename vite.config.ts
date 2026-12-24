import { defineConfig } from 'vite'
export default defineConfig({
  build: { target: 'es2022', assetsInlineLimit: 1024 },
  server: { host: '127.0.0.1', fs: { deny: ['.env', '.env.*', '**/.git/**', '**/data/**', '**/backups/**', '**/.checks/**', '**/server/**'] } },
})
