import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'API_PROXY_')
  const target = env.API_PROXY_TARGET || 'http://localhost:5278'
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5174,
      strictPort: true,
      proxy: {
        '/api': { target, ws: true },
        '/health': { target },
      },
    },
  }
})
