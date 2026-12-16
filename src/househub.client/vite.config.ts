import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, '.', '')
  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5173,
      proxy: {
        '/api': environment.HOUSEHUB_API_PROXY ?? 'http://localhost:5098',
        '/uploads': environment.HOUSEHUB_API_PROXY ?? 'http://localhost:5098',
      },
    },
  }
})
