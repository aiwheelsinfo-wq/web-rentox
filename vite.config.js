import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { attachApi } from './server/dev.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'RENTOX_')
  return {
    plugins: [
      react(),
      {
        name: 'rentox-local-api',
        configureServer(server) { attachApi(server, env) },
        configurePreviewServer(server) { attachApi(server, env) },
      },
    ],
  }
})
