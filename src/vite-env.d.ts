/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID: string
  /** 1 なら、開発のときだけ試し用のフォルダと置き場を使う(src/app/place.ts) */
  readonly VITE_DAYNOTE_TEST?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** package.json の version(vite.config.ts の define) */
declare const __APP_VERSION__: string
/** 開発サーバーで動いているか(vite.config.ts の define。公開するものでは false) */
declare const __DEV_SERVER__: boolean
