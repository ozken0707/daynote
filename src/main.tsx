import '@fontsource/dm-mono/300.css'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import '@fontsource/zen-kaku-gothic-new/400.css'
import '@fontsource/zen-kaku-gothic-new/500.css'
import './styles/tokens.css'
import './ui/chip.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { startGrid } from './app/placeGrid'
import { startAppearance } from './settings/appearance'

startAppearance()
// 方眼と表の置き方は、描く前に決める(ほかの所が幅を測るより先に、幅が変わったことを受ける)
startGrid()

// iOS の Safari は、触れたときの処理がどこかに無いと :active(押している間)を出さない
document.addEventListener('touchstart', () => {}, { passive: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
