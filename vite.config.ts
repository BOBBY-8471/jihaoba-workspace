import { defineConfig } from 'vite'
export default defineConfig({
  // DeepSeek credentials are read on demand by the server alone.
  envDir: false,
  build: { target: 'es2022', assetsInlineLimit: 1024 },
  server: { host: '127.0.0.1', fs: { deny: ['.env', '.env.*', '**/.env', '**/.env.*', '**/.git/**', '**/.local/**', '**/data/**', '**/data-harness/**', '**/.harness/**', '**/auth.json', '**/*.sqlite*', '**/backups/**', '**/.checks/**', '**/server/**'] } },
})
