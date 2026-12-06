/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SESSIONS_MODE?: 'local' | 'remote' | string;
  readonly VITE_EDGE_CONFIG?: string;
  readonly VITE_BLOB_READ_WRITE_TOKEN?: string;
  readonly VITE_ULTIMATUM_ENABLED?: string;
  readonly VITE_ANALYTICS_CUSTOM_EVENTS?: string;
  readonly VITE_E2E_HOOKS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.frag?raw' {
  const source: string;
  export default source;
}
