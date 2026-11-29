import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? (process.env.GITHUB_ACTIONS ? '/my-music-telegram-mini-app-300/' : '/'),
  plugins: [react()],
  build: {
    sourcemap: true,
    // This environment cannot load third-party signed native add-ons. Keep CSS
    // readable here; GitHub Pages does not require CSS minification for this app.
    cssMinify: false,
  },
})
