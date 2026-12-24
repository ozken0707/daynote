import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// 設定の about に出す版は package.json の version から
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// GitHub Pages: https://ozken0707.github.io/daynote/
export default defineConfig(({ command }) => ({
  base: '/daynote/',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    // 試し用のフォルダに切り替えてよいのは開発サーバーだけ(src/app/place.ts)
    __DEV_SERVER__: JSON.stringify(command === 'serve'),
  },
}))
