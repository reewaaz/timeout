/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_PARTY_HOST?: string;
  readonly VITE_TRANSPORT?: 'mqtt' | 'worker';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
