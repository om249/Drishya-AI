import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const { DRISHYA_API_PROXY_TARGET } = loadEnv(mode, process.cwd(), 'DRISHYA_')

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '^/api(?:/|$)': {
          target: DRISHYA_API_PROXY_TARGET || 'http://127.0.0.1:8000',
        },
      },
    },
  }
})
