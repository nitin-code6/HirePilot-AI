import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // The XML job feed lives on the backend; job sites read it at /careers/feed.xml
      '/careers/feed.xml': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: () => '/api/v1/public/careers/feed.xml'
      },
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  }
})
