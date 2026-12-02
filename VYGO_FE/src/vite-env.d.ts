/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_BANKHUB_SANDBOX?: 'true' | 'false'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
