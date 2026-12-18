/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** package.json の version(vite.config.ts の define) */
declare const __APP_VERSION__: string
