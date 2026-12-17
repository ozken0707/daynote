import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages: https://ozken0707.github.io/daynote/
export default defineConfig({
  base: '/daynote/',
  plugins: [react()],
})
